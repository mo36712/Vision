import React, { useEffect, useRef, useState } from 'react';
import { VisionCore } from './core/VisionCore.js';
import { EMOTIONS, EMOTION_IDS, emotionCss, emotionVoice } from './core/emotions.js';
import { askVision } from './lib/gemini.js';
import { Recorder } from './lib/audio.js';
import { speak, stopSpeaking, unlock, onVoicesChanged } from './lib/speech.js';
import { startCamera, stopCamera, grabFrame } from './lib/camera.js';
import { tap, forEmotion } from './lib/haptics.js';
import { load, save, remove, DEFAULT_SETTINGS, MODELS } from './lib/storage.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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

/* ---------- Einstellungen ---------- */
function Settings({
  settings,
  setSettings,
  voices,
  onClose,
  onPreview,
  onTestVoice,
  onClearHistory,
  onClearFacts,
  factsCount,
  activeEmotion,
}) {
  const set = (k, v) => setSettings((s) => ({ ...s, [k]: v }));
  return (
    <div className="sheet-wrap">
      <div className="sheet">
        <div className="sheet-head">
          <h2>Einstellungen</h2>
          <button className="done" onClick={onClose}>
            Fertig
          </button>
        </div>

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

        <label className="field">
          <span>Modell</span>
          <input
            list="vision-models"
            value={settings.model}
            onChange={(e) => set('model', e.target.value.trim())}
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
          />
          <datalist id="vision-models">
            {MODELS.map((m) => (
              <option key={m} value={m} />
            ))}
          </datalist>
        </label>

        <label className="field">
          <span>Dein Name</span>
          <input value={settings.name} onChange={(e) => set('name', e.target.value)} />
        </label>

        <label className="field">
          <span>Stimme</span>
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
            „Erweitert“- oder „Premium“-Stimme laden.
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

        <div className="row2">
          <button className="chip wide" onClick={onTestVoice}>
            Stimme testen
          </button>
          <button className={'chip wide' + (settings.haptics ? ' sel' : '')} onClick={() => set('haptics', !settings.haptics)}>
            Haptik {settings.haptics ? 'an' : 'aus'}
          </button>
        </div>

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
  const [settings, setSettings] = useState(() => ({ ...DEFAULT_SETTINGS, ...load('settings', {}) }));
  const [phase, setPhase] = useState('idle');
  const [subtitle, setSubtitle] = useState('');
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
  const [factsCount, setFactsCount] = useState(() => load('facts', []).length);

  const canvasRef = useRef(null);
  const videoRef = useRef(null);
  const coreRef = useRef(null);
  const streamRef = useRef(null);
  const recorderRef = useRef(null);

  const phaseRef = useRef('idle');
  const settingsRef = useRef(settings);
  const cameraOnRef = useRef(false);
  const historyRef = useRef(load('history', []));
  const factsRef = useRef(load('facts', []));
  const moodRef = useRef({ emotion: 'neutral', intensity: 0.5 });

  settingsRef.current = settings;

  const setPhaseBoth = (p) => {
    phaseRef.current = p;
    setPhase(p);
    if (coreRef.current) coreRef.current.setState(p);
  };

  const applyEmotion = (id, secondary, intensity) => {
    if (coreRef.current) {
      coreRef.current.setEmotion(id, secondary, 0.5, intensity);
      coreRef.current.pulse();
    }
    document.documentElement.style.setProperty('--accent', emotionCss(id));
    setEmotionId(id);
  };

  /* --- Start: Kern, Stimmen, Aufräumen --- */
  useEffect(() => {
    document.documentElement.style.setProperty('--accent', emotionCss('neutral'));

    let core = null;
    try {
      core = new VisionCore(canvasRef.current);
      coreRef.current = core;
      core.start();
    } catch (e) {
      setFatal(e.message || String(e));
    }

    const onResize = () => core && core.resize();
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);

    const onVis = () => {
      if (!core) return;
      if (document.hidden) {
        core.stop();
        if (recorderRef.current) {
          recorderRef.current.cancel();
          recorderRef.current = null;
          phaseRef.current = 'idle';
          setPhase('idle');
          core.setState('idle');
        }
      } else {
        core.resize();
        core.start();
      }
    };
    document.addEventListener('visibilitychange', onVis);

    const offVoices = onVoicesChanged(setVoices);

    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
      document.removeEventListener('visibilitychange', onVis);
      offVoices();
      stopSpeaking();
      if (streamRef.current) stopCamera(streamRef.current, videoRef.current);
      if (core) core.destroy();
    };
  }, []);

  useEffect(() => {
    save('settings', settings);
  }, [settings]);

  useEffect(() => {
    if (coreRef.current) coreRef.current.setLift(showSettings);
  }, [showSettings]);

  // Sanfte Haptik, solange Vision nachdenkt
  useEffect(() => {
    if (phase !== 'thinking' || !settings.haptics) return undefined;
    const id = setInterval(() => tap('light'), 1500);
    return () => clearInterval(id);
  }, [phase, settings.haptics]);

  /* --- Gespräch --- */
  const deliver = async (r) => {
    const s = settingsRef.current;
    const core = coreRef.current;
    applyEmotion(r.emotion, r.secondary, r.intensity);
    setSubtitle(r.reply);
    setSubKey((k) => k + 1);
    if (s.haptics) forEmotion(r.emotion);

    setPhaseBoth('speaking');
    if (s.speak) {
      const v = emotionVoice(r.emotion);
      await speak(r.reply, {
        voiceURI: s.voiceURI,
        rate: s.rate * v.rate,
        pitch: s.pitch * v.pitch,
        onAmp: (a) => core && core.setAmp(a),
      });
    } else {
      await sleep(Math.min(9000, 1200 + r.reply.length * 55));
    }
    if (phaseRef.current === 'speaking') {
      setPhaseBoth('idle');
      if (core) core.setEmotion(r.emotion, r.secondary, 0.5, r.intensity * 0.7);
    }
  };

  const converse = async ({ audioB64, text }) => {
    setPhaseBoth('thinking');
    setError('');
    const s = settingsRef.current;
    let imageB64 = null;
    if (cameraOnRef.current && videoRef.current) imageB64 = grabFrame(videoRef.current);

    try {
      const r = await askVision({
        apiKey: s.apiKey,
        model: s.model,
        name: s.name || 'Mohamed',
        facts: factsRef.current,
        history: historyRef.current.slice(-16),
        mood: moodRef.current,
        audioB64,
        imageB64,
        text,
      });

      historyRef.current = [
        ...historyRef.current,
        { role: 'user', text: r.transcript || '(Sprachnachricht)' },
        { role: 'model', text: r.reply },
      ].slice(-40);
      save('history', historyRef.current);

      if (r.remember && !factsRef.current.includes(r.remember)) {
        factsRef.current = [...factsRef.current, r.remember].slice(-40);
        save('facts', factsRef.current);
        setFactsCount(factsRef.current.length);
      }

      moodRef.current = { emotion: r.emotion, intensity: r.intensity };
      setHeard(r.transcript);
      await deliver(r);
    } catch (e) {
      setError(e && e.message ? e.message : String(e));
      setPhaseBoth('idle');
    }
  };

  const finishListening = async () => {
    const rec = recorderRef.current;
    if (!rec) return;
    recorderRef.current = null;
    if (coreRef.current) coreRef.current.setAmp(0);
    setPhaseBoth('thinking');
    let result;
    try {
      result = await rec.stop();
    } catch (e) {
      setError('Aufnahme fehlgeschlagen: ' + (e.message || e));
      setPhaseBoth('idle');
      return;
    }
    if (!result.heard) {
      setPhaseBoth('idle');
      setError('Ich habe nichts gehört. Tippe und sprich noch einmal.');
      return;
    }
    await converse({ audioB64: result.b64 });
  };

  const startListening = async () => {
    setError('');
    setHeard('');
    const core = coreRef.current;
    const rec = new Recorder({
      onLevel: (l) => core && core.setAmp(l),
      onAutoStop: () => finishListening(),
    });
    try {
      await rec.start();
    } catch (e) {
      setError('Mikrofon nicht verfügbar: ' + (e && e.message ? e.message : e));
      return;
    }
    recorderRef.current = rec;
    setPhaseBoth('listening');
    if (settingsRef.current.haptics) tap('light');
  };

  const handleMic = async () => {
    unlock();
    const p = phaseRef.current;
    if (p === 'thinking') return;
    if (p === 'speaking') {
      stopSpeaking();
      setPhaseBoth('idle');
      if (coreRef.current) coreRef.current.setAmp(0);
      return;
    }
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
    const t = textValue.trim();
    if (!t || phaseRef.current !== 'idle') return;
    if (!settingsRef.current.apiKey) {
      setShowSettings(true);
      setError('Trage zuerst deinen Gemini-Key ein.');
      return;
    }
    setTextValue('');
    setHeard(t);
    await converse({ text: t });
  };

  /* --- Kamera --- */
  const openCamera = async (face) => {
    try {
      streamRef.current = await startCamera(videoRef.current, face);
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

  const testVoice = async () => {
    unlock();
    const s = settingsRef.current;
    const core = coreRef.current;
    setPhaseBoth('speaking');
    await speak('Hallo ' + (s.name || 'Mohamed') + '. Ich bin Vision.', {
      voiceURI: s.voiceURI,
      rate: s.rate,
      pitch: s.pitch,
      onAmp: (a) => core && core.setAmp(a),
    });
    if (phaseRef.current === 'speaking') setPhaseBoth('idle');
  };

  const clearHistory = () => {
    historyRef.current = [];
    remove('history');
    setSubtitle('');
    setHeard('');
  };

  const clearFacts = () => {
    factsRef.current = [];
    remove('facts');
    setFactsCount(0);
  };

  const hint = phase === 'idle' && !subtitle ? STATUS.idle : phase === 'idle' ? '' : STATUS[phase];

  if (fatal) {
    return (
      <div className="fatal">
        <h1>VISION</h1>
        <p>{fatal}</p>
      </div>
    );
  }

  return (
    <div className="app">
      <canvas ref={canvasRef} className="stage" onClick={handleMic} />

      <div className={'cam' + (cameraOn ? ' on' : '')}>
        <video ref={videoRef} playsInline muted />
        <i className="c tl" />
        <i className="c tr" />
        <i className="c bl" />
        <i className="c br" />
        <div className="scan" />
        {cameraOn && (
          <button className="flip" onClick={flipCamera} aria-label="Kamera wechseln">
            <FlipIcon />
          </button>
        )}
      </div>

      <header className="top">
        <span className="brand">VISION</span>
        <span className="pill">
          <i />
          {EMOTIONS[emotionId].label}
        </span>
      </header>

      <div className="bottom">
        {heard && phase !== 'listening' && <p className="heard">„{heard}“</p>}
        {error && (
          <p className="error" onClick={() => setError('')}>
            {error}
          </p>
        )}
        {subtitle && phase !== 'listening' && phase !== 'thinking' ? (
          <p key={subKey} className="sub">
            {subtitle}
          </p>
        ) : (
          <p className="hint">{hint}</p>
        )}

        {textMode && (
          <form className="textbar" onSubmit={submitText}>
            <input
              value={textValue}
              onChange={(e) => setTextValue(e.target.value)}
              placeholder="Schreib etwas …"
              enterKeyHint="send"
            />
            <button type="submit">Senden</button>
          </form>
        )}

        <div className="controls">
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
              if (settings.speak) stopSpeaking();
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
          onClearHistory={clearHistory}
          onClearFacts={clearFacts}
          factsCount={factsCount}
          activeEmotion={emotionId}
        />
      )}
    </div>
  );
}
