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

// Stärkstes Modell zuerst. Ist es für heute leer, nimmt Vision automatisch das nächste.
export const DEFAULT_MODELS = [
  'gemini-3.8-flash',
  'gemini-3.6-flash',
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
];

export const DEFAULT_SETTINGS = {
  apiKey: '',
  models: DEFAULT_MODELS,
  modelsOff: [],
  name: 'Mohamed',
  voiceURI: '',
  ttsEngine: 'gemini',
  ttsVoice: 'Charon',
  rate: 1.0,
  pitch: 1.0,
  haptics: true,
  speak: true,
  conversation: false,
  webSearch: true,
  speed: 'fast',
  homeStop: 'Hausenring',
  homeStopId: 'de:08111:2619',
};

export function loadSettings() {
  const saved = load('settings', {});
  const s = { ...DEFAULT_SETTINGS, ...saved };
  if (!Array.isArray(saved.models) || saved.models.length === 0) {
    // Übernimmt das früher gewählte Modell an erster Stelle
    const first = typeof saved.model === 'string' && saved.model ? [saved.model] : [];
    s.models = [...new Set([...first, ...DEFAULT_MODELS])];
  }
  delete s.model;
  return s;
}

// Nur die Modelle, die du in den Einstellungen eingeschaltet hast (in Listenreihenfolge). Mindestens eines bleibt an.
export function enabledModels(settings) {
  const all = Array.isArray(settings.models) && settings.models.length ? settings.models : DEFAULT_MODELS;
  const off = new Set(Array.isArray(settings.modelsOff) ? settings.modelsOff : []);
  const on = all.filter((m) => !off.has(m));
  return on.length ? on : [all[0]];
}
