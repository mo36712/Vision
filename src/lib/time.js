// Zeitgefühl: gibt Vision das aktuelle Datum, die Tageszeit und die Zeit seit dem letzten Gespräch.

const pad = (n) => String(n).padStart(2, '0');

export function timeZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Berlin';
  } catch {
    return 'Europe/Berlin';
  }
}

export function isoDate(d = new Date()) {
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}

export function isoMinute(d = new Date()) {
  return isoDate(d) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
}

// "2026-12-21T08:30" (lokale Zeit) -> Date, sonst null
export function parseLocalIso(s) {
  if (typeof s !== 'string') return null;
  const m = s.trim().match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{1,2}):(\d{2})/);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), 0, 0);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function fmtClock(d) {
  return pad(d.getHours()) + ':' + pad(d.getMinutes());
}

export function fmtDayClock(d, now = new Date()) {
  const sameDay = isoDate(d) === isoDate(now);
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  if (sameDay) return 'heute ' + fmtClock(d);
  if (isoDate(d) === isoDate(tomorrow)) return 'morgen ' + fmtClock(d);
  return (
    new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: 'numeric', month: 'numeric' }).format(d) +
    ' ' +
    fmtClock(d)
  );
}

export function daypart(hour) {
  if (hour >= 5 && hour < 10) return 'früher Morgen';
  if (hour >= 10 && hour < 12) return 'Vormittag';
  if (hour >= 12 && hour < 14) return 'Mittag';
  if (hour >= 14 && hour < 18) return 'Nachmittag';
  if (hour >= 18 && hour < 22) return 'Abend';
  return 'Nacht';
}

export function humanGap(ms) {
  const min = Math.round(ms / 60000);
  if (min < 2) return 'gerade eben';
  if (min < 60) return 'vor ' + min + ' Minuten';
  const h = Math.round(min / 60);
  if (h < 24) return 'vor etwa ' + h + ' Stunden';
  const days = Math.round(h / 24);
  return days === 1 ? 'gestern' : 'vor ' + days + ' Tagen';
}

export function describeNow(lastChatAt) {
  const now = new Date();
  const date = new Intl.DateTimeFormat('de-DE', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(now);
  const clock = fmtClock(now);
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  let s =
    'Jetzt ist ' + date + ', ' + clock + ' Uhr (Zeitzone ' + timeZone() + '). Tageszeit: ' + daypart(now.getHours()) + '. ' +
    'Heute (ISO): ' + isoDate(now) + '. Morgen (ISO): ' + isoDate(tomorrow) + '.';
  if (lastChatAt) {
    s += ' Euer letztes Gespräch war ' + humanGap(now.getTime() - lastChatAt) + '.';
  } else {
    s += ' Das ist euer erstes Gespräch.';
  }
  return s;
}

// Nächster Mitternacht-Zeitpunkt in Pacific Time (dann setzen sich die Gemini-Tageslimits zurück)
export function nextPacificMidnight(from = Date.now()) {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles',
    hour: 'numeric',
    minute: 'numeric',
    hourCycle: 'h23',
  });
  let t = Math.floor(from / 60000) * 60000 + 60000;
  for (let i = 0; i < 1500; i++, t += 60000) {
    const parts = fmt.formatToParts(new Date(t));
    const h = Number(parts.find((p) => p.type === 'hour').value);
    const m = Number(parts.find((p) => p.type === 'minute').value);
    if (h === 0 && m === 0) return t;
  }
  return from + 24 * 3600 * 1000;
}
