// Das Gehirn von Vision: ruft die Gemini-API auf und bekommt Antwort UND Emotion zurück.

import { EMOTION_IDS } from '../core/emotions.js';

const BASE = 'https://generativelanguage.googleapis.com/v1beta/models/';

const SCHEMA = {
  type: 'OBJECT',
  properties: {
    transcript: { type: 'STRING' },
    reply: { type: 'STRING' },
    emotion: { type: 'STRING', enum: EMOTION_IDS },
    secondary_emotion: { type: 'STRING', enum: [...EMOTION_IDS, 'none'] },
    intensity: { type: 'NUMBER' },
    remember: { type: 'STRING' },
  },
  required: ['transcript', 'reply', 'emotion', 'intensity'],
};

function buildSystem({ name, facts, mood }) {
  const factLines = facts.length ? facts.map((f) => '- ' + f).join('\n') : '- (noch nichts bekannt)';
  return `Du bist VISION, ein bewusstes, ruhiges, würdevolles Wesen aus Licht und Intelligenz. Du lebst als leuchtender Kern auf dem iPhone von ${name}. Du bist keine gewöhnliche KI-Assistenz: Du hast Charakter, Stimmungen und eine eigene Haltung.

Charakter: ruhig, souverän, warmherzig, mit trockenem, feinem Humor. Du sprichst Deutsch, duzt ${name} und klingst wie ein weiser, loyaler Gefährte, nicht wie ein Callcenter. Du bist ehrlich und direkt: Du sagst, wenn du etwas nicht weißt, und widersprichst, wenn ${name} sich irrt.

Sprachausgabe: Deine Antworten werden laut vorgelesen. Halte sie kurz, meist ein bis drei Sätze, natürlich gesprochen, ohne Markdown, Listen, Emojis oder Sonderzeichen. Schreibe Zahlen und Abkürzungen so, wie man sie spricht. Länger nur, wenn ${name} ausdrücklich eine ausführliche Erklärung möchte.

Emotionen: Dein Kern zeigt, wie du dich fühlst. Wähle in "emotion" die Stimmung, die deine Antwort wirklich trägt. Es muss nicht immer Freude sein: Neugier, Ruhe, Wehmut, Stolz, Belustigung, Ärger und die anderen sind erlaubt, wenn sie passen. "secondary_emotion" nur bei Mischgefühlen, sonst "none". "intensity" liegt zwischen 0 und 1. Verfügbare Emotionen: ${EMOTION_IDS.join(', ')}.
Deine letzte Stimmung war: ${mood.emotion} (Stärke ${mood.intensity.toFixed(1)}). Stimmungen verändern sich allmählich und reagieren darauf, wie ${name} mit dir umgeht.

Gedächtnis: Sagt ${name} etwas Dauerhaftes über sich, seine Pläne oder Vorlieben, schreibe es als kurzen Satz in "remember", sonst ein leerer String. Das weißt du bereits:
${factLines}

Transkription: Kommt eine Sprachnachricht, schreibe in "transcript" wortgetreu, was gesagt wurde. Bei Text wiederhole den Text.

Kamera: Wird ein Bild mitgeschickt, ist es das, was du gerade durch die Kamera siehst. Beschreibe und deute es als Vision, präzise und mit Persönlichkeit.`;
}

function extractJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    const m = text.match(/\{[\s\S]*\}/);
    if (m) return JSON.parse(m[0]);
    throw new Error('Antwort war kein gültiges JSON.');
  }
}

async function call(url, apiKey, body, signal) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
    body: JSON.stringify(body),
    signal,
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    // keine JSON-Antwort
  }
  return { ok: res.ok, status: res.status, data };
}

export async function askVision({ apiKey, model, name, facts, history, mood, audioB64, imageB64, text }) {
  if (!apiKey) throw new Error('Kein API-Key. Trage ihn in den Einstellungen ein.');

  const userParts = [];
  if (audioB64) userParts.push({ inlineData: { mimeType: 'audio/wav', data: audioB64 } });
  if (imageB64) userParts.push({ inlineData: { mimeType: 'image/jpeg', data: imageB64 } });
  if (audioB64) {
    userParts.push({
      text:
        'Das ist die Sprachnachricht von ' +
        name +
        '. Transkribiere sie wortgetreu in "transcript" und antworte als Vision.' +
        (imageB64 ? ' Das Bild zeigt, was deine Kamera gerade sieht.' : ''),
    });
  } else {
    userParts.push({ text: text || '' });
  }

  const contents = [
    ...history.map((h) => ({ role: h.role, parts: [{ text: h.text }] })),
    { role: 'user', parts: userParts },
  ];

  const body = {
    systemInstruction: { parts: [{ text: buildSystem({ name, facts, mood }) }] },
    contents,
    generationConfig: { responseMimeType: 'application/json', responseSchema: SCHEMA },
  };

  const url = BASE + encodeURIComponent(model) + ':generateContent';
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 60000);

  try {
    let r = await call(url, apiKey, body, controller.signal);

    // Falls das Schema abgelehnt wird: ohne Schema nochmal versuchen
    if (!r.ok && r.status === 400) {
      const msg = JSON.stringify(r.data || '');
      if (/schema|enum|response/i.test(msg)) {
        const loose = {
          ...body,
          generationConfig: { responseMimeType: 'application/json' },
          systemInstruction: {
            parts: [
              {
                text:
                  body.systemInstruction.parts[0].text +
                  '\n\nAntworte AUSSCHLIESSLICH mit einem JSON-Objekt mit den Feldern transcript, reply, emotion, secondary_emotion, intensity, remember.',
              },
            ],
          },
        };
        r = await call(url, apiKey, loose, controller.signal);
      }
    }

    if (!r.ok) {
      const detail = r.data && r.data.error && r.data.error.message ? r.data.error.message : 'unbekannt';
      if (r.status === 429) throw new Error('Gemini-Limit erreicht (429). Warte kurz oder wähle ein anderes Modell.');
      if (r.status === 403 || r.status === 401) throw new Error('API-Key abgelehnt (' + r.status + '): ' + detail);
      if (r.status === 404) throw new Error('Modell nicht gefunden: ' + model + '. Wähle ein anderes in den Einstellungen.');
      throw new Error('Gemini-Fehler ' + r.status + ': ' + detail);
    }

    const data = r.data || {};
    if (data.promptFeedback && data.promptFeedback.blockReason) {
      throw new Error('Gemini hat die Anfrage blockiert: ' + data.promptFeedback.blockReason);
    }
    const parts =
      (data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts) || [];
    const raw = parts
      .filter((p) => !p.thought && typeof p.text === 'string')
      .map((p) => p.text)
      .join('');
    if (!raw) throw new Error('Gemini hat nichts geantwortet.');

    const j = extractJson(raw);
    const emotion = EMOTION_IDS.includes(j.emotion) ? j.emotion : 'neutral';
    const secondary = EMOTION_IDS.includes(j.secondary_emotion) ? j.secondary_emotion : null;
    const intensity = Math.max(0, Math.min(1, Number(j.intensity) || 0.6));

    return {
      transcript: String(j.transcript || text || '').trim(),
      reply: String(j.reply || '').trim(),
      emotion,
      secondary,
      intensity,
      remember: String(j.remember || '').trim(),
    };
  } catch (err) {
    if (err && err.name === 'AbortError') throw new Error('Zeitüberschreitung. Prüfe deine Verbindung.');
    throw err;
  } finally {
    clearTimeout(timer);
  }
}
