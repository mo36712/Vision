// Erinnerungen als lokale Benachrichtigungen. Sie kommen auch, wenn die App geschlossen ist.
// Das Plugin wird fest eingebunden, und jeder Fehler wird gemerkt und in den Einstellungen angezeigt.

import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { load, save } from './storage.js';

let lastError = '';

const note = (e) => {
  lastError = e && e.message ? String(e.message) : String(e);
  return lastError;
};

export function notifDiag() {
  let platform = 'web';
  let native = false;
  let plugin = false;
  try {
    platform = Capacitor.getPlatform();
    native = Capacitor.isNativePlatform();
    plugin = Capacitor.isPluginAvailable('LocalNotifications');
  } catch (e) {
    note(e);
  }
  return { platform, native, plugin, error: lastError };
}

function entryNext(r, now = Date.now()) {
  if (!r.repeat) return r.at;
  const d = new Date(now);
  const t = new Date(d.getFullYear(), d.getMonth(), d.getDate(), r.hour, r.minute, 0, 0);
  if (r.repeat === 'weekly') {
    const want = (r.weekday % 7); // Montag=1 ... Sonntag=7 -> JS-Tag 1..6,0
    let add = (want - t.getDay() + 7) % 7;
    if (add === 0 && t.getTime() <= now) add = 7;
    t.setDate(t.getDate() + add);
  } else if (t.getTime() <= now) {
    t.setDate(t.getDate() + 1);
  }
  return t.getTime();
}

function activeList() {
  return load('reminders', []).filter((r) => r.repeat || r.at > Date.now());
}

export async function permissionState() {
  try {
    const st = await LocalNotifications.checkPermissions();
    return st.display;
  } catch (e) {
    note(e);
    return 'error';
  }
}

// Löst bei Bedarf die iOS-Abfrage aus. Danach gibt es in den iOS-Einstellungen den Eintrag "Mitteilungen".
export async function ensurePermission() {
  try {
    let st = await LocalNotifications.checkPermissions();
    if (st.display !== 'granted' && st.display !== 'denied') {
      st = await LocalNotifications.requestPermissions();
    }
    return st.display === 'granted';
  } catch (e) {
    note(e);
    return false;
  }
}

async function permitOrThrow() {
  const ok = await ensurePermission();
  if (!ok) {
    const d = notifDiag();
    if (d.error) throw new Error('Benachrichtigungen gehen nicht: ' + d.error);
    throw new Error('Benachrichtigungen sind nicht erlaubt. Erlaube sie in den iOS-Einstellungen für Vision.');
  }
}

async function verifyPending(id) {
  try {
    const pend = await LocalNotifications.getPending();
    const list0 = (pend && pend.notifications) || [];
    if (!list0.some((n) => Number(n.id) === id)) {
      throw new Error('iOS hat die Erinnerung nicht angenommen. Prüfe in den iOS-Einstellungen, ob Vision Mitteilungen senden darf.');
    }
  } catch (e) {
    if (/iOS hat/.test(e.message)) throw e;
    note(e);
  }
}

function nextId() {
  const id = (load('notifSeq', 1000) % 2000000000) + 1;
  save('notifSeq', id);
  return id;
}

export async function addReminder(text, at) {
  await permitOrThrow();
  if (at.getTime() < Date.now() + 3000) throw new Error('Der Zeitpunkt liegt schon in der Vergangenheit.');
  const id = nextId();
  try {
    await LocalNotifications.schedule({
      notifications: [{ id, title: 'Vision', body: text, schedule: { at } }],
    });
  } catch (e) {
    throw new Error('Benachrichtigung konnte nicht geplant werden: ' + note(e));
  }
  await verifyPending(id);
  const list = activeList();
  list.push({ id, text, at: at.getTime() });
  save('reminders', list);
  return { id, at };
}

// Täglich oder wöchentlich zur gleichen Uhrzeit (Gewohnheiten, Wecker). weekday: Montag=1 ... Sonntag=7
export async function addRepeating(text, { hour, minute, weekday = 0 }) {
  await permitOrThrow();
  const h = Number(hour);
  const m = Number(minute);
  if (!(h >= 0 && h < 24 && m >= 0 && m < 60)) throw new Error('Die Uhrzeit ist ungültig.');
  const weekly = Number(weekday) >= 1 && Number(weekday) <= 7;
  const id = nextId();
  const on = weekly ? { weekday: (Number(weekday) % 7) + 1, hour: h, minute: m } : { hour: h, minute: m };
  try {
    await LocalNotifications.schedule({
      notifications: [{ id, title: 'Vision', body: text, schedule: { on, repeats: true } }],
    });
  } catch (e) {
    throw new Error('Benachrichtigung konnte nicht geplant werden: ' + note(e));
  }
  await verifyPending(id);
  const entry = { id, text, at: 0, repeat: weekly ? 'weekly' : 'daily', hour: h, minute: m, weekday: weekly ? Number(weekday) : 0 };
  entry.at = entryNext(entry);
  const list = activeList();
  list.push(entry);
  save('reminders', list);
  return entry;
}

export function listReminders() {
  return activeList()
    .map((r) => ({ ...r, next: entryNext(r) }))
    .sort((a, b) => a.next - b.next);
}

// match = Stichwort oder "alle". Liefert die Anzahl gelöschter Erinnerungen.
export async function removeReminders(match) {
  const list = activeList();
  const all = /^(alle|all|alles)$/i.test((match || '').trim());
  const key = (match || '').trim().toLowerCase();
  const hit = list.filter((r) => all || (key && r.text.toLowerCase().includes(key)));
  if (!hit.length) return 0;
  try {
    await LocalNotifications.cancel({ notifications: hit.map((r) => ({ id: r.id })) });
  } catch (e) {
    note(e); // wir räumen die Liste trotzdem auf
  }
  save(
    'reminders',
    list.filter((r) => !hit.includes(r)),
  );
  return hit.length;
}

export async function removeReminderById(id) {
  const list = activeList();
  try {
    await LocalNotifications.cancel({ notifications: [{ id }] });
  } catch (e) {
    note(e);
  }
  save(
    'reminders',
    list.filter((r) => r.id !== id),
  );
}

// Anzahl der von iOS tatsächlich vorgemerkten Benachrichtigungen (null = unbekannt)
export async function pendingCount() {
  try {
    const r = await LocalNotifications.getPending();
    return ((r && r.notifications) || []).length;
  } catch (e) {
    note(e);
    return null;
  }
}

// Einmalige Erinnerungen, die gerade fällig wurden (für die Ansage, wenn die App offen ist).
// since: seit wann die App sichtbar ist. Was früher fällig war, hat iOS schon als Banner gezeigt.
export function dueReminders(handled, since = 0) {
  const now = Date.now();
  return load('reminders', []).filter(
    (r) => !r.repeat && r.at <= now + 500 && r.at > now - 90000 && r.at >= since - 500 && !handled.has(r.id)
  );
}
