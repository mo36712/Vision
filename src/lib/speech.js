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

// Jede Ausgabe bekommt eine Nummer. Wird sie abgebrochen, darf sie nicht mit dem nächsten Satz weitermachen.
let gen = 0;
let endCurrent = null;

export function stopSpeaking() {
  if (!synth) return;
  gen++;
  if (endCurrent) {
    const f = endCurrent;
    endCurrent = null;
    f(false);
  }
  try {
    synth.cancel();
  } catch {
    // egal
  }
}

// Gleiche Länge wie vorher, damit die Zeichenpositionen für die Textanimation stimmen.
// Durchgängig großgeschriebene Wörter würde die Stimme sonst Buchstabe für Buchstabe lesen.
function prepare(text) {
  return text.replace(/\bVISION\b/g, 'Vision');
}

export function splitSentences(text) {
  const re = /[^.!?…\n]+[.!?…]*\s*/g;
  const out = [];
  let m;
  while ((m = re.exec(text)) !== null) {
    const raw = m[0];
    const lead = raw.length - raw.trimStart().length;
    const t = raw.trim();
    if (t) out.push({ t, off: m.index + lead });
  }
  return out.length ? out : [{ t: text.trim(), off: 0 }];
}

// Spricht den Text satzweise.
// onAmp bekommt eine künstliche Lautstärke (0..1), damit der Kern mitatmet.
// onProgress bekommt die Zeichenposition des gerade gesprochenen Worts (für die Textanimation).
export function speak(text, { voiceURI = '', rate = 1, pitch = 1, onAmp = () => {}, onProgress = () => {} } = {}) {
  return new Promise((resolve) => {
    if (!synth) {
      resolve(false);
      return;
    }
    stopSpeaking();
    const myGen = gen;

    const clean = prepare(text);
    const voices = getGermanVoices();
    const voice = (voiceURI && voices.find((v) => v.voiceURI === voiceURI)) || voices[0] || null;

    let kick = 0;
    let progress = 0;
    let lastBoundary = performance.now();
    const iv = setInterval(() => {
      kick *= 0.8;
      const t = performance.now() / 1000;
      onAmp(Math.min(1, 0.16 + 0.1 * Math.sin(t * 9) + 0.55 * kick));
      // Falls das Gerät keine Wort-Signale schickt, läuft der Text nach Schätzung weiter
      if (performance.now() - lastBoundary > 900 && progress < clean.length) {
        progress += 0.35 * rate;
        onProgress(progress);
      }
    }, 33);

    const finish = (ok) => {
      if (endCurrent === finish) endCurrent = null;
      clearInterval(iv);
      onAmp(0);
      onProgress(Infinity);
      resolve(ok);
    };

    const sentences = splitSentences(clean);
    let i = 0;
    endCurrent = finish;
    const next = () => {
      if (myGen !== gen) return;
      if (i >= sentences.length) return finish(true);
      const s = sentences[i++];
      const u = new SpeechSynthesisUtterance(s.t);
      u.lang = voice ? voice.lang : 'de-DE';
      if (voice) u.voice = voice;
      u.rate = rate;
      u.pitch = pitch;
      u.onstart = () => {
        progress = Math.max(progress, s.off);
        onProgress(progress);
      };
      u.onboundary = (e) => {
        kick = 1;
        lastBoundary = performance.now();
        progress = Math.max(progress, s.off + (e.charIndex || 0));
        onProgress(progress);
      };
      u.onend = next;
      u.onerror = () => {
        if (myGen === gen) finish(false);
      };
      synth.speak(u);
    };
    next();
  });
}
