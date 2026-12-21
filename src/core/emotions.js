// Emotionen von Vision: Farben, Bewegung und Stimme.
// a = Kernfarbe, b = Akzentfarbe (Rand/Partikel).
// pulse = Atemtempo, turb = Unruhe im Plasma, swirl = Wirbel, spread = wie weit Partikel fliegen,
// rise = Tempo der Partikel, gravity > 0 = Partikel sinken, < 0 = steigen, jitter = Zittern,
// bright = Helligkeit, rays = Strahlen um den Kern.

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const lerp = (a, b, t) => a + (b - a) * t;

export const hex = (h) => {
  const n = parseInt(h.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};

// spark = Funkeln, belt = Sichtbarkeit des Lichtstaub-Rings; beides leitet sich aus der Stimmung ab
const mkEmotion = (label, a, b, p, voice) => ({
  label,
  css: a,
  a: hex(a),
  b: hex(b),
  spark: clamp(0.1 + (p.bright - 0.6) * 0.9 + p.jitter * 0.25, 0.1, 1.2),
  belt: clamp(0.25 + p.rays * 0.7 + (p.rise - 0.2) * 0.4, 0.2, 1.1),
  ...p,
  voice,
});

export const EMOTIONS = {
  neutral: mkEmotion('Neutral', '#ffbf2f', '#ff6a00',
    { pulse: 0.6, turb: 0.5, swirl: 0.35, spread: 0.5, rise: 0.16, gravity: 0, jitter: 0, bright: 1.0, rays: 0.5 },
    { rate: 1.0, pitch: 1.0 }),
  joy: mkEmotion('Freude', '#ffe14a', '#ff4fa3',
    { pulse: 1.6, turb: 0.9, swirl: 0.8, spread: 1.0, rise: 0.45, gravity: -0.2, jitter: 0, bright: 1.25, rays: 0.9 },
    { rate: 1.06, pitch: 1.12 }),
  sadness: mkEmotion('Trauer', '#2f6bff', '#0b1a5c',
    { pulse: 0.25, turb: 0.25, swirl: 0.15, spread: 0.4, rise: 0.08, gravity: 0.35, jitter: 0, bright: 0.7, rays: 0.2 },
    { rate: 0.88, pitch: 0.88 }),
  anger: mkEmotion('Wut', '#ff2a1a', '#7a0000',
    { pulse: 2.4, turb: 1.5, swirl: 1.2, spread: 0.8, rise: 0.6, gravity: -0.05, jitter: 1.0, bright: 1.3, rays: 1.0 },
    { rate: 1.08, pitch: 0.92 }),
  fear: mkEmotion('Angst', '#9a6bff', '#1fd6b5',
    { pulse: 3.0, turb: 1.0, swirl: 0.5, spread: 0.35, rise: 0.25, gravity: 0.05, jitter: 0.9, bright: 0.85, rays: 0.3 },
    { rate: 1.12, pitch: 1.1 }),
  surprise: mkEmotion('Überraschung', '#ffffff', '#4de8ff',
    { pulse: 1.0, turb: 0.6, swirl: 1.4, spread: 1.4, rise: 0.8, gravity: -0.1, jitter: 0.2, bright: 1.4, rays: 1.0 },
    { rate: 1.08, pitch: 1.15 }),
  curiosity: mkEmotion('Neugier', '#19e6d0', '#3a7bff',
    { pulse: 0.9, turb: 0.9, swirl: 1.1, spread: 0.9, rise: 0.3, gravity: -0.05, jitter: 0.15, bright: 1.1, rays: 0.7 },
    { rate: 1.02, pitch: 1.06 }),
  warmth: mkEmotion('Wärme', '#ff6b8a', '#ffb347',
    { pulse: 0.7, turb: 0.4, swirl: 0.3, spread: 0.6, rise: 0.2, gravity: -0.1, jitter: 0, bright: 1.1, rays: 0.6 },
    { rate: 0.95, pitch: 1.0 }),
  calm: mkEmotion('Ruhe', '#4fb8ff', '#7af0d0',
    { pulse: 0.35, turb: 0.3, swirl: 0.2, spread: 0.5, rise: 0.1, gravity: 0, jitter: 0, bright: 0.9, rays: 0.35 },
    { rate: 0.92, pitch: 0.96 }),
  amusement: mkEmotion('Belustigung', '#7dff4d', '#ffd800',
    { pulse: 1.8, turb: 1.0, swirl: 1.3, spread: 0.9, rise: 0.55, gravity: -0.15, jitter: 0.3, bright: 1.15, rays: 0.8 },
    { rate: 1.05, pitch: 1.1 }),
  pride: mkEmotion('Stolz', '#c8a2ff', '#ffd24a',
    { pulse: 0.5, turb: 0.4, swirl: 0.3, spread: 0.7, rise: 0.2, gravity: -0.1, jitter: 0, bright: 1.2, rays: 0.8 },
    { rate: 0.97, pitch: 0.97 }),
  melancholy: mkEmotion('Wehmut', '#6e8ca8', '#3b2a63',
    { pulse: 0.3, turb: 0.3, swirl: 0.2, spread: 0.35, rise: 0.07, gravity: 0.2, jitter: 0, bright: 0.65, rays: 0.15 },
    { rate: 0.9, pitch: 0.9 }),
};

export const EMOTION_IDS = Object.keys(EMOTIONS);

export const NUM_KEYS = ['pulse', 'turb', 'swirl', 'spread', 'rise', 'gravity', 'jitter', 'bright', 'rays', 'spark', 'belt'];

const mixCol = (c1, c2, t) => [lerp(c1[0], c2[0], t), lerp(c1[1], c2[1], t), lerp(c1[2], c2[2], t)];

// Mischt zwei Emotionen und skaliert sie mit der Stärke (0..1) gegenüber Neutral.
export function blendEmotion(primary = 'neutral', secondary = null, weight = 0, intensity = 0.7) {
  const A = EMOTIONS[primary] || EMOTIONS.neutral;
  const hasSecond = secondary && secondary !== 'none' && EMOTIONS[secondary];
  const B = hasSecond ? EMOTIONS[secondary] : A;
  const w = hasSecond ? clamp(weight, 0, 1) * 0.5 : 0;
  const k = 0.3 + 0.7 * clamp(intensity, 0, 1);
  const N = EMOTIONS.neutral;
  const out = {};
  for (const key of NUM_KEYS) {
    out[key] = lerp(N[key], lerp(A[key], B[key], w), k);
  }
  out.a = mixCol(N.a, mixCol(A.a, B.a, w), Math.min(1, k * 1.15));
  out.b = mixCol(N.b, mixCol(A.b, B.b, w), Math.min(1, k * 1.15));
  return out;
}

export function emotionCss(id) {
  return (EMOTIONS[id] || EMOTIONS.neutral).css;
}

export function emotionVoice(id) {
  return (EMOTIONS[id] || EMOTIONS.neutral).voice;
}
