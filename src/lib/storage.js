// Alles bleibt lokal auf dem Gerät (localStorage der App).

const PREFIX = 'vision.';

export function load(key, fallback) {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    return raw == null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function save(key, value) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    // Speicher voll oder gesperrt: nicht schlimm
  }
}

export function remove(key) {
  try {
    localStorage.removeItem(PREFIX + key);
  } catch {
    // ignorieren
  }
}

export const DEFAULT_SETTINGS = {
  apiKey: '',
  model: 'gemini-3.8-flash',
  name: 'Mohamed',
  voiceURI: '',
  rate: 1.0,
  pitch: 1.0,
  haptics: true,
  speak: true,
};

export const MODELS = [
  'gemini-3.8-flash',
  'gemini-3.6-flash',
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
];
