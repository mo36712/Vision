// Gemini-Stimme: Text wird über die Gemini-API in Sprache verwandelt und über Web-Audio abgespielt.
// Die kostenlosen Kontingente der Stimm-Modelle sind klein. Darum gibt es mehrere Modelle der Reihe nach,
// und voice.js wechselt bei Problemen automatisch auf die iOS-Stimme.

import { load, save } from './storage.js';
import { classifyError, blockModel, blockedUntil } from './gemini.js';
import { getPlaybackContext, setAudioSession } from './audio.js';

const BASE = 'https://generativelanguage.googleapis.com/v1beta/models/';

// Neuestes zuerst. Jedes Modell hat sein eigenes Tageskontingent.
export const TTS_MODELS = [
  'gemini-3.8-flash-lite-tts',
  'gemini-3.8-flash-tts',
  'gemini-3.1-flash-tts-preview',
  'gemini-2.5-flash-preview-tts',
];

export const ttsKey = (model) => 'tts|' + model;

// Stimmen, die zu einem ruhigen, souveränen Vision passen (Name, Charakter laut Google)
export const TTS_VOICES = [
  ['Charon', 'tief, sachlich'],
  ['Algenib', 'rau, markant'],
  ['Orus', 'fest, würdevoll'],
  ['Alnilam', 'fest, klar'],
  ['Rasalgethi', 'erklärend'],
  ['Schedar', 'gleichmäßig'],
  ['Iapetus', 'klar'],
  ['Algieba', 'weich, glatt'],
  ['Gacrux', 'reif, ruhig'],
  ['Sulafat', 'warm'],
  ['Achernar', 'sanft'],
  ['Kore', 'bestimmt'],
];

const BASE_STYLE = 'ruhig, tief, souverän und natürlich, wie ein kluger Vertrauter, nie überdreht';

const EMOTION_STYLE = {
  neutral: 'ruhig und souverän',
  joy: 'lebendig und herzlich, mit einem Lächeln in der Stimme',
  sadness: 'leise, langsam und gedämpft',
  anger: 'angespannt und scharf, aber beherrscht',
  fear: 'nervös und flach atmend',
  surprise: 'überrascht und aufmerksam',
  curiosity: 'neugierig und wach',
  warmth: 'warm und zugewandt',
  calm: 'sehr ruhig, tief und gelassen',
  amusement: 'belustigt und trocken, mit leichtem Schmunzeln',
  pride: 'ruhig stolz und würdevoll',
  melancholy: 'wehmütig und nachdenklich, langsam',
};

export function styleFor(emotion) {
  return BASE_STYLE + ', ' + (EMOTION_STYLE[emotion] || EMOTION_STYLE.neutral);
}

// Anfrageformen, von der neuesten zur einfachsten. Pro Modell wird die funktionierende gemerkt.
//  meta:   Stil als speech_metadata am Textteil (Gemini 3.8)
//  prefix: Stil als Anweisung vor dem Text (ältere Modelle)
//  plain:  nur der Text
const FORMS = ['meta', 'prefix', 'plain'];

function buildBody(model, form, text, voice, emotion) {
  const style = styleFor(emotion);
  let part;
  if (form === 'meta') part = { text, speech_metadata: { style } };
  else if (form === 'prefix') part = { text: 'Sprich ' + style + ': ' + text };
  else part = { text };
  return {
    contents: [{ role: 'user', parts: [part] }],
    generationConfig: {
      responseModalities: ['AUDIO'],
      speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } },
    },
  };
}

function startForm(model) {
  const memo = load('ttsforms', {})[model];
  if (memo && Date.now() - memo.t < 6 * 3600 * 1000) return memo.i;
  return /3\.8/.test(model) ? 0 : 1;
}

function rememberForm(model, i) {
  const m = load('ttsforms', {});
  m[model] = { i, t: Date.now() };
  save('ttsforms', m);
}

// Gibt es heute noch ein Modell, das nicht gesperrt ist?
export function ttsReady() {
  return TTS_MODELS.some((m) => !blockedUntil(ttsKey(m)));
}

export function ttsFreeAt() {
  const untils = TTS_MODELS.map((m) => blockedUntil(ttsKey(m)));
  if (untils.some((u) => !u)) return 0;
  return Math.min(...untils);
}

/* ---------- Audio-Bytes lesen ---------- */

function b64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

// Liest WAV (16 Bit PCM) selbst. Gibt null zurück, wenn es kein einfaches PCM-WAV ist.
export function parseWav(bytes) {
  if (bytes.length < 44) return null;
  const tag = (o) => String.fromCharCode(bytes[o], bytes[o + 1], bytes[o + 2], bytes[o + 3]);
  if (tag(0) !== 'RIFF' || tag(8) !== 'WAVE') return null;
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let pos = 12;
  let fmt = null;
  while (pos + 8 <= bytes.length) {
    const id = tag(pos);
    let size = dv.getUint32(pos + 4, true);
    const body = pos + 8;
    if (id === 'fmt ') {
      fmt = { format: dv.getUint16(body, true), channels: dv.getUint16(body + 2, true), rate: dv.getUint32(body + 4, true), bits: dv.getUint16(body + 14, true) };
    } else if (id === 'data') {
      // Bei Streams steht manchmal 0 oder 0xFFFFFFFF als Länge: dann bis zum Ende lesen
      if (size === 0 || size > bytes.length - body) size = bytes.length - body;
      if (!fmt || fmt.format !== 1 || fmt.bits !== 16) return null;
      return { rate: fmt.rate, channels: fmt.channels || 1, data: bytes.subarray(body, body + (size - (size % 2))) };
    }
    pos = body + size + (size % 2);
  }
  return null;
}

function pcmToBuffer(ctx, data, rate, channels) {
  const frames = Math.floor(data.length / 2 / channels);
  if (frames < 1) throw new Error('Die Stimme hat kein Audio geliefert.');
  const buf = ctx.createBuffer(channels, frames, rate);
  const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
  for (let c = 0; c < channels; c++) {
    const ch = buf.getChannelData(c);
    for (let i = 0; i < frames; i++) ch[i] = dv.getInt16((i * channels + c) * 2, true) / 32768;
  }
  return buf;
}

function decodeFallback(ctx, bytes) {
  return new Promise((resolve, reject) => {
    const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    const p = ctx.decodeAudioData(ab, resolve, reject);
    if (p && p.catch) p.catch(reject);
  });
}

export async function bytesToBuffer(ctx, bytes, mime) {
  const wav = parseWav(bytes);
  if (wav) return pcmToBuffer(ctx, wav.data, wav.rate, Math.min(2, wav.channels));
  if (/^RIFF/.test(String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]))) return decodeFallback(ctx, bytes);
  // ohne Kopf: rohes 16-Bit-PCM, Standard 24 kHz mono
  const m = /rate=(\d+)/i.exec(mime || '');
  return pcmToBuffer(ctx, bytes, m ? Number(m[1]) : 24000, 1);
}

// Findet die Audiodaten in der Gemini-Antwort
export function extractAudio(data) {
  const parts = (data && data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts) || [];
  for (const p of parts) {
    const d = p.inlineData || p.inline_data;
    if (d && d.data) return { b64: d.data, mime: d.mimeType || d.mime_type || '' };
  }
  return null;
}

/* ---------- Anfrage ---------- */

function failure(reason, extra = {}) {
  const e = new Error(reason);
  e.reason = reason;
  return Object.assign(e, extra);
}

async function post(model, apiKey, body, signal) {
  const res = await fetch(BASE + encodeURIComponent(model) + ':generateContent', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
    body: JSON.stringify(body),
    signal,
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    // keine JSON-Antwort
  }
  return { ok: res.ok, status: res.status, data };
}

// Wie oft in der letzten Minute eine Sprach-Anfrage rausging (die kostenlosen Minutenlimits sind winzig)
const stamps = [];
export function clearRequestLog() {
  stamps.length = 0;
}
export function recentRequests(ms = 60000) {
  const now = Date.now();
  while (stamps.length && now - stamps[0] > ms) stamps.shift();
  return stamps.length;
}

// Eine Anfrage mit harter Zeitgrenze. Kehrt auch zurück, wenn die Netzschicht das Abbrechen ignoriert.
function postTimed(model, apiKey, body, signal, ms) {
  stamps.push(Date.now());
  const ac = new AbortController();
  return new Promise((resolve, reject) => {
    let done = false;
    const end = (fn, v) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', onAbort);
      fn(v);
    };
    const timer = setTimeout(() => {
      ac.abort();
      const e = new Error('Zeitüberschreitung');
      e.name = 'TimeoutError';
      end(reject, e);
    }, Math.max(1, ms));
    const onAbort = () => {
      ac.abort();
      const e = new Error('abgebrochen');
      e.name = 'AbortError';
      end(reject, e);
    };
    if (signal) {
      if (signal.aborted) return onAbort();
      signal.addEventListener('abort', onAbort, { once: true });
    }
    post(model, apiKey, body, ac.signal).then((v) => end(resolve, v), (e) => end(reject, e));
  });
}

// Erzeugt die Sprache für einen Text. Probiert die Modelle der Reihe nach, jedes höchstens perModelMs lang,
// insgesamt höchstens timeoutMs. Wirft einen Fehler mit .reason, wenn nichts klappt (dann nimmt voice.js die iOS-Stimme).
export async function synthesize(text, { apiKey, voice = 'Charon', emotion = 'neutral', signal, timeoutMs = 30000, perModelMs = 12000 } = {}) {
  if (!apiKey) throw failure('Kein API-Key.');
  const order = TTS_MODELS.filter((m) => !blockedUntil(ttsKey(m)));
  if (!order.length) throw failure('Die Gemini-Stimme ist für heute voll.', { allBlocked: true });

  const deadline = Date.now() + timeoutMs;
  let lastReason = 'Die Gemini-Stimme hat nicht geantwortet.';
  for (const model of order) {
    let skip = false;
    for (let fi = startForm(model); fi < FORMS.length && !skip; fi++) {
      const left = deadline - Date.now();
      if (left < 500) throw failure('Die Gemini-Stimme war zu langsam.');
      let r;
      try {
        r = await postTimed(model, apiKey, buildBody(model, FORMS[fi], text, voice, emotion), signal, Math.min(perModelMs, left));
      } catch (e) {
        if ((signal && signal.aborted) || (e && e.name === 'AbortError')) throw failure('abgebrochen', { aborted: true });
        if (e && e.name === 'TimeoutError') {
          // Dieses Stimm-Modell hängt: kurz sperren und gleich das nächste nehmen
          blockModel(ttsKey(model), Date.now() + 60000);
          lastReason = 'Die Gemini-Stimme war zu langsam.';
        } else {
          lastReason = 'Keine Verbindung zur Gemini-Stimme.';
        }
        skip = true;
        continue;
      }
      if (r.ok) {
        const audio = extractAudio(r.data);
        if (!audio) {
          lastReason = 'Die Gemini-Stimme hat kein Audio geliefert.';
          // leere Antwort: nächste Anfrageform, dann nächstes Modell
          continue;
        }
        const ctx = await getPlaybackContext();
        if (!ctx) throw failure('Audio ist auf diesem Gerät nicht verfügbar.');
        let buffer;
        try {
          buffer = await bytesToBuffer(ctx, b64ToBytes(audio.b64), audio.mime);
        } catch (e) {
          lastReason = 'Die Gemini-Stimme war nicht lesbar.';
          continue;
        }
        rememberForm(model, fi);
        return { buffer, model, form: FORMS[fi] };
      }
      const c = classifyError(r.status, r.data);
      if (c.kind === 'quota') {
        blockModel(ttsKey(model), c.until);
        lastReason = 'Die Gemini-Stimme ist gerade voll.';
        skip = true;
      } else if (c.kind === 'missing') {
        blockModel(ttsKey(model), Date.now() + 24 * 3600 * 1000);
        lastReason = 'Das Stimm-Modell ' + model + ' gibt es nicht.';
        skip = true;
      } else if (c.kind === 'busy') {
        blockModel(ttsKey(model), Date.now() + 20000);
        lastReason = 'Die Gemini-Stimme ist gerade überlastet.';
        skip = true;
      } else if (c.kind === 'bad') {
        lastReason = 'Stimm-Anfrage abgelehnt: ' + (c.msg || '400');
        // nächste, einfachere Anfrageform
      } else if (c.status === 401 || c.status === 403) {
        throw failure('API-Key für die Stimme abgelehnt (' + c.status + ').');
      } else {
        lastReason = 'Gemini-Stimme: Fehler ' + c.status;
        skip = true;
      }
    }
  }
  throw failure(lastReason);
}

/* ---------- Wiedergabe ---------- */

let current = null; // { src, finish }

export function stopPlayback() {
  if (current) {
    const c = current;
    current = null;
    c.finish(false);
  }
}

// Spielt einen AudioBuffer. onAmp bekommt die echte Lautstärke (0..1), onProgress den Fortschritt 0..1.
export async function playBuffer(buffer, { onAmp = () => {}, onProgress = () => {} } = {}) {
  stopPlayback();
  const ctx = await getPlaybackContext();
  if (!ctx) throw new Error('Audio ist auf diesem Gerät nicht verfügbar.');
  if (ctx.state !== 'running') {
    await Promise.race([ctx.resume().catch(() => {}), new Promise((r) => setTimeout(r, 1200))]);
    if (ctx.state !== 'running') throw new Error('Die Audio-Ausgabe ist gesperrt.');
  }
  setAudioSession('playback');

  return new Promise((resolve) => {
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 512;
    const gain = ctx.createGain();
    gain.gain.value = 1;
    src.connect(analyser);
    analyser.connect(gain);
    gain.connect(ctx.destination);

    const floats = typeof analyser.getFloatTimeDomainData === 'function' ? new Float32Array(analyser.fftSize) : null;
    const bytes = floats ? null : new Uint8Array(analyser.fftSize);
    let smooth = 0;
    let done = false;
    let guard = null;
    const t0 = ctx.currentTime + 0.05;

    const iv = setInterval(() => {
      let sum = 0;
      if (floats) {
        analyser.getFloatTimeDomainData(floats);
        for (let i = 0; i < floats.length; i++) sum += floats[i] * floats[i];
        sum = Math.sqrt(sum / floats.length);
      } else {
        analyser.getByteTimeDomainData(bytes);
        for (let i = 0; i < bytes.length; i++) {
          const v = (bytes[i] - 128) / 128;
          sum += v * v;
        }
        sum = Math.sqrt(sum / bytes.length);
      }
      smooth = smooth * 0.55 + Math.min(1, sum * 4.5) * 0.45;
      onAmp(smooth);
      onProgress(Math.max(0, Math.min(1, (ctx.currentTime - t0) / buffer.duration)));
    }, 33);

    const finish = (ok) => {
      if (done) return;
      done = true;
      clearInterval(iv);
      clearTimeout(guard);
      try {
        src.onended = null;
        src.stop();
      } catch {
        // war schon zu Ende
      }
      try {
        src.disconnect();
        analyser.disconnect();
        gain.disconnect();
      } catch {
        // egal
      }
      onAmp(0);
      if (current && current.src === src) current = null;
      resolve(ok);
    };

    current = { src, finish };
    src.onended = () => finish(true);
    // Sicherheitsnetz, falls iOS die Wiedergabe unterbricht und "ended" nie kommt
    guard = setTimeout(() => finish(true), (buffer.duration + 4) * 1000);
    try {
      src.start(t0);
    } catch {
      finish(false);
    }
  });
}
