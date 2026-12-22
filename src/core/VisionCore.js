import { VERT_QUAD, FRAG_ORB, VERT_PART, FRAG_PART } from './shaders.js';
import { blendEmotion, NUM_KEYS } from './emotions.js';

function compile(gl, type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh);
    gl.deleteShader(sh);
    throw new Error('Shader-Fehler: ' + log);
  }
  return sh;
}

function makeProgram(gl, vs, fs) {
  const p = gl.createProgram();
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vs));
  gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    throw new Error('Link-Fehler: ' + gl.getProgramInfoLog(p));
  }
  const uniforms = {};
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) {
    const info = gl.getActiveUniform(p, i);
    uniforms[info.name] = gl.getUniformLocation(p, info.name);
  }
  return { program: p, u: uniforms };
}

const clone = (o) => ({ ...o, a: [...o.a], b: [...o.b] });

export class VisionCore {
  constructor(canvas, { particles = 4800 } = {}) {
    this.canvas = canvas;
    this.particleCount = particles;

    this.target = blendEmotion('neutral', null, 0, 0.5);
    this.cur = clone(this.target);

    this.state = 'idle';
    this.stateMix = { think: 0, listen: 0, speak: 0 };
    this.ampTarget = 0;
    this.amp = 0;
    this.burst = 0;

    this.time = 0;
    this.phase = 0;
    this.swirlT = 0;
    this.riseT = 0;
    this.last = 0;
    this.raf = 0;
    this.running = false;

    this.compact = false;
    this.lift = false;
    this.intro = 1;
    this.introActive = false;
    this.layout = { cx: 0, cy: 0.12, r: 0.14 };
    this.layoutTarget = { ...this.layout };

    this.onLost = (e) => {
      e.preventDefault();
      this.ready = false;
    };
    this.onRestored = () => {
      try {
        this.init();
      } catch (err) {
        console.error(err);
      }
    };
    canvas.addEventListener('webglcontextlost', this.onLost, false);
    canvas.addEventListener('webglcontextrestored', this.onRestored, false);

    this.gl = canvas.getContext('webgl', {
      antialias: false,
      alpha: false,
      powerPreference: 'high-performance',
    });
    if (!this.gl) throw new Error('WebGL ist auf diesem Gerät nicht verfügbar.');
    this.init();
    this.resize();
  }

  init() {
    const gl = this.gl;

    this.orb = makeProgram(gl, VERT_QUAD, FRAG_ORB);
    this.part = makeProgram(gl, VERT_PART, FRAG_PART);

    this.quad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

    const seeds = new Float32Array(this.particleCount * 4);
    for (let i = 0; i < seeds.length; i++) seeds[i] = Math.random();
    this.seedBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.seedBuf);
    gl.bufferData(gl.ARRAY_BUFFER, seeds, gl.STATIC_DRAW);

    this.orbPosLoc = gl.getAttribLocation(this.orb.program, 'aPos');
    this.partSeedLoc = gl.getAttribLocation(this.part.program, 'aSeed');
    this.ready = true;
  }

  // ---------- Steuerung ----------

  setEmotion(primary, secondary = null, weight = 0, intensity = 0.7) {
    this.target = blendEmotion(primary, secondary, weight, intensity);
  }

  setState(state) {
    this.state = state;
  }

  setAmp(v) {
    this.ampTarget = Math.max(0, Math.min(1, v));
  }

  pulse() {
    this.burst = 1;
  }

  // Start-Animation: Kern zündet aus einem Lichtpunkt
  playIntro() {
    this.intro = 0;
    this.introActive = true;
    this.burst = 0;
  }

  setCompact(on) {
    this.compact = !!on;
    this.updateLayoutTarget();
  }

  // Kern nach oben schieben, wenn unten ein Menü offen ist
  setLift(on) {
    this.lift = !!on;
    this.updateLayoutTarget();
  }

  updateLayoutTarget() {
    const aspect = this.canvas.width / Math.max(1, this.canvas.height);
    const base = 0.255 * Math.min(aspect, 0.75);
    if (this.compact) {
      this.layoutTarget = { cx: 0, cy: -0.045, r: base * 0.5 };
    } else if (this.lift) {
      this.layoutTarget = { cx: 0, cy: 0.3, r: base * 0.85 };
    } else {
      this.layoutTarget = { cx: 0, cy: 0.1, r: base };
    }
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.dpr = dpr;
    const w = Math.max(2, Math.floor(this.canvas.clientWidth * dpr));
    const h = Math.max(2, Math.floor(this.canvas.clientHeight * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.updateLayoutTarget();
    if (!this.laidOut && this.canvas.clientWidth > 0) {
      this.layout = { ...this.layoutTarget };
      this.laidOut = true;
    }
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    const loop = (now) => {
      if (!this.running) return;
      this.raf = requestAnimationFrame(loop);
      this.frame(now);
    };
    this.raf = requestAnimationFrame(loop);
  }

  stop() {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }

  destroy() {
    this.stop();
    this.canvas.removeEventListener('webglcontextlost', this.onLost);
    this.canvas.removeEventListener('webglcontextrestored', this.onRestored);
  }

  // ---------- Zeichnen ----------

  frame(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - this.last) / 1000));
    this.last = now;
    if (!this.ready) return;

    // Parameter weich angleichen
    const k = 1 - Math.exp(-dt * 3.0);
    for (const key of NUM_KEYS) this.cur[key] += (this.target[key] - this.cur[key]) * k;
    for (let i = 0; i < 3; i++) {
      this.cur.a[i] += (this.target.a[i] - this.cur.a[i]) * k;
      this.cur.b[i] += (this.target.b[i] - this.cur.b[i]) * k;
    }

    // Layout
    const lk = 1 - Math.exp(-dt * 4.0);
    this.layout.cx += (this.layoutTarget.cx - this.layout.cx) * lk;
    this.layout.cy += (this.layoutTarget.cy - this.layout.cy) * lk;
    this.layout.r += (this.layoutTarget.r - this.layout.r) * lk;

    // Zustände
    const goal = {
      think: this.state === 'thinking' ? 1 : 0,
      listen: this.state === 'listening' ? 1 : 0,
      speak: this.state === 'speaking' ? 1 : 0,
    };
    const sk = 1 - Math.exp(-dt * 5.0);
    for (const key of Object.keys(goal)) {
      this.stateMix[key] += (goal[key] - this.stateMix[key]) * sk;
    }

    // Lautstärke: schnell hoch, langsam runter
    const rate = this.ampTarget > this.amp ? 1 - Math.exp(-dt * 30) : 1 - Math.exp(-dt * 7);
    this.amp += (this.ampTarget - this.amp) * rate;

    this.burst *= Math.exp(-dt * 2.2);
    if (this.burst < 0.002) this.burst = 0;

    // Intro: Radius und Helligkeit laufen von 0 auf voll (mit leichtem Überschwingen)
    let introScale = 1;
    let introBright = 1;
    if (this.introActive) {
      const prev = this.intro;
      this.intro = Math.min(1, this.intro + dt / 1.9);
      const t = this.intro;
      const c1 = 1.70158;
      const c3 = c1 + 1;
      const back = 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
      introScale = 0.03 + 0.97 * back;
      introBright = Math.min(1, t * 2.5);
      if (prev < 0.55 && this.intro >= 0.55) this.burst = 1;
      if (this.intro >= 1) this.introActive = false;
    }

    // Zeit (Phasen werden aufintegriert, damit Tempowechsel nicht springen)
    this.time += dt;
    const stateBoost = 1 + this.stateMix.think * 0.8;
    this.phase += dt * this.cur.pulse * 3.0 * stateBoost;
    this.swirlT += dt * this.cur.swirl * (1 + this.stateMix.think * 1.5);
    this.riseT += dt * this.cur.rise * (1 + this.amp * 1.5);

    const gl = this.gl;
    const W = this.canvas.width;
    const H = this.canvas.height;
    const aspect = W / H;
    gl.viewport(0, 0, W, H);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);

    // --- Kern ---
    {
      const { program, u } = this.orb;
      gl.useProgram(program);
      gl.disable(gl.BLEND);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
      gl.enableVertexAttribArray(this.orbPosLoc);
      gl.vertexAttribPointer(this.orbPosLoc, 2, gl.FLOAT, false, 0, 0);
      gl.uniform2f(u.uRes, W, H);
      gl.uniform2f(u.uCenter, this.layout.cx, this.layout.cy);
      gl.uniform1f(u.uRadius, this.layout.r * introScale);
      gl.uniform1f(u.uTime, this.time);
      gl.uniform1f(u.uPhase, this.phase);
      gl.uniform1f(u.uSwirlT, this.swirlT);
      gl.uniform3fv(u.uColA, this.cur.a);
      gl.uniform3fv(u.uColB, this.cur.b);
      gl.uniform1f(u.uTurb, this.cur.turb);
      gl.uniform1f(u.uBright, this.cur.bright * introBright);
      gl.uniform1f(u.uRays, this.cur.rays);
      gl.uniform1f(u.uAmp, this.amp);
      gl.uniform1f(u.uThink, this.stateMix.think);
      gl.uniform1f(u.uListen, this.stateMix.listen);
      gl.uniform1f(u.uSpeak, this.stateMix.speak);
      gl.uniform1f(u.uBurst, this.burst);
      gl.uniform1f(u.uSpark, this.cur.spark);
      gl.uniform1f(u.uBelt, this.cur.belt);
      gl.uniform1f(u.uIntro, this.intro);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.disableVertexAttribArray(this.orbPosLoc);
    }

    // --- Partikel ---
    {
      const { program, u } = this.part;
      gl.useProgram(program);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.seedBuf);
      gl.enableVertexAttribArray(this.partSeedLoc);
      gl.vertexAttribPointer(this.partSeedLoc, 4, gl.FLOAT, false, 0, 0);
      gl.uniform1f(u.uTime, this.time);
      gl.uniform1f(u.uRiseT, this.riseT);
      gl.uniform1f(u.uSwirlT, this.swirlT);
      gl.uniform1f(u.uAspect, aspect);
      gl.uniform1f(u.uRadius, this.layout.r * introScale);
      gl.uniform2f(u.uCenter, this.layout.cx, this.layout.cy);
      gl.uniform1f(u.uSpread, this.cur.spread);
      gl.uniform1f(u.uGravity, this.cur.gravity);
      gl.uniform1f(u.uJitter, this.cur.jitter);
      gl.uniform1f(u.uBright, this.cur.bright * introBright);
      gl.uniform1f(u.uAmp, this.amp);
      gl.uniform1f(u.uDpr, this.dpr);
      gl.uniform1f(u.uSpark, this.cur.spark);
      gl.uniform1f(u.uBelt, this.cur.belt);
      gl.uniform1f(u.uIntro, this.intro);
      gl.uniform3fv(u.uColA, this.cur.a);
      gl.uniform3fv(u.uColB, this.cur.b);
      gl.drawArrays(gl.POINTS, 0, this.particleCount);
      gl.disableVertexAttribArray(this.partSeedLoc);
      gl.disable(gl.BLEND);
    }
  }
}
