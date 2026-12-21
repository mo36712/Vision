// Bahn und Bus im VVS-Gebiet (Stuttgart) über die EFA-Schnittstelle des VVS.
// Das ist keine offiziell dokumentierte App-Schnittstelle, sie kann sich ändern.

import { load, save } from './storage.js';
import { fmtClock, parseLocalIso } from './time.js';

const BASE = 'https://www3.vvs.de/mngvvs/';
const pad = (n) => String(n).padStart(2, '0');

async function getJson(endpoint, params) {
  const qs = new URLSearchParams(params).toString();
  let res;
  try {
    res = await fetch(BASE + endpoint + '?' + qs);
  } catch {
    throw new Error('Die VVS-Daten sind gerade nicht erreichbar.');
  }
  if (!res.ok) throw new Error('Der VVS antwortet mit Fehler ' + res.status + '.');
  try {
    return await res.json();
  } catch {
    throw new Error('Die VVS-Antwort war nicht lesbar.');
  }
}

export async function resolveStop(name, home) {
  const key = String(name || '').trim().toLowerCase();
  if (!key) throw new Error('Haltestelle fehlt.');
  if (home && home.id && home.name && key === home.name.trim().toLowerCase()) {
    return { id: home.id, name: home.name };
  }
  const cache = load('stops', {});
  if (cache[key]) return cache[key];

  const base = { outputFormat: 'rapidJSON', type_sf: 'any', name_sf: name, SpEncId: '0', language: 'de' };
  let data = await getJson('XML_STOPFINDER_REQUEST', { ...base, anyObjFilter_sf: '2' });
  let locs = data.locations || [];
  if (!locs.length) {
    data = await getJson('XML_STOPFINDER_REQUEST', base);
    locs = data.locations || [];
  }
  if (!locs.length) throw new Error('Ich finde keine Haltestelle namens "' + name + '".');
  const best = locs.find((l) => l.isBest) || locs[0];
  const out = { id: best.id, name: best.name };
  cache[key] = out;
  save('stops', cache);
  return out;
}

async function homeStop(home) {
  if (home && home.id) return { id: home.id, name: home.name };
  return resolveStop(home && home.name ? home.name : 'Hausenring', null);
}

const walkLike = (t) =>
  !t || /fu(ss|ß)|walk|footpath/i.test(((t.product && t.product.name) || '') + ' ' + (t.name || ''));

const label = (product) => (/bus/i.test(product || '') ? 'Steig' : 'Gleis');

function delayMin(planned, estimated) {
  if (!planned || !estimated) return 0;
  return Math.round((new Date(estimated) - new Date(planned)) / 60000);
}

function dateParams(d) {
  return {
    itdDate: d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()),
    itdTime: pad(d.getHours()) + pad(d.getMinutes()),
  };
}

// Nächste Abfahrten an einer Haltestelle
export async function departures(args, home) {
  const a = args || {};
  const stop = a.stop ? await resolveStop(a.stop, home) : await homeStop(home);
  const when = parseLocalIso(a.depart_iso);
  const params = {
    outputFormat: 'rapidJSON',
    type_dm: 'stop',
    name_dm: stop.id,
    mode: 'direct',
    useRealtime: '1',
    SpEncId: '0',
    language: 'de',
    limit: '25',
    coordOutputFormat: 'EPSG:4326',
    ...(when ? dateParams(when) : {}),
  };
  const data = await getJson('XML_DM_REQUEST', params);
  const earliest = (when || new Date()).getTime() - 60000;
  const line = String(a.line || '').trim().toLowerCase();

  const events = (data.stopEvents || [])
    .map((e) => {
      const t = e.transportation || {};
      const est = e.departureTimeEstimated || e.departureTimePlanned;
      return {
        est: new Date(est),
        delay: delayMin(e.departureTimePlanned, e.departureTimeEstimated),
        line: t.number || t.name || '?',
        product: (t.product && t.product.name) || '',
        dest: (t.destination && t.destination.name) || '',
        platform: e.location && e.location.properties && e.location.properties.platform,
        cancelled: JSON.stringify(e.realtimeStatus || []).includes('CANCEL'),
      };
    })
    .filter((e) => !Number.isNaN(e.est.getTime()) && e.est.getTime() >= earliest)
    .filter((e) => !line || e.line.toLowerCase().includes(line))
    .sort((x, y) => x.est - y.est)
    .slice(0, Math.min(8, Number(a.limit) || 6));

  if (!events.length) return 'Keine Abfahrten an ' + stop.name + ' gefunden.';
  const lines = events.map(
    (e) =>
      fmtClock(e.est) +
      (e.delay > 0 ? ' (+' + e.delay + ' Min)' : '') +
      ' ' + e.line + ' Richtung ' + e.dest +
      (e.platform ? ', ' + label(e.product) + ' ' + e.platform : '') +
      (e.cancelled ? ' FÄLLT AUS' : ''),
  );
  return 'Abfahrten ab ' + stop.name + ':\n' + lines.join('\n');
}

// Verbindung von A nach B (Start leer = Heimathaltestelle)
export async function trip(args, home) {
  const a = args || {};
  if (!a.to) throw new Error('Das Ziel fehlt.');
  const from = a.from ? await resolveStop(a.from, home) : await homeStop(home);
  const to = await resolveStop(a.to, home);

  const arrive = parseLocalIso(a.arrive_iso);
  const when = arrive || parseLocalIso(a.depart_iso) || new Date();
  const data = await getJson('XML_TRIP_REQUEST2', {
    outputFormat: 'rapidJSON',
    type_origin: 'any',
    name_origin: from.id,
    type_destination: 'any',
    name_destination: to.id,
    useRealtime: '1',
    SpEncId: '0',
    language: 'de',
    calcNumberOfTrips: '4',
    coordOutputFormat: 'EPSG:4326',
    itdTripDateTimeDepArr: arrive ? 'arr' : 'dep',
    ...dateParams(when),
  });

  const journeys = (data.journeys || []).filter((j) => j.legs && j.legs.length).slice(0, 3);
  if (!journeys.length) return 'Keine Verbindung von ' + from.name + ' nach ' + to.name + ' gefunden.';

  const out = journeys.map((j, i) => {
    const first = j.legs[0];
    const last = j.legs[j.legs.length - 1];
    const dep = first.origin.departureTimeEstimated || first.origin.departureTimePlanned;
    const arr = last.destination.arrivalTimeEstimated || last.destination.arrivalTimePlanned;
    const depD = new Date(dep);
    const arrD = new Date(arr);
    const dur = Math.round((arrD - depD) / 60000);
    const lateFirst = delayMin(first.origin.departureTimePlanned, first.origin.departureTimeEstimated);

    const parts = j.legs.map((leg) => {
      const t = leg.transportation;
      if (walkLike(t)) {
        return 'Fußweg ' + Math.max(1, Math.round((leg.duration || 0) / 60)) + ' Min';
      }
      const o = leg.origin;
      const d = leg.destination;
      const plat = o.properties && (o.properties.platformName || o.properties.platform);
      const legDep = new Date(o.departureTimeEstimated || o.departureTimePlanned);
      const legArr = new Date(d.arrivalTimeEstimated || d.arrivalTimePlanned);
      return (
        (t.number || t.name) + ' Richtung ' + ((t.destination && t.destination.name) || '?') +
        ' ab ' + fmtClock(legDep) + ' ' + o.name + (plat ? ' (' + label(t.product && t.product.name) + ' ' + plat + ')' : '') +
        ' → an ' + d.name + ' ' + fmtClock(legArr)
      );
    });

    return (
      (i + 1) + ') ab ' + fmtClock(depD) + (lateFirst > 0 ? ' (+' + lateFirst + ' Min)' : '') +
      ', an ' + fmtClock(arrD) + ', Dauer ' + dur + ' Min, ' + (j.interchanges || 0) + (j.interchanges === 1 ? ' Umstieg: ' : ' Umstiege: ') +
      parts.join('; dann ')
    );
  });

  return 'Verbindungen ' + from.name + ' → ' + to.name + ':\n' + out.join('\n');
}
