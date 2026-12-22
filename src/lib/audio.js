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

export function unlockAudio() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!sharedCtx) sharedCtx = new AC();
    if (sharedCtx.state === 'suspended') sharedCtx.resume().catch(() => {});
  } catch {
    // egal
  }
}

async function getRunningContext() {
  unlockAudio();
  if (sharedCtx && sharedCtx.state !== 'running') {
    await Promise.race([sharedCtx.resume().catch(() => {}), new Promise((r) => setTimeout(r, 1500))]);
  }
  return sharedCtx;
}

// Für die Wiedergabe der Gemini-Stimme: derselbe, bereits freigeschaltete AudioContext
export async function getPlaybackContext() {
  return getRunningContext();
}

// iOS: "playback" macht Web-Audio auch bei aktivem Stumm-Schalter hörbar, "auto" ist für die Aufnahme nötig
export function setAudioSession(type) {
  try {
    if (typeof navigator !== 'undefined' && navigator.audioSession) navigator.audioSession.type = type;
  } catch {
    // egal
  }
}

export class Recorder {
  // silenceMs: so lange darf es still sein, bevor Vision denkt, du bist fertig
  constructor({ onLevel, onAutoStop, maxMs = 120000, silenceMs = 2400, noSpeechMs = 7000, auto = false } = {}) {
    this.onLevel = onLevel || (() => {});
    this.onAutoStop = onAutoStop || (() => {});
    this.maxMs = maxMs;
    this.silenceMs = silenceMs;
    this.noSpeechMs = noSpeechMs;
    this.auto = auto;
    this.chunks = [];
    this.active = false;
  }

  async start() {
    setAudioSession('auto');
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 },
    });
    this.ctx = await getRunningContext();
    if (!this.ctx) throw new Error('Audio ist auf diesem Gerät nicht verfügbar.');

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
    this.floor = null; // Grundrauschen: folgt den leisesten Stellen, steigt nur sehr langsam
    this.smooth = 0;
    this.fired = false;
    this.active = true;

    this.proc.onaudioprocess = (e) => {
      if (!this.active) return;
      const input = e.inputBuffer.getChannelData(0);
      this.chunks.push(new Float32Array(input));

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

      const now = performance.now();
      if (this.smooth > threshold) {
        this.heard = true;
        this.lastVoice = now;
      }
      const elapsed = now - this.startedAt;
      const quietFor = now - this.lastVoice;
      const done =
        (this.heard && quietFor > this.silenceMs) ||
        (!this.heard && elapsed > this.noSpeechMs) ||
        elapsed > this.maxMs;
      if (done && !this.fired) {
        this.fired = true;
        this.onAutoStop();
      }
    };
  }

  // Beendet die Aufnahme und liefert { b64, heard, seconds }
  async stop() {
    this.active = false;
    try {
      if (this.proc) this.proc.onaudioprocess = null;
      if (this.src) this.src.disconnect();
      if (this.proc) this.proc.disconnect();
      if (this.mute) this.mute.disconnect();
    } catch {
      // egal
    }
    const rate = this.ctx ? this.ctx.sampleRate : 48000;
    if (this.stream) this.stream.getTracks().forEach((t) => t.stop());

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
    return { b64: bytesToBase64(wav), heard: this.heard, seconds: down.length / 16000 };
  }

  cancel() {
    this.fired = true;
    return this.stop();
  }
}
