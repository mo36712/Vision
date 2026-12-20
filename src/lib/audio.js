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

export class Recorder {
  constructor({ onLevel, onAutoStop, maxMs = 30000, silenceMs = 1300, noSpeechMs = 7000 } = {}) {
    this.onLevel = onLevel || (() => {});
    this.onAutoStop = onAutoStop || (() => {});
    this.maxMs = maxMs;
    this.silenceMs = silenceMs;
    this.noSpeechMs = noSpeechMs;
    this.chunks = [];
    this.active = false;
  }

  async start() {
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 },
    });
    const AC = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AC();
    if (this.ctx.state === 'suspended') await this.ctx.resume();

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
    this.floorSum = 0;
    this.floorN = 0;
    this.threshold = 0.02;
    this.fired = false;
    this.active = true;

    this.proc.onaudioprocess = (e) => {
      if (!this.active) return;
      const input = e.inputBuffer.getChannelData(0);
      this.chunks.push(new Float32Array(input));

      let sum = 0;
      for (let i = 0; i < input.length; i++) sum += input[i] * input[i];
      const rms = Math.sqrt(sum / input.length);
      this.onLevel(Math.min(1, rms * 9));

      const now = performance.now();
      // Die ersten ~0,5 s messen den Grundlärm
      if (this.floorN < 6) {
        this.floorSum += rms;
        this.floorN++;
        if (this.floorN === 6) {
          this.threshold = Math.max(0.015, (this.floorSum / 6) * 3.5);
        }
        return;
      }
      if (rms > this.threshold) {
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
      this.proc && (this.proc.onaudioprocess = null);
      this.src && this.src.disconnect();
      this.proc && this.proc.disconnect();
      this.mute && this.mute.disconnect();
    } catch {
      // egal
    }
    const rate = this.ctx ? this.ctx.sampleRate : 48000;
    if (this.stream) this.stream.getTracks().forEach((t) => t.stop());
    if (this.ctx) {
      try {
        await this.ctx.close();
      } catch {
        // egal
      }
    }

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
