// Wetter über Open-Meteo (kostenlos, ohne Schlüssel). Unabhängig von der Gemini-Suche.

const GEO = 'https://geocoding-api.open-meteo.com/v1/search';
const FC = 'https://api.open-meteo.com/v1/forecast';

const CODES = {
  0: 'klarer Himmel', 1: 'überwiegend klar', 2: 'wechselnd bewölkt', 3: 'bedeckt',
  45: 'Nebel', 48: 'Reifnebel',
  51: 'leichter Nieselregen', 53: 'Nieselregen', 55: 'starker Nieselregen', 56: 'gefrierender Nieselregen', 57: 'gefrierender Nieselregen',
  61: 'leichter Regen', 63: 'Regen', 65: 'starker Regen', 66: 'gefrierender Regen', 67: 'gefrierender Regen',
  71: 'leichter Schneefall', 73: 'Schneefall', 75: 'starker Schneefall', 77: 'Schneegriesel',
  80: 'leichte Regenschauer', 81: 'Regenschauer', 82: 'heftige Regenschauer', 85: 'leichte Schneeschauer', 86: 'Schneeschauer',
  95: 'Gewitter', 96: 'Gewitter mit Hagel', 99: 'schweres Gewitter mit Hagel',
};

export const weatherText = (c) => CODES[c] || 'unbestimmtes Wetter';

async function getJson(url) {
  let res;
  try {
    res = await fetch(url);
  } catch {
    throw new Error('Der Wetterdienst ist gerade nicht erreichbar.');
  }
  if (!res.ok) throw new Error('Der Wetterdienst antwortet mit Fehler ' + res.status + '.');
  try {
    return await res.json();
  } catch {
    throw new Error('Die Wetterantwort war nicht lesbar.');
  }
}

const DAYS = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
const r0 = (x) => Math.round(Number(x));

export function formatWeather(place, data, days) {
  const cur = data.current || {};
  const d = data.daily || {};
  const lines = [];
  lines.push(
    'Wetter in ' + place + ' jetzt: ' + r0(cur.temperature_2m) + ' Grad, gefühlt ' + r0(cur.apparent_temperature) + ', ' +
      weatherText(cur.weather_code) + ', Wind ' + r0(cur.wind_speed_10m) + ' km/h' +
      (Number(cur.precipitation) > 0 ? ', gerade ' + cur.precipitation + ' mm Niederschlag' : '') + '.'
  );
  const n = Math.min(days, (d.time || []).length);
  for (let i = 0; i < n; i++) {
    const dt = new Date(d.time[i] + 'T12:00:00');
    const label = i === 0 ? 'Heute' : i === 1 ? 'Morgen' : DAYS[dt.getDay()];
    lines.push(
      label + ': ' + weatherText(d.weather_code[i]) + ', ' + r0(d.temperature_2m_min[i]) + ' bis ' + r0(d.temperature_2m_max[i]) +
        ' Grad, Regenrisiko ' + r0(d.precipitation_probability_max[i]) + ' Prozent, Wind bis ' + r0(d.wind_speed_10m_max[i]) + ' km/h.'
    );
  }
  return lines.join('\n');
}

export async function weather(args) {
  const name = String((args && (args.place || args.stop || args.text)) || '').trim() || 'Stuttgart';
  const days = Math.max(1, Math.min(5, Number(args && args.days) || 1));
  const g = await getJson(GEO + '?' + new URLSearchParams({ name, count: '1', language: 'de', format: 'json' }));
  const loc = g.results && g.results[0];
  if (!loc) throw new Error('Den Ort "' + name + '" habe ich nicht gefunden.');
  const q = new URLSearchParams({
    latitude: String(loc.latitude),
    longitude: String(loc.longitude),
    current: 'temperature_2m,apparent_temperature,weather_code,wind_speed_10m,precipitation',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max',
    timezone: 'auto',
    forecast_days: String(days),
    wind_speed_unit: 'kmh',
  });
  const data = await getJson(FC + '?' + q.toString());
  return formatWeather(loc.name + (loc.admin1 && loc.admin1 !== loc.name ? ' (' + loc.admin1 + ')' : ''), data, days);
}
