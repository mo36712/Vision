// GLSL ES 1.00 (läuft in WebGL 1 und 2).

export const VERT_QUAD = `
attribute vec2 aPos;
void main() {
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

export const FRAG_ORB = `
precision highp float;

uniform vec2  uRes;
uniform vec2  uCenter;
uniform float uRadius;
uniform float uTime;
uniform float uPhase;
uniform float uSwirlT;
uniform vec3  uColA;
uniform vec3  uColB;
uniform float uTurb;
uniform float uBright;
uniform float uRays;
uniform float uAmp;
uniform float uThink;
uniform float uListen;
uniform float uSpeak;
uniform float uBurst;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float sq(float x) {
  return x * x;
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash(i);
  float b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0));
  float d = hash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
  for (int i = 0; i < 5; i++) {
    v += a * noise(p);
    p = m * p;
    a *= 0.5;
  }
  return v;
}

void main() {
  vec2 uv = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y - uCenter;
  float r = length(uv);
  vec2 dir = uv / max(r, 0.0001);
  float ang = atan(uv.y, uv.x);

  float breath = sin(uPhase) * 0.5 + 0.5;
  float R = uRadius * (1.0 + 0.035 * breath * (0.6 + 0.4 * uTurb) + uAmp * 0.14 + uBurst * 0.10);
  float d = r / R;
  float inside = 1.0 - smoothstep(0.965, 1.0, d);
  float outside = 1.0 - inside;
  float dOut = max(d - 1.0, 0.0);

  // --- Kugel aus Plasma ---
  float z = sqrt(max(0.0, 1.0 - d * d));
  vec2 q = (uv / R) * 1.6;
  float st = uSwirlT;
  vec2 w = vec2(
    fbm(q + vec2(0.0, st * 0.10) + st * 0.15),
    fbm(q + vec2(5.2, 1.3) - st * 0.12)
  );
  float n = fbm(q + (w - 0.5) * (1.2 + uTurb * 1.6) + st * 0.2 + vec2(0.0, uAmp));
  vec3 body = mix(uColB, uColA, smoothstep(0.2, 0.9, n));
  body += uColA * pow(n, 3.0) * 0.8;
  float core = exp(-d * d * 3.5) * (0.6 + 0.4 * breath);
  body += uColA * core * 0.9;
  body += vec3(1.0) * core * core * 0.35 * uBright;
  float rim = pow(1.0 - z, 2.5);
  body += mix(uColA, vec3(1.0), 0.4) * rim * 0.9;
  body *= (0.55 + 0.9 * z);
  body *= uBright;

  vec3 col = body * inside;

  // --- Glow außen ---
  float glow = exp(-dOut * 2.8) * (0.7 + 0.3 * breath);
  float halo = exp(-dOut * 0.9) * 0.12;
  vec3 glowCol = mix(uColB, uColA, 0.6);
  col += glowCol * (glow * 0.55 + halo) * uBright * outside;

  // --- Strahlen ---
  float ray = fbm(dir * 2.2 + vec2(d * 1.1 - uSwirlT * 0.3, uSwirlT * 0.08));
  float rays = pow(ray, 2.5) * exp(-dOut * 1.4) * uRays * 0.8;
  col += uColA * rays * outside * (0.5 + uAmp);

  // --- Denken: kreisende Bögen ---
  float seg1 = pow(sin(ang * 3.0 - uTime * 2.5) * 0.5 + 0.5, 3.0);
  float seg2 = pow(sin(ang * 5.0 + uTime * 1.8) * 0.5 + 0.5, 3.0);
  float ring1 = exp(-sq((d - 1.5) * 14.0)) * seg1;
  float ring2 = exp(-sq((d - 1.78) * 18.0)) * seg2 * 0.7;
  col += mix(uColA, vec3(1.0), 0.35) * (ring1 + ring2) * uThink;

  // --- Zuhören: Wellen, die nach innen/außen laufen ---
  float lf = fract(uTime * 0.6);
  float ripple = exp(-sq((d - (1.12 + lf * 0.9)) * 10.0)) * (1.0 - lf);
  col += uColA * ripple * uListen * (0.3 + uAmp * 1.5);

  // --- Sprechen: Ring folgt der Lautstärke ---
  float speakRing = exp(-sq((d - 1.1 - 0.25 * uAmp) * 9.0));
  col += mix(uColA, vec3(1.0), 0.25) * speakRing * uSpeak * 0.55;

  // --- Emotionswechsel: Schockwelle ---
  float sw = exp(-sq((d - (1.05 + (1.0 - uBurst) * 1.6)) * 7.0)) * uBurst;
  col += mix(uColA, vec3(1.0), 0.5) * sw * 0.9;

  // Tonemapping + Dithering gegen Banding
  col = 1.0 - exp(-col * 1.3);
  col += (hash(gl_FragCoord.xy + uTime) - 0.5) / 255.0;
  gl_FragColor = vec4(col, 1.0);
}
`;

export const VERT_PART = `
attribute vec4 aSeed;

uniform float uTime;
uniform float uRiseT;
uniform float uSwirlT;
uniform float uAspect;
uniform float uRadius;
uniform vec2  uCenter;
uniform float uSpread;
uniform float uGravity;
uniform float uJitter;
uniform float uBright;
uniform float uAmp;
uniform float uDpr;
uniform vec3  uColA;
uniform vec3  uColB;

varying float vAlpha;
varying vec3  vCol;

float h(float x) {
  return fract(sin(x * 127.1) * 43758.5453);
}

void main() {
  float life = fract(aSeed.y + uRiseT * (0.4 + aSeed.w));
  float rad = uRadius * (1.0 + life * uSpread * (0.6 + aSeed.z * 1.4));
  float ang = aSeed.x * 6.2831853 + uSwirlT * (aSeed.w - 0.35) * 0.6 + life * 1.2 * (aSeed.z - 0.5);
  vec2 p = vec2(cos(ang), sin(ang)) * rad;
  p.y -= uGravity * life * life * 0.5;

  float jt = floor(uTime * 24.0);
  p += uJitter * 0.02 * vec2(h(aSeed.x * 91.0 + jt) - 0.5, h(aSeed.y * 57.0 + jt * 1.3) - 0.5) * (0.3 + life);
  p += uCenter;

  gl_Position = vec4(p.x / (uAspect * 0.5), p.y / 0.5, 0.0, 1.0);

  float fadeIn = smoothstep(0.0, 0.08, life);
  vAlpha = fadeIn * (1.0 - life) * (1.0 - life) * uBright * (0.5 + aSeed.z * 0.8) * (1.0 + uAmp);
  vCol = mix(uColB, uColA, aSeed.z);
  gl_PointSize = (1.5 + aSeed.w * 3.5 + uAmp * 2.0) * uDpr * (1.0 - life * 0.4);
}
`;

export const FRAG_PART = `
precision mediump float;
varying float vAlpha;
varying vec3  vCol;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c) * 2.0;
  float a = smoothstep(1.0, 0.0, d);
  a *= a;
  gl_FragColor = vec4(vCol * a * vAlpha, a * vAlpha);
}
`;
