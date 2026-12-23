import React, { useEffect, useMemo, useRef, useState } from 'react';
import { VisionCore } from './core/VisionCore.js';
import { EMOTIONS, EMOTION_IDS, emotionCss, emotionVoice } from './core/emotions.js';
import { askVision, quotaStatus, clearQuota, consolidateSelf, testModel } from './lib/gemini.js';
import { Recorder, unlockAudio, MIN_PEAK } from './lib/audio.js';
import { unlock, onVoicesChanged } from './lib/speech.js';
import { speakReply, stopVoice, lastVoice } from './lib/voice.js';
import { TTS_VOICES, TTS_MODELS, ttsKey } from './lib/tts.js';
import { loadFacts, saveFacts, withFact } from './lib/memory.js';
import { addNote, removeNotes, loadNotes, addEvent, removeEvents, upcomingEvents, eventLine } from './lib/organizer.js';
import Sidebar from './Sidebar.jsx';
import { startCamera, stopCamera, grabFrame } from './lib/camera.js';
import { tap, forEmotion } from './lib/haptics.js';
import { load, save, remove, loadSettings, DEFAULT_MODELS, enabledModels } from './lib/storage.js';
import { fmtDayClock, parseLocalIso } from './lib/time.js';
import { addReminder, addRepeating, listReminders, removeReminders, permissionState, ensurePermission, pendingCount, dueReminders, notifDiag } from './lib/notify.js';
import { departures, trip } from './lib/transit.js';
import { weather } from './lib/weather.js';
import { exportBackup, importBackup } from './lib/backup.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const WEEKDAYS = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];

const STATUS = {
  idle: 'Tippe auf den Kern und sprich',
  listening: 'Ich höre zu …',
  thinking: 'Ich denke nach …',
  speaking: '',
};

/* ---------- Icons ---------- */
const Svg = ({ children }) => (
  <svg
    viewBox="0 0 24 24"
    width="22"
    height="22"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.6"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    {children}
  </svg>
);
const CameraIcon = () => (
  <Svg>
    <path d="M4 8h3l1.5-2h7L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z" />
    <circle cx="12" cy="13" r="3.5" />
  </Svg>
);
const KeyboardIcon = () => (
  <Svg>
    <rect x="3" y="6" width="18" height="12" rx="2" />
    <path d="M7 10h.01M11 10h.01M15 10h.01M7 14h10" />
  </Svg>
);
const SlidersIcon = () => (
  <Svg>
    <path d="M4 7h10M18 7h2M4 17h2M10 17h10" />
    <circle cx="16" cy="7" r="2" />
    <circle cx="8" cy="17" r="2" />
  </Svg>
);
const SpeakerIcon = ({ off }) => (
  <Svg>
    <path d="M4 9v6h4l5 4V5L8 9H4z" />
    {off ? <path d="M17 9l4 6M21 9l-4 6" /> : <path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11" />}
  </Svg>
);
const FlipIcon = () => (
  <Svg>
    <path d="M20 11a8 8 0 0 0-14-4M4 5v3h3M4 13a8 8 0 0 0 14 4M20 19v-3h-3" />
  </Svg>
);

/* ---------- Text, der Wort für Wort erscheint, während Vision spricht ---------- */
function Reveal({ text, progress }) {
  const ref = useRef(null);
  const words = useMemo(() => {
    const out = [];
    const re = /\S+/g;
    let m;
    while ((m = re.exec(text)) !== null) out.push({ w: m[0], at: m.index });
    return out;
  }, [text]);

  let current = -1;
  for (let i = 0; i < words.length; i++) if (words[i].at <= progress) current = i;

  useEffect(() => {
    const el = ref.current;
    if (!el || progress === Infinity) return;
    const w = el.querySelector('.w.cur');
    if (w && el.scrollHeight > el.clientHeight) {
      el.scrollTop = Math.max(0, w.offsetTop - el.clientHeight * 0.55);
    }
  }, [current, progress]);

  return (
    <p className="sub" ref={ref}>
      {words.map((x, i) => (
        <React.Fragment key={i}>
          <span className={'w' + (i <= current ? ' on' : '') + (i === current && progress !== Infinity ? ' cur' : '')}>
            {x.w}
          </span>{' '}
        </React.Fragment>
      ))}
    </p>
  );
}

/* ---------- Einstellungen ---------- */
function Settings({
  settings,
  setSettings,
  voices,
  onClose,
  onPreview,
  onTestVoice,
  onTestReminder,
  onClearHistory,
  onClearFacts,
  factsCount,
  activeEmotion,
  notifState,
  pending,
  onAskNotify,
  selfInfo,
  onResetSelf,
  voiceInfo,
  onPreviewVoice,
  diag,
}) {
  const set = (k, v) => setSettings((s) => ({ ...s, [k]: v }));
  const [, force] = useState(0);
  const [backupText, setBackupText] = useState('');
  const [backupMsg, setBackupMsg] = useState('');
  const status = quotaStatus(settings.models);
  const [tests, setTests] = useState(() => load('modeltest', {}));
  const [testing, setTesting] = useState('');
  const testAbort = useRef(null);
  const off = new Set(settings.modelsOff || []);
  const onCount = settings.models.filter((m) => !off.has(m)).length;

  const toggleModel = (m) => {
    setSettings((cur) => {
      const curOff = new Set(cur.modelsOff || []);
      if (curOff.has(m)) curOff.delete(m);
      else if (cur.models.filter((x) => !curOff.has(x)).length > 1) curOff.add(m);
      return { ...cur, modelsOff: [...curOff] };
    });
  };

  const runTests = async () => {
    if (testing) {
      if (testAbort.current) testAbort.current.abort();
      return;
    }
    if (!settings.apiKey) return;
    const ctl = new AbortController();
    testAbort.current = ctl;
    const list = [...settings.models];
    for (const m of list) {
      if (ctl.signal.aborted) break;
      setTesting(m);
      const r = await testModel({ apiKey: settings.apiKey, model: m, withSearch: settings.webSearch !== false, signal: ctl.signal });
      if (ctl.signal.aborted && r.error === 'abgebrochen') break;
      setTests((cur) => {
        const next = { ...cur, [m]: r };
        save('modeltest', next);
        return next;
      });
    }
    setTesting('');
    testAbort.current = null;
    force((n) => n + 1);
  };

  useEffect(() => () => {
    if (testAbort.current) testAbort.current.abort();
  }, []);

  const copyBackup = async () => {
    const text = exportBackup();
    try {
      await navigator.clipboard.writeText(text);
      setBackupText('');
      setBackupMsg('Sicherung kopiert. Füge sie irgendwo ein, wo du sie aufheben willst (zum Beispiel in Notizen).');
    } catch {
      setBackupText(text);
      setBackupMsg('Kopieren ging nicht automatisch. Halte den Text unten gedrückt, wähle "Alles auswählen" und kopiere ihn.');
    }
  };

  const restoreBackup = () => {
    try {
      const n = importBackup(backupText);
      setBackupMsg(n + ' Bereiche eingelesen. Vision startet neu …');
      setTimeout(() => window.location.reload(), 900);
    } catch (e) {
      setBackupMsg(e && e.message ? e.message : String(e));
    }
  };

  const secs = (ms) => (ms / 1000).toFixed(1).replace('.', ',') + ' s';
  const okTimes = settings.models.map((m) => tests[m]).filter((t) => t && t.ok).map((t) => t.ms);
  const fastest = okTimes.length ? Math.min(...okTimes) : 0;

  return (
    <div className="sheet-wrap">
      <div className="sheet">
        <div className="grabber" />
        <div className="sheet-head">
          <h2>Einstellungen</h2>
          <button className="done" onClick={onClose}>
            Fertig
          </button>
        </div>

        <div className="group">
          <label className="field">
            <span>Gemini API-Key</span>
            <input
              type="password"
              value={settings.apiKey}
              onChange={(e) => set('apiKey', e.target.value.trim())}
              placeholder="AIza…"
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
            />
            <small>Kostenlos in Google AI Studio erstellen. Der Key bleibt nur auf diesem iPhone.</small>
          </label>

          <div className="field">
            <span>Modelle</span>
            <div className="mlist">
              {settings.models.map((m) => {
                const q = status.find((x) => x.model === m);
                const t = tests[m];
                const isOn = !off.has(m);
                const lock = isOn && onCount <= 1;
                return (
                  <button key={m} type="button" className={'mbtn' + (isOn ? ' on' : '') + (lock ? ' lock' : '')} onClick={() => toggleModel(m)} aria-pressed={isOn}>
                    <i className={q && q.until ? 'empty' : ''} />
                    <span className="mt">
                      <b>{m}</b>
                      <small>
                        {testing === m
                          ? 'wird getestet …'
                          : q && q.until
                            ? 'leer bis ' + fmtDayClock(new Date(q.until))
                            : t
                              ? t.ok
                                ? 'Antwort in ' + secs(t.ms)
                                : t.error
                              : 'bereit'}
                        {testing !== m && t && t.ok && t.search ? (t.search.ok ? ' · Suche ✓ ' + secs(t.search.ms) : ' · Suche ✗ ' + t.search.error) : ''}
                      </small>
                    </span>
                    <em>{t && t.ok && t.ms === fastest && !testing ? 'schnellstes · ' : ''}{isOn ? 'An' : 'Aus'}</em>
                  </button>
                );
              })}
            </div>
            <small>
              Tippe auf ein Modell, um es ein- oder auszuschalten. Vision nutzt nur die eingeschalteten, von oben nach unten;
              ist eines leer oder antwortet nicht, nimmt sie sofort das nächste. Mindestens eines bleibt an. Die Tageslimits
              setzen sich um Mitternacht amerikanischer Westküstenzeit zurück, bei dir etwa um 9 Uhr morgens.
            </small>
          </div>

          <div className="mstat">
            <div className="mbtns">
              <button className="chip sel" onClick={runTests} disabled={!settings.apiKey && !testing}>
                {testing ? 'Test stoppen' : 'Alle Modelle testen'}
              </button>
              <button
                className="chip"
                onClick={() => {
                  clearQuota();
                  force((n) => n + 1);
                }}
              >
                Sperren zurücksetzen
              </button>
              <button
                className="chip"
                onClick={() => {
                  setSettings((cur) => ({ ...cur, models: DEFAULT_MODELS, modelsOff: [] }));
                }}
              >
                Standardliste
              </button>
            </div>
            <small>
              Der Test schickt jedem Modell eine winzige Anfrage und misst die echte Zeit, bei eingeschalteter Websuche
              prüft er auch, ob das Modell wirklich im Netz sucht. Es wird nichts umgeschaltet, das entscheidest du. Die
              Zeiten sind eine Momentaufnahme.
            </small>
          </div>
        </div>

        <div className="group">
          <label className="field">
            <span>Dein Name</span>
            <input value={settings.name} onChange={(e) => set('name', e.target.value)} />
          </label>
          <label className="field">
            <span>Heimathaltestelle (Bahn und Bus)</span>
            <input
              value={settings.homeStop}
              onChange={(e) => setSettings((s) => ({ ...s, homeStop: e.target.value, homeStopId: '' }))}
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
            />
            <small>
              Frag Vision zum Beispiel: „Wann fährt die nächste Bahn?“ oder „Wie komme ich zum Hauptbahnhof?“. Das
              nutzt die Daten des VVS.
            </small>
          </label>
        </div>

        <div className="group">
          <div className="field">
            <span>Stimme</span>
            <div className="row2">
              <button
                className={'chip wide' + ((settings.ttsEngine || 'gemini') === 'gemini' ? ' sel' : '')}
                onClick={() => set('ttsEngine', 'gemini')}
              >
                Gemini-Stimme
              </button>
              <button
                className={'chip wide' + (settings.ttsEngine === 'ios' ? ' sel' : '')}
                onClick={() => set('ttsEngine', 'ios')}
              >
                iOS-Stimme
              </button>
            </div>
            <small>
              Die Gemini-Stimme klingt natürlicher und folgt Visions Stimmung. Ihr kostenloses Kontingent ist klein.
              Ist es leer oder geht etwas schief, spricht Vision automatisch mit der iOS-Stimme weiter.
            </small>
          </div>

          <label className="field">
            <span>Gemini-Stimme wählen</span>
            <select value={settings.ttsVoice || 'Charon'} onChange={(e) => set('ttsVoice', e.target.value)}>
              {TTS_VOICES.map(([id, tag]) => (
                <option key={id} value={id}>
                  {id} ({tag})
                </option>
              ))}
            </select>
          </label>
          <div className="row2">
            <button className="chip wide" onClick={() => onPreviewVoice(settings.ttsVoice || 'Charon')}>
              Gemini-Stimme vorhören
            </button>
            <button className="chip wide" onClick={onTestVoice}>
              Aktuelle Stimme testen
            </button>
          </div>
          <div className="mstat">
            <div className={'ms' + (voiceInfo.engine === 'ios' ? ' empty' : '')}>
              <i />
              <b>{voiceInfo.engine === 'gemini' ? 'Zuletzt: Gemini (' + voiceInfo.model + ')' : voiceInfo.engine === 'ios' ? 'Zuletzt: iOS-Stimme' : 'Noch nichts gesprochen'}</b>
              <em />
            </div>
            {voiceInfo.engine === 'ios' && voiceInfo.note && <small>Grund: {voiceInfo.note}</small>}
            {quotaStatus(TTS_MODELS.map(ttsKey)).map((m) => (
              <div key={m.model} className={'ms' + (m.until ? ' empty' : '')}>
                <i />
                <b>{m.model.replace('tts|', '')}</b>
                <em>{m.until ? 'leer bis ' + fmtDayClock(new Date(m.until)) : 'bereit'}</em>
              </div>
            ))}
          </div>

          <label className="field">
            <span>iOS-Stimme (Rückfall)</span>
            <select value={settings.voiceURI} onChange={(e) => set('voiceURI', e.target.value)}>
              <option value="">Automatisch (beste deutsche Stimme)</option>
              {voices.map((v) => (
                <option key={v.voiceURI} value={v.voiceURI}>
                  {v.name} ({v.lang})
                </option>
              ))}
            </select>
            <small>
              Für mehr Klang: iOS-Einstellungen, Bedienungshilfen, Gesprochene Inhalte, Stimmen, Deutsch, eine
              „Erweitert“- oder „Premium“-Stimme laden. Die Siri-Stimmen stellt iOS Apps leider nicht zur Verfügung.
            </small>
          </label>

          <div className="row2">
            <label className="field">
              <span>Tempo {settings.rate.toFixed(2)}</span>
              <input
                type="range"
                min="0.7"
                max="1.3"
                step="0.01"
                value={settings.rate}
                onChange={(e) => set('rate', Number(e.target.value))}
              />
            </label>
            <label className="field">
              <span>Tonhöhe {settings.pitch.toFixed(2)}</span>
              <input
                type="range"
                min="0.7"
                max="1.3"
                step="0.01"
                value={settings.pitch}
                onChange={(e) => set('pitch', Number(e.target.value))}
              />
            </label>
          </div>

          <button
            className={'chip wide' + (settings.haptics ? ' sel' : '')}
            style={{ marginBottom: 14 }}
            onClick={() => set('haptics', !settings.haptics)}
          >
            Haptik {settings.haptics ? 'an' : 'aus'}
          </button>
        </div>

        <div className="group">
          <div className="field">
            <span>Denktiefe</span>
            <div className="row3">
              {[
                ['fast', 'Schnell'],
                ['balanced', 'Ausgewogen'],
                ['deep', 'Tief'],
              ].map(([id, label]) => (
                <button
                  key={id}
                  className={'chip wide' + ((settings.speed || 'fast') === id ? ' sel' : '')}
                  onClick={() => set('speed', id)}
                >
                  {label}
                </button>
              ))}
            </div>
            <small>
              Je tiefer Vision nachdenkt, desto klüger und länger dauert die Antwort. Schnell ist für Gespräche gedacht,
              Tief für knifflige Fragen. Die Websuche macht Antworten zusätzlich langsamer.
            </small>
          </div>
        </div>

        <div className="group">
          <div className="field">
            <span>Internet</span>
            <button
              className={'chip wide' + (settings.webSearch ? ' sel' : '')}
              onClick={() => set('webSearch', !settings.webSearch)}
            >
              {settings.webSearch ? 'Websuche an: Vision recherchiert Aktuelles' : 'Websuche aus'}
            </button>
            <small>
              Vision sucht selbst im Internet, wenn es um Neues geht (Produkte, Nachrichten, Preise). Das kostenlose
              Suchkontingent ist begrenzt. Ist die Suche aus oder geht sie nicht, antwortet er aus seinem Wissen, und unter der
              Antwort steht dann der Grund. Das Wetter holt Vision unabhängig davon.
            </small>
          </div>
        </div>

        <div className="group">
          <div className="field">
            <span>Gesprächsmodus</span>
            <button
              className={'chip wide' + (settings.conversation ? ' sel' : '')}
              onClick={() => set('conversation', !settings.conversation)}
            >
              {settings.conversation ? 'An: das Mikrofon öffnet sich nach jeder Antwort' : 'Aus: nur nach Rückfragen'}
            </button>
            <small>
              Stellt Vision dir eine Frage, hört er automatisch zu. Im Gesprächsmodus tut er das nach jeder Antwort,
              bis du eine Weile nichts sagst.
            </small>
          </div>
        </div>

        <div className="group">
          <div className="field">
            <span>Erinnerungen</span>
            <div className="row2">
              <button className="chip wide" onClick={onAskNotify}>
                Benachrichtigungen: {notifState === 'granted' ? 'erlaubt' : notifState === 'denied' ? 'abgelehnt' : 'jetzt erlauben'}
              </button>
              <button className="chip wide" onClick={onTestReminder}>
                Test in 10 Sekunden
              </button>
            </div>
            <small>
              Status: {notifState === 'granted' ? 'erlaubt' : notifState === 'denied' ? 'in iOS abgelehnt' : notifState === 'error' ? 'Fehler beim Prüfen' : 'noch nicht erlaubt'}
              {pending !== null ? ' · ' + pending + ' bei iOS vorgemerkt' : ''}. Beim Test die App sofort in den Hintergrund
              schieben (Home-Geste), denn nur dann zeigt iOS das Banner. Ist die App offen, sagt Vision die Erinnerung
              selbst an.
            </small>
            <small>
              Technik: {diag.platform}, Plugin {diag.plugin ? 'gefunden' : 'NICHT gefunden'}
              {diag.error ? ' · Fehler: ' + diag.error : ''}
            </small>
            <small>
              Sag zum Beispiel: „Erinnere mich in 5 Minuten, dass ich Schokolade kaufen muss“, „Weck mich morgen um 7“ oder
              „Erinnere mich jeden Abend um 22 Uhr ans Dehnen“.
            </small>
          </div>
        </div>

        <div className="group">
          <div className="field">
            <span>Entwicklung</span>
            <p className="selfbox">
              {selfInfo.image
                ? selfInfo.image
                : selfInfo.pending.length
                  ? 'Vision sammelt erste Erkenntnisse über sich. Das Selbstbild entsteht nach etwa zehn davon.'
                  : 'Vision steht am Anfang. Mit jedem Gespräch lernt er dazu.'}
            </p>
            {selfInfo.pending.length > 0 && (
              <small>Jüngste Erkenntnis: {selfInfo.pending[selfInfo.pending.length - 1]}</small>
            )}
            <small>{selfInfo.total || 0} Erkenntnisse bisher. Sein Kern aus Ehrlichkeit und eigenem Urteil bleibt immer gleich.</small>
            <button className="chip wide danger" onClick={onResetSelf}>
              Entwicklung zurücksetzen
            </button>
          </div>
        </div>

        <div className="group">
          <div className="field">
            <span>Emotionen ansehen</span>
            <div className="chips">
              {EMOTION_IDS.map((id) => (
                <button
                  key={id}
                  className={'chip' + (activeEmotion === id ? ' sel' : '')}
                  style={{ '--c': EMOTIONS[id].css }}
                  onClick={() => onPreview(id)}
                >
                  <i />
                  {EMOTIONS[id].label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="group">
          <div className="field">
            <span>Sicherung</span>
            <div className="row2">
              <button className="chip wide" onClick={copyBackup}>
                Sicherung kopieren
              </button>
              <button className="chip wide" onClick={restoreBackup} disabled={!backupText.trim()}>
                Sicherung einlesen
              </button>
            </div>
            <textarea
              value={backupText}
              onChange={(e) => setBackupText(e.target.value)}
              placeholder="Zum Einlesen: Sicherung hier einfügen"
              rows={3}
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
            />
            {backupMsg && <small>{backupMsg}</small>}
            <small>
              Enthält Gedächtnis, Notizen, Termine, Verlauf, Selbstbild und Einstellungen, aber nicht deinen API-Key und
              nicht die Erinnerungen bei iOS. Hilft, wenn die App einmal neu installiert werden muss.
            </small>
          </div>
        </div>

        <div className="row2">
          <button className="chip wide danger" onClick={onClearHistory}>
            Verlauf löschen
          </button>
          <button className="chip wide danger" onClick={onClearFacts}>
            Gedächtnis löschen ({factsCount})
          </button>
        </div>
      </div>
    </div>
  );
}

/* ---------- App ---------- */
export default function App() {
  const [settings, setSettings] = useState(() => loadSettings());
  const [phase, setPhase] = useState('idle');
  const [subtitle, setSubtitle] = useState('');
  const [progress, setProgress] = useState(Infinity);
  const [subKey, setSubKey] = useState(0);
  const [heard, setHeard] = useState('');
  const [error, setError] = useState('');
  const [fatal, setFatal] = useState('');
  const [emotionId, setEmotionId] = useState('neutral');
  const [showSettings, setShowSettings] = useState(false);
  const [cameraOn, setCameraOn] = useState(false);
  const [facing, setFacing] = useState('environment');
  const [textMode, setTextMode] = useState(false);
  const [textValue, setTextValue] = useState('');
  const [voices, setVoices] = useState([]);
  const [factsCount, setFactsCount] = useState(() => loadFacts().length);
  const [notifState, setNotifState] = useState('prompt');
  const [pending, setPending] = useState(null);
  const [boot, setBoot] = useState('intro'); // intro -> ready
  const [listenAuto, setListenAuto] = useState(false);
  const [note, setNote] = useState('');
  const [searchInfo, setSearchInfo] = useState(null);
  const [side, setSide] = useState(false);
  const [tick, setTick] = useState(0);
  const [voiceInfo, setVoiceInfo] = useState(() => lastVoice());
  const [diag, setDiag] = useState(() => notifDiag());

  const canvasRef = useRef(null);
  const videoRef = useRef(null);
  const coreRef = useRef(null);
  const streamRef = useRef(null);
  const recorderRef = useRef(null);
  const abortRef = useRef(null);
  const facingRef = useRef('environment');
  const hiddenAtRef = useRef(0);
  const visibleSinceRef = useRef(Date.now());

  const phaseRef = useRef('idle');
  const epochRef = useRef(0); // wird bei jeder Eingabe von dir erhöht; unterbricht automatische Abläufe
  const settingsRef = useRef(settings);
  const cameraOnRef = useRef(false);
  const historyRef = useRef(load('history', []));
  const factsRef = useRef(loadFacts());
  const moodRef = useRef({ emotion: 'neutral', intensity: 0.5 });
  const lastChatRef = useRef(load('lastChatAt', 0));
  const progressRef = useRef(Infinity);
  const handledRef = useRef(new Set());
  const consolidatingRef = useRef(false);
  const selfRef = useRef(load('self', { image: '', pending: [], total: 0 }));
  const [selfInfo, setSelfInfo] = useState(() => selfRef.current);

  settingsRef.current = settings;

  const setPhaseBoth = (p) => {
    phaseRef.current = p;
    setPhase(p);
    if (coreRef.current) coreRef.current.setState(p);
  };

  const setProg = (v) => {
    const q = v === Infinity ? Infinity : Math.floor(v);
    if (q === progressRef.current) return;
    progressRef.current = q;
    setProgress(q);
  };

  const applyEmotion = (id, secondary, intensity) => {
    if (coreRef.current) {
      coreRef.current.setEmotion(id, secondary, 0.5, intensity);
      coreRef.current.pulse();
    }
    document.documentElement.style.setProperty('--accent', emotionCss(id));
    setEmotionId(id);
  };

  /* --- Start: Kern, Intro, Stimmen, Aufräumen --- */
  useEffect(() => {
    document.documentElement.style.setProperty('--accent', emotionCss('neutral'));

    let core = null;
    try {
      core = new VisionCore(canvasRef.current);
      coreRef.current = core;
      core.start();
      core.playIntro();
    } catch (e) {
      setFatal(e.message || String(e));
    }
    const t = setTimeout(() => setBoot('ready'), 2300);

    const onResize = () => core && core.resize();
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);

    const onVis = () => {
      if (!core) return;
      if (document.hidden) {
        hiddenAtRef.current = Date.now();
        core.stop();
        // Mikrofon und Sprache gehören nicht in den Hintergrund
        if (recorderRef.current) {
          const rec = recorderRef.current;
          recorderRef.current = null;
          rec.cancel();
          epochRef.current++;
          phaseRef.current = 'idle';
          setPhase('idle');
          core.setState('idle');
        } else if (phaseRef.current === 'speaking') {
          epochRef.current++;
          stopVoice();
          setProg(Infinity);
          phaseRef.current = 'idle';
          setPhase('idle');
          core.setState('idle');
          core.setAmp(0);
        }
      } else {
        core.resize();
        core.start();
        visibleSinceRef.current = Date.now();
        unlockAudio();
        // Antwortete Vision gerade, als du die App verlassen hast, ist die Anfrage meist tot: sauber abbrechen
        if (phaseRef.current === 'thinking' && Date.now() - hiddenAtRef.current > 4000) {
          epochRef.current++;
          if (abortRef.current) abortRef.current.abort();
          stopVoice();
          setNote('');
          setProg(Infinity);
          phaseRef.current = 'idle';
          setPhase('idle');
          core.setState('idle');
          setError('Ich wurde unterbrochen, weil die App im Hintergrund war. Frag mich bitte noch einmal.');
        }
        // Die Kamera pausiert iOS im Hintergrund: Bild wieder anwerfen
        if (cameraOnRef.current) {
          const tr = streamRef.current && streamRef.current.getVideoTracks()[0];
          if (!tr || tr.readyState === 'ended') {
            stopCamera(streamRef.current, videoRef.current);
            streamRef.current = null;
            openCamera(facingRef.current);
          } else if (videoRef.current) {
            videoRef.current.play().catch(() => {});
          }
        }
      }
    };
    document.addEventListener('visibilitychange', onVis);

    const offVoices = onVoicesChanged(setVoices);
    // Beim Start einmal um Erlaubnis fragen, falls iOS noch nie gefragt wurde (danach gibt es den Eintrag in den iOS-Einstellungen)
    const askT = setTimeout(async () => {
      let st = await permissionState();
      if (st === 'prompt' || st === 'prompt-with-rationale') {
        await ensurePermission();
        st = await permissionState();
      }
      setNotifState(st);
      setDiag(notifDiag());
    }, 2600);

    return () => {
      clearTimeout(t);
      clearTimeout(askT);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
      document.removeEventListener('visibilitychange', onVis);
      offVoices();
      stopVoice();
      if (streamRef.current) stopCamera(streamRef.current, videoRef.current);
      if (core) core.destroy();
    };
  }, []);

  useEffect(() => {
    save('settings', settings);
  }, [settings]);

  useEffect(() => {
    if (coreRef.current) coreRef.current.setLift(showSettings);
    if (showSettings) {
      permissionState().then((st) => {
        setNotifState(st);
        setDiag(notifDiag());
      });
      pendingCount().then(setPending);
      setVoiceInfo(lastVoice());
    }
  }, [showSettings]);

  // Fällige Erinnerungen ansagen, solange die App offen ist (iOS zeigt Banner dann nicht zuverlässig)
  useEffect(() => {
    const id = setInterval(async () => {
      if (document.hidden || phaseRef.current !== 'idle') return;
      // Nur Erinnerungen, die fällig wurden, während die App offen war (sonst hat iOS schon ein Banner gezeigt)
      const due = dueReminders(handledRef.current, visibleSinceRef.current);
      if (!due.length) return;
      for (const r of due) handledRef.current.add(r.id);
      const text = 'Erinnerung: ' + due.map((r) => r.text).join('. Und ') + '.';
      try {
        await deliver({ reply: text, emotion: 'curiosity', secondary: 'warmth', intensity: 0.8, expectsReply: false });
      } catch {
        if (phaseRef.current !== 'idle') setPhaseBoth('idle');
      }
    }, 1500);
    return () => clearInterval(id);
  }, []);

  // Sanfte Haptik, solange Vision nachdenkt
  useEffect(() => {
    if (phase !== 'thinking' || !settings.haptics) return undefined;
    const id = setInterval(() => tap('light'), 1500);
    return () => clearInterval(id);
  }, [phase, settings.haptics]);

  /* --- Werkzeuge, die Vision benutzen darf --- */
  const buildTools = () => {
    const s = settingsRef.current;
    const home = { name: s.homeStop, id: s.homeStopId };
    return {
      set_reminder: async (a) => {
        const text = String(a.text || '').trim();
        if (!text) throw new Error('Es fehlt, woran ich erinnern soll.');
        if (a.repeat === 'daily' || a.repeat === 'weekly') {
          const m = String(a.time || '').match(/^(\d{1,2}):(\d{2})/);
          if (!m) throw new Error('Es fehlt die Uhrzeit (HH:MM).');
          const weekly = a.repeat === 'weekly';
          if (weekly && !(a.weekday >= 1 && a.weekday <= 7)) throw new Error('Es fehlt der Wochentag (Montag = 1).');
          const r = await addRepeating(text, { hour: Number(m[1]), minute: Number(m[2]), weekday: weekly ? Number(a.weekday) : 0 });
          setNotifState('granted');
          pendingCount().then(setPending);
          setTick((n) => n + 1);
          return (
            'Wiederkehrende Erinnerung gespeichert: "' + text + '" ' +
            (weekly ? 'jeden ' + WEEKDAYS[r.weekday - 1] : 'jeden Tag') +
            ' um ' + String(r.hour).padStart(2, '0') + ':' + String(r.minute).padStart(2, '0') + ' Uhr.'
          );
        }
        let at = null;
        if (typeof a.in_minutes === 'number' && a.in_minutes > 0) at = new Date(Date.now() + a.in_minutes * 60000);
        else if (a.when_iso) at = parseLocalIso(a.when_iso);
        if (!at) throw new Error('Es fehlt der Zeitpunkt der Erinnerung.');
        const r = await addReminder(text, at);
        setNotifState('granted');
        pendingCount().then(setPending);
        setTick((n) => n + 1);
        return 'Erinnerung gespeichert: "' + text + '" am ' + fmtDayClock(r.at) + ' Uhr.';
      },
      list_reminders: async () => {
        const list = listReminders();
        if (!list.length) return 'Es gibt keine offenen Erinnerungen.';
        return list
          .map((r) => '- ' + (r.repeat ? (r.repeat === 'weekly' ? 'jeden ' + WEEKDAYS[r.weekday - 1] : 'täglich') + ' ' + String(r.hour).padStart(2, '0') + ':' + String(r.minute).padStart(2, '0') : fmtDayClock(new Date(r.at))) + ' Uhr: ' + r.text)
          .join('\n');
      },
      cancel_reminder: async (a) => {
        const n = await removeReminders(a.text || '');
        setTick((x) => x + 1);
        pendingCount().then(setPending);
        return n ? n + ' Erinnerung(en) gelöscht.' : 'Ich habe keine passende Erinnerung gefunden.';
      },
      note_add: async (a) => {
        addNote(a.text);
        setTick((n) => n + 1);
        return 'Notiz gespeichert: "' + String(a.text).trim() + '".';
      },
      note_list: async () => {
        const list = loadNotes();
        if (!list.length) return 'Es gibt keine Notizen.';
        return list.map((n) => '- ' + n.text).join('\n');
      },
      note_delete: async (a) => {
        const n = removeNotes(a.text || '');
        setTick((x) => x + 1);
        return n ? n + ' Notiz(en) gelöscht.' : 'Ich habe keine passende Notiz gefunden.';
      },
      event_add: async (a) => {
        const at = parseLocalIso(a.when_iso);
        if (!at) throw new Error('Es fehlt der Zeitpunkt des Termins (when_iso).');
        const title = String(a.title || a.text || '').trim();
        let extra = '';
        let remindId = 0;
        const rm = Number(a.remind_minutes);
        if (rm > 0) {
          try {
            const rr = await addReminder(title + ' um ' + String(at.getHours()).padStart(2, '0') + ':' + String(at.getMinutes()).padStart(2, '0') + ' Uhr', new Date(at.getTime() - rm * 60000));
            remindId = rr.id;
            extra = ' Eine Benachrichtigung kommt ' + rm + ' Minuten vorher.';
            pendingCount().then(setPending);
          } catch (e) {
            extra = ' Die Vorab-Benachrichtigung ging nicht: ' + (e && e.message ? e.message : e);
          }
        }
        addEvent({ title, at, place: a.place, remindId });
        setTick((n) => n + 1);
        return 'Termin gespeichert: "' + title + '" am ' + fmtDayClock(at) + ' Uhr.' + extra;
      },
      event_list: async (a) => {
        const list = upcomingEvents(Number(a.days) > 0 ? Number(a.days) : 7);
        if (!list.length) return 'Es gibt keine Termine in diesem Zeitraum.';
        return list.map((e) => '- ' + eventLine(e)).join('\n');
      },
      event_delete: async (a) => {
        const n = removeEvents(a.title || a.text || '');
        setTick((x) => x + 1);
        return n ? n + ' Termin(e) gelöscht.' : 'Ich habe keinen passenden Termin gefunden.';
      },
      transit_departures: async (a) => {
        return departures(a, home);
      },
      transit_trip: async (a) => {
        return trip(a, home);
      },
      weather: async (a) => {
        return weather(a);
      },
    };
  };

  /* --- Gespräch --- */
  const maybeAutoListen = async (r, epoch) => {
    const s = settingsRef.current;
    if (!(r.expectsReply || s.conversation)) return;
    await sleep(350);
    if (epochRef.current !== epoch || phaseRef.current !== 'idle' || document.hidden) return;
    await startListening({ auto: true });
  };

  const deliver = async (r) => {
    const s = settingsRef.current;
    const core = coreRef.current;
    const epoch = epochRef.current;
    applyEmotion(r.emotion, r.secondary, r.intensity);
    progressRef.current = -1;
    setProgress(-1);
    if (s.haptics) forEmotion(r.emotion);
    // Während die Stimme entsteht, denkt Vision noch; mit dem ersten Ton erscheint der Text
    if (phaseRef.current === 'idle') setPhaseBoth('thinking');
    const show = () => {
      if (epochRef.current !== epoch) return;
      setSubtitle(r.reply);
      setSubKey((k) => k + 1);
      setPhaseBoth('speaking');
    };

    if (s.speak) {
      const v = emotionVoice(r.emotion);
      await speakReply(r.reply, {
        apiKey: s.apiKey,
        engine: s.ttsEngine || 'gemini',
        voice: s.ttsVoice || 'Charon',
        emotion: r.emotion,
        voiceURI: s.voiceURI,
        rate: s.rate * v.rate,
        pitch: s.pitch * v.pitch,
        onAmp: (a) => core && core.setAmp(a),
        onProgress: setProg,
        onStart: show,
      });
      setVoiceInfo(lastVoice());
    } else {
      show();
      // Ohne Ton läuft der Text in Lesegeschwindigkeit ein
      const words = r.reply.split(/\s+/).length;
      const total = Math.min(14000, 800 + words * 260);
      const t0 = performance.now();
      while (performance.now() - t0 < total && epochRef.current === epoch) {
        setProg(((performance.now() - t0) / total) * r.reply.length * 1.02);
        await sleep(60);
      }
      await sleep(600);
    }
    setProg(Infinity);
    if (epochRef.current !== epoch) return;
    if (phaseRef.current === 'speaking' || phaseRef.current === 'thinking') {
      setPhaseBoth('idle');
      if (core) core.setEmotion(r.emotion, r.secondary, 0.5, r.intensity * 0.7);
      await maybeAutoListen(r, epoch);
    }
  };

  // Vision wächst: kleine Erkenntnisse sammeln, alle zehn zu einem Selbstbild verdichten
  const growSelf = (note) => {
    const cur = selfRef.current;
    const next = { ...cur, pending: [...cur.pending, note].slice(-30), total: (cur.total || 0) + 1 };
    selfRef.current = next;
    save('self', next);
    setSelfInfo(next);
    if (next.pending.length >= 10 && !consolidatingRef.current) {
      consolidatingRef.current = true;
      const s = settingsRef.current;
      const batch = next.pending.slice();
      sleep(90000)
        .then(() => consolidateSelf({ apiKey: s.apiKey, models: enabledModels(s), name: s.name || 'Mohamed', image: next.image, notes: batch }))
        .then((image) => {
          if (!image) return;
          const now = selfRef.current;
          const merged = { ...now, image, pending: now.pending.slice(batch.length) };
          selfRef.current = merged;
          save('self', merged);
          setSelfInfo(merged);
        })
        .catch(() => {})
        .finally(() => {
          consolidatingRef.current = false;
        });
    }
  };

  const converse = async ({ audioB64, text }) => {
    setPhaseBoth('thinking');
    setError('');
    setSearchInfo(null);
    const epoch = epochRef.current;
    const ctl = new AbortController();
    abortRef.current = ctl;
    const s = settingsRef.current;
    let imageB64 = null;
    if (cameraOnRef.current && videoRef.current) imageB64 = grabFrame(videoRef.current);

    // Statuszeile: welches Modell gerade antwortet und wie lange schon
    const t0 = Date.now();
    let step = null;
    let waitText = '';
    const compose = () => {
      const sec = Math.round((Date.now() - t0) / 1000);
      if (waitText) return waitText;
      const m = step ? String(step.model).replace(/^gemini-/, '') : '';
      return (m ? m + (step.total > 1 ? ' · ' + step.index + ' von ' + step.total : '') + ' · ' : 'Ich denke nach · ') + sec + ' s · Tippen bricht ab';
    };
    const iv = setInterval(() => {
      if (epochRef.current === epoch) setNote(compose());
    }, 1000);
    setNote(compose());

    try {
      const r = await askVision({
        apiKey: s.apiKey,
        models: enabledModels(s),
        name: s.name || 'Mohamed',
        facts: factsRef.current,
        history: historyRef.current.slice(-24),
        mood: moodRef.current,
        lastChatAt: lastChatRef.current,
        homeStop: s.homeStop || 'Hausenring',
        search: s.webSearch !== false,
        speed: s.speed || 'fast',
        self: selfRef.current,
        audioB64,
        imageB64,
        text,
        tools: buildTools(),
        signal: ctl.signal,
        onStep: (st) => {
          step = st;
          waitText = '';
        },
        onWait: (sec) => {
          waitText = 'Kurz warten, Vision ist gleich wieder frei (' + sec + ' s) …';
        },
      });

      clearInterval(iv);
      // Während des Denkens abgebrochen oder etwas Neues begonnen: Antwort verwerfen
      if (epochRef.current !== epoch) return;
      if (!r.reply || /^[.…\s]*$/.test(r.reply)) {
        setNote('');
        setError('Vision hat keine Antwort formuliert. Frag bitte noch einmal.');
        setPhaseBoth('idle');
        return;
      }
      setNote('');
      setSearchInfo({ wanted: r.searchWanted, searched: r.searched, grounded: r.grounded, why: r.searchWhy, usedTools: r.tools && r.tools.length > 0 });
      lastChatRef.current = Date.now();
      save('lastChatAt', lastChatRef.current);

      historyRef.current = [
        ...historyRef.current,
        { role: 'user', text: r.transcript || '(Sprachnachricht)' },
        { role: 'model', text: r.reply },
      ].slice(-40);
      save('history', historyRef.current);

      if (r.remember) {
        const next = withFact(factsRef.current, r.remember, r.rememberTopic);
        if (next !== factsRef.current) {
          factsRef.current = next;
          saveFacts(next);
          setFactsCount(next.length);
          setTick((n) => n + 1);
        }
      }

      if (r.growth) growSelf(r.growth);

      moodRef.current = { emotion: r.emotion, intensity: r.intensity };
      setHeard(r.transcript);
      await deliver(r);
    } catch (e) {
      clearInterval(iv);
      if ((e && e.cancelled) || epochRef.current !== epoch) return;
      setNote('');
      setError(e && e.message ? e.message : String(e));
      setPhaseBoth('idle');
    } finally {
      clearInterval(iv);
      if (abortRef.current === ctl) abortRef.current = null;
    }
  };

  // which: die Aufnahme, die das Ende meldet. Ein veraltetes Signal einer anderen Aufnahme darf die laufende nie beenden.
  const finishListening = async (which) => {
    const rec = recorderRef.current;
    if (which && which !== rec) {
      which.cancel();
      return;
    }
    if (!rec) return;
    recorderRef.current = null;
    const auto = rec.auto;
    if (coreRef.current) coreRef.current.setAmp(0);
    if (rec.starting) {
      // Das Mikrofon startet noch: abbrechen, der Start räumt selbst auf
      rec.stop();
      setPhaseBoth('idle');
      return;
    }
    setPhaseBoth('thinking');
    const epoch = epochRef.current;
    let result;
    try {
      result = await rec.stop();
    } catch (e) {
      if (epochRef.current !== epoch) return;
      setError('Aufnahme fehlgeschlagen: ' + (e.message || e));
      setPhaseBoth('idle');
      return;
    }
    if (epochRef.current !== epoch) return;
    // Von Hand beendet: auch eine leise Stimme zählt, solange der Pegel über dem Rauschen lag
    const heardSomething = result.heard || (!auto && result.peak >= MIN_PEAK && result.seconds > 0.5);
    if (!heardSomething) {
      setPhaseBoth('idle');
      // Bei automatisch geöffnetem Mikrofon ist Schweigen völlig in Ordnung
      if (!auto) setError('Ich habe nichts gehört. Tippe und sprich noch einmal.');
      return;
    }
    await converse({ audioB64: result.b64 });
  };

  const startListening = async ({ auto = false } = {}) => {
    // Läuft schon eine Aufnahme (oder startet gerade eine), gibt es nie eine zweite
    if (recorderRef.current) return;
    setError('');
    if (!auto) setHeard('');
    const core = coreRef.current;
    const rec = new Recorder({
      onLevel: (l) => core && core.setAmp(l),
      onAutoStop: (r) => finishListening(r),
      auto,
    });
    recorderRef.current = rec;
    setListenAuto(auto);
    // Sofort sichtbar machen, dass es losgeht: sonst tippt man beim ersten Mal doppelt
    setPhaseBoth('listening');
    let started = false;
    try {
      started = await rec.start();
    } catch (e) {
      if (recorderRef.current === rec) {
        recorderRef.current = null;
        setPhaseBoth('idle');
        if (!auto) setError('Mikrofon nicht verfügbar: ' + (e && e.message ? e.message : e));
      }
      return;
    }
    if (!started) return; // beim Starten abgebrochen
    if (recorderRef.current !== rec) {
      rec.cancel(); // inzwischen ersetzt oder beendet
      return;
    }
    if (settingsRef.current.haptics) tap('light');
  };

  // Unterbricht Denken oder Sprechen sofort
  const interrupt = (p) => {
    epochRef.current++;
    if (p === 'thinking' && abortRef.current) abortRef.current.abort();
    stopVoice();
    setNote('');
    setProg(Infinity);
    setPhaseBoth('idle');
    if (coreRef.current) coreRef.current.setAmp(0);
  };

  const handleMic = async () => {
    unlock();
    unlockAudio();
    const p = phaseRef.current;
    if (p === 'thinking' || p === 'speaking') {
      interrupt(p);
      return;
    }
    epochRef.current++;
    if (p === 'listening') {
      await finishListening();
      return;
    }
    if (!settingsRef.current.apiKey) {
      setShowSettings(true);
      setError('Trage zuerst deinen Gemini-Key ein.');
      return;
    }
    await startListening();
  };

  const submitText = async (e) => {
    e.preventDefault();
    unlock();
    unlockAudio();
    const t = textValue.trim();
    if (!t) return;
    if (!settingsRef.current.apiKey) {
      setShowSettings(true);
      setError('Trage zuerst deinen Gemini-Key ein.');
      return;
    }
    // Wer schreibt, während Vision spricht oder denkt oder zuhört, unterbricht sie
    const p = phaseRef.current;
    if (p === 'listening') {
      const rec = recorderRef.current;
      recorderRef.current = null;
      if (rec) rec.cancel();
      interrupt(p);
    } else if (p === 'thinking' || p === 'speaking') {
      interrupt(p);
    }
    epochRef.current++;
    setTextValue('');
    setHeard(t);
    await converse({ text: t });
  };

  /* --- Kamera --- */
  const openCamera = async (face) => {
    try {
      streamRef.current = await startCamera(videoRef.current, face);
      facingRef.current = face;
      cameraOnRef.current = true;
      setCameraOn(true);
      if (coreRef.current) coreRef.current.setCompact(true);
    } catch (e) {
      cameraOnRef.current = false;
      setCameraOn(false);
      setError('Kamera nicht verfügbar: ' + (e && e.message ? e.message : e));
    }
  };

  const closeCamera = () => {
    stopCamera(streamRef.current, videoRef.current);
    streamRef.current = null;
    cameraOnRef.current = false;
    setCameraOn(false);
    if (coreRef.current) coreRef.current.setCompact(false);
  };

  const toggleCamera = async () => {
    unlockAudio();
    if (cameraOnRef.current) closeCamera();
    else await openCamera(facing);
  };

  const flipCamera = async () => {
    const next = facing === 'environment' ? 'user' : 'environment';
    setFacing(next);
    stopCamera(streamRef.current, videoRef.current);
    streamRef.current = null;
    await openCamera(next);
  };

  /* --- Einstellungen: Hilfsfunktionen --- */
  const previewEmotion = (id) => {
    applyEmotion(id, null, 0.85);
    if (settingsRef.current.haptics) forEmotion(id);
  };

  const testVoice = async (opts = {}) => {
    unlock();
    unlockAudio();
    const s = settingsRef.current;
    const core = coreRef.current;
    if (phaseRef.current === 'thinking' || phaseRef.current === 'listening') return;
    const epoch = ++epochRef.current;
    setPhaseBoth('thinking');
    await speakReply('Hallo ' + (s.name || 'Mohamed') + '. Ich bin Vision. Schön, dass du da bist.', {
      apiKey: s.apiKey,
      engine: opts.engine || s.ttsEngine || 'gemini',
      voice: opts.voice || s.ttsVoice || 'Charon',
      emotion: 'calm',
      voiceURI: s.voiceURI,
      rate: s.rate,
      pitch: s.pitch,
      onAmp: (a) => core && core.setAmp(a),
      onStart: () => {
        if (epochRef.current === epoch) setPhaseBoth('speaking');
      },
    });
    setVoiceInfo(lastVoice());
    if (epochRef.current === epoch && (phaseRef.current === 'speaking' || phaseRef.current === 'thinking')) setPhaseBoth('idle');
  };

  const previewVoice = (voice) => testVoice({ engine: 'gemini', voice });

  const askNotify = async () => {
    const ok = await ensurePermission();
    setNotifState(ok ? 'granted' : await permissionState());
    setPending(await pendingCount());
    setDiag(notifDiag());
    if (!ok) {
      const d = notifDiag();
      setError(d.error ? 'Benachrichtigungen: ' + d.error : 'Benachrichtigungen sind abgelehnt. Erlaube sie in den iOS-Einstellungen für Vision.');
    }
  };

  const testReminder = async () => {
    try {
      await addReminder('Das ist deine Test-Erinnerung von Vision.', new Date(Date.now() + 10000));
      setNotifState('granted');
      setPending(await pendingCount());
      setError('Test gesetzt. Schiebe die App jetzt in den Hintergrund, in 10 Sekunden kommt das Banner.');
    } catch (e) {
      setError(e && e.message ? e.message : String(e));
      setDiag(notifDiag());
    }
  };

  const clearHistory = () => {
    historyRef.current = [];
    remove('history');
    setSubtitle('');
    setHeard('');
  };

  const resetSelf = () => {
    const empty = { image: '', pending: [], total: 0 };
    selfRef.current = empty;
    save('self', empty);
    setSelfInfo(empty);
  };

  const clearFacts = () => {
    factsRef.current = [];
    remove('facts');
    setFactsCount(0);
    setTick((n) => n + 1);
  };

  const dropFact = (i) => {
    factsRef.current = factsRef.current.filter((_, j) => j !== i);
    saveFacts(factsRef.current);
    setFactsCount(factsRef.current.length);
    setTick((n) => n + 1);
  };

  const hint = note && phase === 'thinking' ? note : phase === 'idle' && !subtitle ? STATUS.idle : phase === 'idle' ? '' : STATUS[phase];

  if (fatal) {
    return (
      <div className="fatal">
        <h1>Vision</h1>
        <p>{fatal}</p>
      </div>
    );
  }

  const showSub = subtitle && phase !== 'thinking' && (phase !== 'listening' || listenAuto);

  return (
    <div className={'app ' + boot + (cameraOn ? ' cam-on' : '') + (showSettings ? ' sheet-open' : '') + (side ? ' side-open' : '')}>
      <canvas ref={canvasRef} className="stage" onClick={handleMic} />

      <div className={'cam' + (cameraOn ? ' on' : '')}>
        <video ref={videoRef} playsInline muted />
        <i className="c tl" />
        <i className="c tr" />
        <i className="c bl" />
        <i className="c br" />
        <div className="scan" />
        {cameraOn && (
          <button className="flip glass" onClick={flipCamera} aria-label="Kamera wechseln">
            <FlipIcon />
          </button>
        )}
      </div>

      <header className="top">
        <button className="brand" onClick={() => setSide(true)} aria-label="Seitenleiste">
          Vision
        </button>
        <span className="pill glass">
          <i />
          {EMOTIONS[emotionId].label}
        </span>
      </header>

      <div className="wordmark" aria-hidden="true">
        <span>Vision</span>
      </div>

      <div className="bottom">
        {heard && phase !== 'listening' && <p className="heard">„{heard}“</p>}
        {error && (
          <p className="error glass" onClick={() => setError('')}>
            {error}
          </p>
        )}
        {showSub ? (
          <div key={subKey} className="subcard glass">
            <Reveal text={subtitle} progress={progress} />
          </div>
        ) : (
          <p className="hint">{hint}</p>
        )}
        {showSub && searchInfo && searchInfo.grounded && <p className="srch">Mit Websuche beantwortet</p>}
        {showSub && searchInfo && searchInfo.wanted && !searchInfo.searched && !searchInfo.usedTools && (
          <p className="srch bad">Ohne Websuche beantwortet: {searchInfo.why || 'Suche war nicht möglich'}</p>
        )}
        {showSub && phase === 'listening' && <p className="hint">{STATUS.listening}</p>}

        {textMode && (
          <form className="textbar glass" onSubmit={submitText}>
            <input
              value={textValue}
              onChange={(e) => setTextValue(e.target.value)}
              placeholder="Schreib etwas …"
              enterKeyHint="send"
            />
            <button type="submit">Senden</button>
          </form>
        )}

        <div className="dock glass">
          <button className={'ib' + (cameraOn ? ' on' : '')} onClick={toggleCamera} aria-label="Kamera">
            <CameraIcon />
          </button>
          <button className={'ib' + (textMode ? ' on' : '')} onClick={() => setTextMode((v) => !v)} aria-label="Tastatur">
            <KeyboardIcon />
          </button>
          <button className={'mic ' + phase} onClick={handleMic} aria-label="Sprechen">
            <span />
          </button>
          <button
            className={'ib' + (settings.speak ? '' : ' off')}
            onClick={() => {
              if (settings.speak) stopVoice();
              setSettings((s) => ({ ...s, speak: !s.speak }));
            }}
            aria-label="Ton"
          >
            <SpeakerIcon off={!settings.speak} />
          </button>
          <button className="ib" onClick={() => setShowSettings(true)} aria-label="Einstellungen">
            <SlidersIcon />
          </button>
        </div>
      </div>

      {showSettings && (
        <Settings
          settings={settings}
          setSettings={setSettings}
          voices={voices}
          onClose={() => setShowSettings(false)}
          onPreview={previewEmotion}
          onTestVoice={testVoice}
          onTestReminder={testReminder}
          onClearHistory={clearHistory}
          onClearFacts={clearFacts}
          factsCount={factsCount}
          activeEmotion={emotionId}
          notifState={notifState}
          pending={pending}
          onAskNotify={askNotify}
          selfInfo={selfInfo}
          onResetSelf={resetSelf}
          voiceInfo={voiceInfo}
          onPreviewVoice={previewVoice}
          diag={diag}
        />
      )}

      <Sidebar
        open={side}
        onClose={() => setSide(false)}
        tick={tick}
        facts={factsRef.current}
        onDropFact={dropFact}
        onChange={() => {
          setTick((n) => n + 1);
          pendingCount().then(setPending);
        }}
      />
    </div>
  );
}
