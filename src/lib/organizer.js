// Notizen und Kalender von Vision. Alles bleibt lokal auf dem iPhone.

import { load, save } from './storage.js';
import { fmtDayClock } from './time.js';
import { removeReminderById } from './notify.js';

const DAY = 24 * 3600 * 1000;

/* ---------- Notizen ---------- */

export function loadNotes() {
  return load('notes', []);
}

export function addNote(text) {
  const t = String(text || '').trim().slice(0, 600);
  if (!t) throw new Error('Es fehlt der Text der Notiz.');
  const list = loadNotes();
  const id = (list.reduce((m, n) => Math.max(m, n.id), 0) || 0) + 1;
  list.push({ id, text: t, at: Date.now() });
  save('notes', list.slice(-200));
  return id;
}

// match = Stichwort oder "alle". Liefert die Anzahl gelöschter Notizen.
export function removeNotes(match) {
  const list = loadNotes();
  const all = /^(alle|all|alles)$/i.test((match || '').trim());
  const key = (match || '').trim().toLowerCase();
  const keep = list.filter((n) => !(all || (key && n.text.toLowerCase().includes(key))));
  save('notes', keep);
  return list.length - keep.length;
}

export function removeNoteById(id) {
  save('notes', loadNotes().filter((n) => n.id !== id));
}

/* ---------- Kalender ---------- */

export function loadEvents() {
  const keep = load('events', []).filter((e) => e.at > Date.now() - DAY);
  return keep.sort((a, b) => a.at - b.at);
}

export function addEvent({ title, at, place = '', remindId = 0 }) {
  const t = String(title || '').trim().slice(0, 200);
  if (!t) throw new Error('Es fehlt der Titel des Termins.');
  if (!(at instanceof Date) || Number.isNaN(at.getTime())) throw new Error('Es fehlt der Zeitpunkt des Termins.');
  const list = loadEvents();
  const id = (list.reduce((m, e) => Math.max(m, e.id), 0) || 0) + 1;
  list.push({ id, title: t, at: at.getTime(), place: String(place || '').trim().slice(0, 120), remindId: Number(remindId) || 0 });
  save('events', list.slice(-300));
  return id;
}

export function removeEvents(match) {
  const list = loadEvents();
  const all = /^(alle|all|alles)$/i.test((match || '').trim());
  const key = (match || '').trim().toLowerCase();
  const keep = list.filter((e) => !(all || (key && e.title.toLowerCase().includes(key))));
  save('events', keep);
  dropReminders(list.filter((e) => !keep.includes(e)));
  return list.length - keep.length;
}

// Wird ein Termin gelöscht, soll auch seine Vorab-Benachrichtigung nicht mehr kommen
function dropReminders(events) {
  for (const e of events) {
    if (e.remindId) removeReminderById(e.remindId).catch(() => {});
  }
}

export function removeEventById(id) {
  const list = loadEvents();
  save('events', list.filter((e) => e.id !== id));
  dropReminders(list.filter((e) => e.id === id));
}

export function upcomingEvents(days = 14) {
  const now = Date.now();
  return loadEvents().filter((e) => e.at >= now - 3600 * 1000 && e.at <= now + days * DAY);
}

export function eventLine(e) {
  return fmtDayClock(new Date(e.at)) + ' Uhr: ' + e.title + (e.place ? ' (' + e.place + ')' : '');
}

// Für den System-Prompt
export function organizerPrompt() {
  const ev = upcomingEvents(14).slice(0, 15);
  const notes = loadNotes().slice(-12);
  const a = ev.length ? ev.map((e) => '- ' + eventLine(e)).join('\n') : '- (keine Termine in den nächsten 14 Tagen)';
  const b = notes.length ? notes.map((n) => '- ' + n.text).join('\n') : '- (keine Notizen)';
  return 'Kalender (nächste 14 Tage):\n' + a + '\nNotizen:\n' + b;
}
