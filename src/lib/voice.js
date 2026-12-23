// Weiche für die Sprachausgabe: erst die Gemini-Stimme, bei Problemen automatisch die iOS-Stimme.
// Lange Antworten werden in zwei Teile geteilt, damit Vision schon spricht, während der Rest noch entsteht.

import { speak as iosSpeak, stopSpeaking as iosStop, splitSentences } from './speech.js';
import { synthesize, playBuffer, stopPlayback, ttsReady, ttsFreeAt, recentRequests } from './tts.js';
import { setAudioSession } from './audio.js';
import { fmtClock } from './time.js';

let token = 0;
let abort = null;
let last = { engine: '', model: '', note: '' };

export function lastVoice() {
  return last;
}

export function stopVoice() {
  token++;
  if (abort) {
    abort.abort();
    abort = null;
  }
  stopPlayback();
  iosStop();
}

const SHORT = 380; // bis hierher eine einzige Anfrage (spart Kontingent)
const FIRST = 150; // der erste Teil einer langen Antwort ist mindestens so lang

// Teilt in höchstens zwei Stücke. off ist die Zeichenposition im Originaltext (für die Textanimation).
export function planChunks(text) {
  const clean = text;
  if (clean.trim().length <= SHORT) return [{ t: clean.trim(), off: clean.length - clean.trimStart().length }];
  const sents = splitSentences(clean);
  let end = 0;
  let acc = 0;
  for (let i = 0; i < sents.length - 1; i++) {
    end = i + 1;
    acc = sents[i].off + sents[i].t.length - sents[0].off;
    if (acc >= FIRST) break;
  }
  if (end <= 0 || end >= sents.length) return [{ t: clean.trim(), off: sents[0].off }];
  const a = sents[0].off;
  const b = sents[end - 1].off + sents[end - 1].t.length;
  const c = sents[end].off;
  const d = sents[sents.length - 1].off + sents[sents.length - 1].t.length;
  return [
    { t: clean.slice(a, b), off: a },
    { t: clean.slice(c, d), off: c },
  ];
}

// Spricht die Antwort. Gibt true zurück, wenn bis zum Ende gesprochen wurde, false bei Abbruch.
// onStart wird genau einmal aufgerufen, sobald der erste Ton beginnt (oder die Ausgabe endet).
export async function speakReply(text, o = {}) {
  const {
    apiKey = '',
    engine = 'gemini',
    voice = 'Charon',
    emotion = 'neutral',
    voiceURI = '',
    rate = 1,
    pitch = 1,
    onAmp = () => {},
    onProgress = () => {},
    onStart = () => {},
  } = o;

  stopVoice();
  const my = token;
  let started = false;
  const start = () => {
    if (!started) {
      started = true;
      onStart();
    }
  };

  const clean = String(text).replace(/\bVISION\b/g, 'Vision');
  const ac = new AbortController();
  abort = ac;

  const viaIos = async (from, why) => {
    last = { engine: 'ios', model: '', note: why };
    start();
    if (my !== token) return false;
    const rest = clean.slice(from);
    return iosSpeak(rest, {
      voiceURI,
      rate,
      pitch,
      onAmp,
      onProgress: (p) => onProgress(from + p),
    });
  };

  try {
    if (engine !== 'gemini') return await viaIos(0, 'iOS-Stimme gewählt');
    if (!apiKey) return await viaIos(0, 'Kein API-Key');
    if (!ttsReady()) {
      const at = ttsFreeAt();
      return await viaIos(0, 'Gemini-Stimme voll' + (at ? ' bis ' + fmtClock(new Date(at)) + ' Uhr' : ''));
    }

    // Waren in der letzten Minute schon zwei Sprach-Anfragen unterwegs, gibt es nur eine einzige, ungeteilte:
    // eine zweite würde das Minutenlimit sprengen und mitten in der Antwort auf die iOS-Stimme umschalten.
    const parts = recentRequests() >= 2 ? [{ t: clean.trim(), off: clean.length - clean.trimStart().length }] : planChunks(clean);
    const run = (i) =>
      synthesize(parts[i].t, { apiKey, voice, emotion, signal: ac.signal }).then(
        (r) => ({ ok: true, r }),
        (e) => ({ ok: false, e })
      );
    // Der zweite Teil wird erst bestellt, wenn der erste zu sprechen beginnt (spart Kontingent, falls du unterbrichst)
    let job = run(0);

    for (let i = 0; i < parts.length; i++) {
      const res = await job;
      if (my !== token) return false;
      if (!res.ok) {
        if (res.e && res.e.aborted) return false;
        ac.abort();
        return await viaIos(parts[i].off, (res.e && res.e.reason) || 'Gemini-Stimme nicht erreichbar');
      }
      last = { engine: 'gemini', model: res.r.model, note: 'Stimme ' + voice };
      start();
      const part = parts[i];
      if (i + 1 < parts.length) job = run(i + 1);
      let ok;
      try {
        ok = await playBuffer(res.r.buffer, {
          onAmp,
          onProgress: (f) => onProgress(part.off + f * part.t.length),
        });
      } catch (e) {
        if (my !== token) return false;
        ac.abort();
        return await viaIos(part.off, (e && e.message) || 'Audio-Ausgabe nicht möglich');
      }
      if (!ok || my !== token) return false;
    }
    return true;
  } catch (e) {
    if (my !== token) return false;
    return await viaIos(0, (e && e.reason) || (e && e.message) || 'Fehler');
  } finally {
    if (abort === ac) abort = null;
    start();
    // Nach der Wiedergabe wieder die Sitzung für die Aufnahme (einmal, nicht zwischen den Teilen)
    if (my === token) setAudioSession('auto');
  }
}
