// Gedächtnis mit Tiefe: Vision merkt sich Dauerhaftes nach Themen geordnet.
// Ältere Einträge (reiner Text) werden beim Laden zu "Sonstiges".

import { load, save } from './storage.js';

export const TOPICS = {
  person: 'Menschen',
  projekt: 'Projekte',
  gewohnheit: 'Gewohnheiten',
  vorliebe: 'Vorlieben',
  ziel: 'Ziele und Pläne',
  sonstiges: 'Sonstiges',
};
export const TOPIC_IDS = Object.keys(TOPICS);

// So viele Einträge werden gespeichert; im Gespräch kennt Vision die neuesten PROMPT_MAX davon
export const MAX = 400;
export const PROMPT_MAX = 150;

const norm = (f) => {
  if (typeof f === 'string') return { t: f, k: 'sonstiges' };
  if (f && typeof f.t === 'string') return { t: f.t, k: TOPICS[f.k] ? f.k : 'sonstiges' };
  return null;
};

export function loadFacts() {
  return load('facts', []).map(norm).filter(Boolean);
}

export function saveFacts(list) {
  save('facts', list);
}

// Gibt die neue Liste zurück. Doppelte Einträge werden nicht noch einmal gespeichert.
export function withFact(list, text, topic) {
  const t = String(text || '').trim().slice(0, 300);
  if (!t) return list;
  const key = t.toLowerCase();
  if (list.some((f) => f.t.toLowerCase() === key)) return list;
  return [...list, { t, k: TOPICS[topic] ? topic : 'sonstiges' }].slice(-MAX);
}

export function withoutFact(list, index) {
  return list.filter((_, i) => i !== index);
}

// Für den System-Prompt: nach Themen gruppiert
export function factsPrompt(all) {
  if (!all.length) return '- (noch nichts bekannt)';
  const facts = all.slice(-PROMPT_MAX);
  const out = [];
  for (const id of TOPIC_IDS) {
    const items = facts.filter((f) => f.k === id);
    if (!items.length) continue;
    out.push(TOPICS[id] + ':');
    for (const f of items) out.push('- ' + f.t);
  }
  return out.join('\n');
}
