// Sicherung: alles, was Vision über dich weiß, als Text kopieren und später wieder einlesen.
// Der API-Key gehört nicht dazu, und die Erinnerungen bei iOS lassen sich nicht übertragen.

import { load, save } from './storage.js';

const KEYS = ['facts', 'notes', 'events', 'history', 'self', 'lastChatAt', 'settings'];

export function exportBackup() {
  const data = {};
  for (const k of KEYS) {
    const v = load(k, undefined);
    if (v === undefined) continue;
    if (k === 'settings') {
      const { apiKey, ...rest } = v; // eslint-disable-line no-unused-vars
      data[k] = rest;
    } else {
      data[k] = v;
    }
  }
  return JSON.stringify({ app: 'vision', version: 1, at: new Date().toISOString(), data });
}

// Liefert die Zahl der eingelesenen Bereiche
export function importBackup(text) {
  let obj;
  try {
    obj = JSON.parse(String(text || '').trim());
  } catch {
    throw new Error('Das ist keine gültige Sicherung (kein lesbarer Text).');
  }
  if (!obj || obj.app !== 'vision' || !obj.data || typeof obj.data !== 'object') {
    throw new Error('Das ist keine Sicherung von Vision.');
  }
  let n = 0;
  for (const k of KEYS) {
    if (!(k in obj.data)) continue;
    let v = obj.data[k];
    if (k === 'settings') {
      const cur = load('settings', {});
      v = { ...cur, ...v, apiKey: cur.apiKey || '' }; // der eigene Key bleibt
    } else if (k === 'events') {
      v = Array.isArray(v) ? v.map((e) => ({ ...e, remindId: 0 })) : [];
    } else if (['facts', 'notes', 'history'].includes(k) && !Array.isArray(v)) {
      continue;
    }
    save(k, v);
    n++;
  }
  if (!n) throw new Error('In der Sicherung steckt nichts, was ich einlesen kann.');
  return n;
}
