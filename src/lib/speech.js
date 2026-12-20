// Sprachausgabe über die iPhone-eigenen Stimmen (kostenlos, ohne Limit).
// Tipp: In iOS unter Einstellungen > Bedienungshilfen > Gesprochene Inhalte > Stimmen
// eine "Erweitert"- oder "Premium"-Stimme für Deutsch laden, die klingt deutlich besser.

const synth = typeof window !== 'undefined' ? window.speechSynthesis : null;

const GOOD = /premium|enhanced|erweitert|hochwertig/i;
const MALE = /martin|markus|yannick|viktor|stefan|jonas|reed|rocko/i;

export function getGermanVoices() {
  if (!synth) return [];
  return synth
    .getVoices()
    .filter((v) => /^de[-_]/i.test(v.lang) || /^de$/i.test(v.lang))
    .sort((a, b) => score(b) - score(a));
}

function score(v) {
  let s = 0;
  if (/premium/i.test(v.name)) s += 4;
  else if (GOOD.test(v.name)) s += 3;
  if (MALE.test(v.name)) s += 1;
  if (v.localService) s += 0.5;
  return s;
}

export function onVoicesChanged(cb) {
  if (!synth) return () => {};
  const fn = () => cb(getGermanVoices());
  synth.addEventListener('voiceschanged', fn);
  fn();
  return () => synth.removeEventListener('voiceschanged', fn);
}

// iOS erlaubt Sprache erst nach einer Berührung. Beim ersten Tippen einmal "entsperren".
export function unlock() {
  if (!synth) return;
  try {
    const u = new SpeechSynthesisUtterance(' ');
    u.volume = 0;
    synth.speak(u);
  } catch {
    // egal
  }
}

export function stopSpeaking() {
  if (!synth) return;
  try {
    synth.cancel();
  } catch {
    // egal
  }
}

function splitSentences(text) {
  const parts = text.match(/[^.!?…\n]+[.!?…]*\s*/g);
  return (parts || [text]).map((s) => s.trim()).filter(Boolean);
}

// Spricht den Text satzweise. onAmp bekommt eine künstliche Lautstärke (0..1), damit der Kern mitatmet.
export function speak(text, { voiceURI = '', rate = 1, pitch = 1, onAmp = () => {} } = {}) {
  return new Promise((resolve) => {
    if (!synth) {
      resolve(false);
      return;
    }
    stopSpeaking();

    const voices = getGermanVoices();
    const voice = (voiceURI && voices.find((v) => v.voiceURI === voiceURI)) || voices[0] || null;

    let kick = 0;
    const iv = setInterval(() => {
      kick *= 0.8;
      const t = performance.now() / 1000;
      onAmp(Math.min(1, 0.16 + 0.1 * Math.sin(t * 9) + 0.55 * kick));
    }, 33);

    const finish = (ok) => {
      clearInterval(iv);
      onAmp(0);
      resolve(ok);
    };

    const sentences = splitSentences(text);
    let i = 0;
    const next = () => {
      if (i >= sentences.length) return finish(true);
      const u = new SpeechSynthesisUtterance(sentences[i++]);
      u.lang = voice ? voice.lang : 'de-DE';
      if (voice) u.voice = voice;
      u.rate = rate;
      u.pitch = pitch;
      u.onboundary = () => {
        kick = 1;
      };
      u.onend = next;
      u.onerror = () => finish(false);
      synth.speak(u);
    };
    next();
  });
}
