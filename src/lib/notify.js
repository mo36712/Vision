// Erinnerungen als lokale Benachrichtigungen. Sie kommen auch, wenn die App geschlossen ist.

import { load, save } from './storage.js';

let plugin = null;

async function getPlugin() {
  if (plugin !== null) return plugin;
  try {
    plugin = (await import('@capacitor/local-notifications')).LocalNotifications;
  } catch {
    plugin = false;
  }
  return plugin;
}

function futureList() {
  return load('reminders', []).filter((r) => r.at > Date.now());
}

export async function permissionState() {
  const p = await getPlugin();
  if (!p) return 'unavailable';
  try {
    const st = await p.checkPermissions();
    return st.display;
  } catch {
    return 'unavailable';
  }
}

export async function ensurePermission() {
  const p = await getPlugin();
  if (!p) return false;
  try {
    let st = await p.checkPermissions();
    if (st.display === 'prompt' || st.display === 'prompt-with-rationale') {
      st = await p.requestPermissions();
    }
    return st.display === 'granted';
  } catch {
    return false;
  }
}

export async function addReminder(text, at) {
  const p = await getPlugin();
  if (!p) throw new Error('Benachrichtigungen sind hier nicht verfügbar.');
  const ok = await ensurePermission();
  if (!ok) {
    throw new Error('Benachrichtigungen sind nicht erlaubt. Erlaube sie in den iOS-Einstellungen für Vision.');
  }
  if (at.getTime() < Date.now() + 3000) throw new Error('Der Zeitpunkt liegt schon in der Vergangenheit.');

  const id = (load('notifSeq', 1000) % 2000000000) + 1;
  save('notifSeq', id);
  await p.schedule({
    notifications: [{ id, title: 'Vision', body: text, schedule: { at } }],
  });
  // Nachprüfen: hat iOS die Erinnerung wirklich angenommen?
  try {
    const pend = await p.getPending();
    const list0 = (pend && pend.notifications) || [];
    if (!list0.some((n) => Number(n.id) === id)) {
      throw new Error('iOS hat die Erinnerung nicht angenommen. Prüfe in den iOS-Einstellungen, ob Vision Mitteilungen senden darf.');
    }
  } catch (e) {
    if (/iOS hat/.test(e.message)) throw e;
  }
  const list = futureList();
  list.push({ id, text, at: at.getTime() });
  save('reminders', list);
  return { id, at };
}

export function listReminders() {
  return futureList().sort((a, b) => a.at - b.at);
}

// match = Stichwort oder "alle". Liefert die Anzahl gelöschter Erinnerungen.
export async function removeReminders(match) {
  const list = futureList();
  const all = /^(alle|all|alles)$/i.test((match || '').trim());
  const key = (match || '').trim().toLowerCase();
  const hit = list.filter((r) => all || (key && r.text.toLowerCase().includes(key)));
  if (!hit.length) return 0;
  const p = await getPlugin();
  if (p) {
    try {
      await p.cancel({ notifications: hit.map((r) => ({ id: r.id })) });
    } catch {
      // egal, wir räumen die Liste trotzdem auf
    }
  }
  save(
    'reminders',
    list.filter((r) => !hit.includes(r)),
  );
  return hit.length;
}

// Anzahl der von iOS tatsächlich vorgemerkten Benachrichtigungen (null = unbekannt)
export async function pendingCount() {
  const p = await getPlugin();
  if (!p) return null;
  try {
    const r = await p.getPending();
    return ((r && r.notifications) || []).length;
  } catch {
    return null;
  }
}

// Erinnerungen, die gerade fällig wurden (für die Ansage, wenn die App offen ist)
export function dueReminders(handled) {
  const now = Date.now();
  return load('reminders', []).filter((r) => r.at <= now + 500 && r.at > now - 90000 && !handled.has(r.id));
}
