// Mikrofon-Aufnahme direkt als WAV (16 kHz, mono), damit Gemini sie ohne Umwege versteht.
// Erkennt automatisch, wenn du fertig gesprochen hast.

function bytesToBase64(bytes) {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

function downsample(samples, fromRate, toRate) {
  if (fromRate === toRate) return samples;
  const ratio = fromRate / toRate;
  const outLen = Math.floor(samples.length / ratio);
  const out = new Float32Array(outLen);
  for (let i = 0; i < outLen; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(samples.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    for (let j = start; j < end; j++) sum += samples[j];
    out[i] = end > start ? sum / (end - start) : 0;
  }
  return out;
}

function encodeWav(samples, rate) {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const writeStr = (off, s) => {
    for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, samples.length * 2, true);
  let off = 44;
  for (let i = 0; i < samples.length; i++, off += 2) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(off, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Uint8Array(buffer);
}

// Ein gemeinsamer AudioContext, der beim ersten Tippen freigeschaltet wird.
// So darf Vision das Mikrofon später auch von selbst öffnen (z. B. nach einer Rückfrage).
let sharedCtx = null;

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function makeContext() {
  const AC = window.AudioContext || window.webkitAudioContext;
  return AC ? new AC() : null;
}

export function unlockAudio() {
  try {
    if (sharedCtx && sharedCtx.state === 'closed') sharedCtx = null;
    if (!sharedCtx) sharedCtx = makeContext();
    if (sharedCtx && sharedCtx.state !== 'running') sharedCtx.resume().catch(() => {});
  } catch {
    // egal
  }
}

async function ensureRunning(ctx, ms) {
  if (ctx.state === 'running') return true;
  await Promise.race([ctx.resume().catch(() => {}), wait(ms)]);
  return ctx.state === 'running';
}

async function getRunningContext() {
  unlockAudio();
  if (sharedCtx) await ensureRunning(sharedCtx, 1500);
  return sharedCtx;
}

// Falls der Kontext nach dem Mikrofon-Start nicht anläuft (iOS), einmal einen frischen anlegen
async function freshRunningContext() {
  try {
    if (sharedCtx) sharedCtx.close().catch(() => {});
  } catch {
    // egal
  }
  sharedCtx = null;
  try {
    sharedCtx = makeContext();
  } catch {
    sharedCtx = null;
  }
  if (sharedCtx) await ensureRunning(sharedCtx, 2000);
  return sharedCtx;
}

// Für die Wiedergabe der Gemini-Stimme: derselbe, bereits freigeschaltete AudioContext
export async function getPlaybackContext() {
  return getRunningContext();
}

// iOS: "playback" macht Web-Audio auch bei aktivem Stumm-Schalter hörbar, "auto" ist für die Aufnahme nötig
export function setAudioSession(type) {
  try {
    if (typeof navigator !== 'undefined' && navigator.audioSession && navigator.audioSession.type !== type) {
      navigator.audioSession.type = type;
    }
  } catch {
    // egal
  }
}

// Pegelgrenze: darunter gilt eine von Hand beendete Aufnahme als "nichts gehört"
export const MIN_PEAK = 0.006;

export class Recorder {
  // silenceMs: so lange darf es still sein, bevor Vision denkt, du bist fertig
  // settleMs: die ersten Millisekunden zählen nicht als Sprache (Einschalt-Knacken, Nachhall von Visions Stimme)
  constructor({ onLevel, onAutoStop, maxMs = 120000, silenceMs = 2400, noSpeechMs = 7000, auto = false, settleMs } = {}) {
    this.onLevel = onLevel || (() => {});
    this.onAutoStop = onAutoStop || (() => {});
    this.maxMs = maxMs;
    this.silenceMs = silenceMs;
    this.noSpeechMs = noSpeechMs;
    this.auto = auto;
    this.settleMs = settleMs !== undefined ? settleMs : auto ? 550 : 250;
    this.chunks = [];
    this.active = false;
    this.starting = false;
    this.aborted = false;
    this.peak = 0;
    this.heard = false;
  }

  // Gibt true zurück, wenn die Aufnahme läuft. false: wurde während des Startens abgebrochen.
  async start() {
    this.starting = true;
    this.aborted = false;
    try {
      setAudioSession('auto');
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 },
      });
      if (this.aborted) {
        this.release();
        return false;
      }
      this.ctx = await getRunningContext();
      if (!this.ctx) throw new Error('Audio ist auf diesem Gerät nicht verfügbar.');
      if (this.ctx.state !== 'running') {
        // Nach der Mikrofon-Freigabe noch einmal versuchen, zuletzt mit einem frischen Kontext
        let ok = await ensureRunning(this.ctx, 1500);
        if (!ok) {
          this.ctx = await freshRunningContext();
          ok = !!this.ctx && this.ctx.state === 'running';
        }
        if (!ok) throw new Error('Die Audio-Aufnahme ist gesperrt. Tippe noch einmal.');
      }
      if (this.aborted) {
        this.release();
        return false;
      }

      this.src = this.ctx.createMediaStreamSource(this.stream);
      this.proc = this.ctx.createScriptProcessor(4096, 1, 1);
      this.mute = this.ctx.createGain();
      this.mute.gain.value = 0;
      this.src.connect(this.proc);
      this.proc.connect(this.mute);
      this.mute.connect(this.ctx.destination);

      this.chunks = [];
      this.startedAt = performance.now();
      this.lastVoice = this.startedAt;
      this.heard = false;
      this.peak = 0;
      this.floor = null; // Grundrauschen: folgt den leisesten Stellen, steigt nur sehr langsam
      this.smooth = 0;
      this.fired = false;
      this.active = true;
      this.proc.onaudioprocess = (e) => this.process(e);
      return true;
    } catch (e) {
      this.release();
      throw e;
    } finally {
      this.starting = false;
    }
  }

  process(e) {
    if (!this.active) return;
    const input = e.inputBuffer.getChannelData(0);
    const now = performance.now();
    const elapsed = now - this.startedAt;
    // Nach dem Ende der Aufnahmezeit nichts mehr sammeln, damit der Speicher nie volllaufen kann
    if (elapsed <= this.maxMs + 5000) this.chunks.push(new Float32Array(input));

    let sum = 0;
    for (let i = 0; i < input.length; i++) sum += input[i] * input[i];
    const rms = Math.sqrt(sum / input.length);
    this.smooth = this.smooth * 0.6 + rms * 0.4;
    this.onLevel(Math.min(1, this.smooth * 9));

    if (this.floor === null) this.floor = rms;
    if (rms < this.floor) this.floor = this.floor * 0.5 + rms * 0.5;
    else this.floor += (rms - this.floor) * 0.0006;
    this.floor = Math.max(0.0015, this.floor);
    const threshold = Math.max(0.01, this.floor * 2.8);

    if (elapsed >= this.settleMs) {
      if (this.smooth > this.peak) this.peak = this.smooth;
      if (this.smooth > threshold) {
        this.heard = true;
        this.lastVoice = now;
      }
    } else {
      this.lastVoice = now;
    }
    const quietFor = now - this.lastVoice;
    const done =
      (this.heard && quietFor > this.silenceMs) ||
      (!this.heard && elapsed > this.noSpeechMs) ||
      elapsed > this.maxMs;
    if (done && !this.fired) {
      this.fired = true;
      this.onAutoStop(this);
      // Sicherheitsnetz: Kümmert sich niemand um das Ende, gibt die Aufnahme das Mikrofon selbst frei
      setTimeout(() => {
        if (this.active) this.stop();
      }, 4000);
    }
  }

  release() {
    this.active = false;
    try {
      if (this.proc) this.proc.onaudioprocess = null;
      if (this.src) this.src.disconnect();
      if (this.proc) this.proc.disconnect();
      if (this.mute) this.mute.disconnect();
    } catch {
      // egal
    }
    if (this.stream) this.stream.getTracks().forEach((t) => t.stop());
    this.stream = null;
  }

  // Beendet die Aufnahme und liefert { b64, heard, peak, seconds }
  async stop() {
    if (this.starting) {
      // Noch nicht richtig gestartet: der Start räumt selbst auf, sobald das Mikrofon antwortet
      this.aborted = true;
      return { b64: '', heard: false, peak: 0, seconds: 0, aborted: true };
    }
    const rate = this.ctx ? this.ctx.sampleRate : 48000;
    this.release();

    let total = 0;
    for (const c of this.chunks) total += c.length;
    const all = new Float32Array(total);
    let off = 0;
    for (const c of this.chunks) {
      all.set(c, off);
      off += c.length;
    }
    this.chunks = [];

    const down = downsample(all, rate, 16000);
    const wav = encodeWav(down, 16000);
    return { b64: bytesToBase64(wav), heard: this.heard, peak: this.peak, seconds: down.length / 16000 };
  }

  cancel() {
    this.fired = true;
    return this.stop();
  }
}
