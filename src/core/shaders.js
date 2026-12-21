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

float sq(float x) {
  return x * x;
}

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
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

// Koordinaten für einen geneigten Ring (Ellipse): x = Abstand, y = Winkel
vec2 ringCoord(vec2 p, float tilt, float ratio) {
  float c = cos(tilt);
  float s = sin(tilt);
  vec2 q = vec2(c * p.x + s * p.y, -s * p.x + c * p.y);
  q.y /= ratio;
  return vec2(length(q), atan(q.y, q.x));
}

void main() {
  vec2 uv = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y - uCenter;
  float r = length(uv);
  vec2 dir = uv / max(r, 0.0001);

  float breath = sin(uPhase) * 0.5 + 0.5;
  float R = uRadius * (1.0 + 0.03 * breath + uAmp * 0.12 + uBurst * 0.09);
  float d = r / R;
  float inside = 1.0 - smoothstep(0.975, 1.0, d);
  float outside = 1.0 - inside;
  float dOut = max(d - 1.0, 0.0);
  float z = sqrt(max(0.0, 1.0 - d * d));
  float st = uSwirlT;

  // --- Kugel: verdrehtes Plasma mit leuchtenden Adern ---
  vec2 p = uv / R;
  float rot = st * 0.25 + (1.0 - z) * 0.6;
  float cs = cos(rot);
  float sn = sin(rot);
  p = vec2(cs * p.x + sn * p.y, -sn * p.x + cs * p.y);

  vec2 q = p * 1.5 / (0.4 + 0.6 * z);
  vec2 w = vec2(fbm(q + vec2(0.0, st * 0.12)), fbm(q + vec2(5.2, 1.3) - st * 0.10));
  float n = fbm(q + (w - 0.5) * (1.0 + uTurb * 1.4) + st * 0.18);
  float vA = 1.0 - abs(fbm(q * 1.3 + (w - 0.5) * 1.5 + vec2(st * 0.20, 0.0)) * 2.0 - 1.0);
  float vB = 1.0 - abs(fbm(q * 2.1 - (w - 0.5) * 1.2 - vec2(0.0, st * 0.26)) * 2.0 - 1.0);
  vA = pow(clamp(vA, 0.0, 1.0), 5.0);
  vB = pow(clamp(vB, 0.0, 1.0), 6.0);

  vec3 hotCol = mix(uColA, vec3(1.0), 0.55);
  float vol = exp(-d * d * 2.4);

  vec3 body = uColB * (0.10 + 0.55 * smoothstep(0.25, 0.85, n));
  body += uColA * (0.25 * n + 0.55 * vol);
  body += hotCol * (vA * 0.85 + vB * 0.55) * (0.35 + 0.65 * vol + 0.3 * uAmp);

  float core = exp(-d * d * 10.0) * (0.7 + 0.3 * breath);
  body += hotCol * core * 1.2;

  // Glasrand: dunkler, satter Rand plus scharfe Lichtkante
  float edge = pow(1.0 - z, 2.0);
  body = mix(body, uColB * 0.35, edge * 0.45);
  float rimSoft = pow(1.0 - z, 3.0);
  float rimLine = smoothstep(0.90, 0.985, d) * (1.0 - smoothstep(0.985, 1.0, d));
  body += mix(uColA, vec3(1.0), 0.5) * (rimSoft * 0.6 + rimLine * 1.1);

  // Glanzlicht oben links
  vec2 gp = (uv / R) - vec2(-0.38, 0.42);
  float glint = exp(-(gp.x * gp.x + sq(gp.y * 1.9)) * 9.0) * 0.5;
  body += vec3(1.0) * glint * z;

  body *= uBright;
  vec3 col = body * inside;

  // --- Glow außen ---
  float glow = exp(-dOut * 3.4) * (0.65 + 0.35 * breath);
  float halo = exp(-dOut * 1.0) * 0.10;
  col += mix(uColB, uColA, 0.5) * (glow * 0.5 + halo) * uBright * outside;

  // --- Strahlen ---
  float ray = fbm(dir * 2.2 + vec2(d * 1.1 - st * 0.3, st * 0.08));
  float rays = pow(ray, 2.5) * exp(-dOut * 1.4) * uRays * 0.55;
  col += uColA * rays * outside * (0.5 + uAmp) * uBright;

  // --- Kreisende Ringe mit wandernden Lichtpunkten (beim Denken schneller) ---
  vec2 pp = uv / R;
  vec2 rc1 = ringCoord(pp, uTime * 0.11 + 0.6, 0.34);
  vec2 rc2 = ringCoord(pp, -uTime * 0.08 - 0.5, 0.42);
  float dotExp = mix(26.0, 5.0, uThink);
  float r1 = exp(-sq((rc1.x - 1.55) * 60.0)) *
    (0.25 + 1.5 * pow(max(0.0, cos(rc1.y - uTime * (0.9 + uThink * 1.6))), dotExp));
  float r2 = exp(-sq((rc2.x - 1.85) * 70.0)) *
    (0.2 + 1.3 * pow(max(0.0, cos(rc2.y + uTime * (0.7 + uThink * 1.4))), dotExp));
  float front1 = smoothstep(-0.15, 0.15, -sin(rc1.y));
  float front2 = smoothstep(-0.15, 0.15, -sin(rc2.y));
  float vis1 = mix(1.0, mix(0.10, 1.0, front1), inside);
  float vis2 = mix(1.0, mix(0.10, 1.0, front2), inside);
  float ringPow = 0.40 + 0.55 * uThink + 0.45 * uAmp;
  col += mix(uColA, vec3(1.0), 0.45) * (r1 * vis1 + r2 * vis2) * ringPow * uBright;

  // --- Zuhören: Wellen ---
  float lf = fract(uTime * 0.6);
  float ripple = exp(-sq((d - (1.12 + lf * 0.9)) * 10.0)) * (1.0 - lf);
  col += uColA * ripple * uListen * (0.3 + uAmp * 1.5);

  // --- Sprechen: Ring folgt der Lautstärke ---
  float speakRing = exp(-sq((d - 1.1 - 0.25 * uAmp) * 9.0));
  col += mix(uColA, vec3(1.0), 0.25) * speakRing * uSpeak * 0.55;

  // --- Emotionswechsel: Schockwelle ---
  float sw = exp(-sq((d - (1.05 + (1.0 - uBurst) * 1.6)) * 7.0)) * uBurst;
  col += mix(uColA, vec3(1.0), 0.5) * sw * 0.9;

  // Tonemapping, das die Farbe behält (statt alles weiß zu waschen)
  float mx = max(max(col.r, col.g), col.b);
  col = col / (1.0 + mx * 0.6) * 1.35;
  float lum = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(vec3(lum), col, 1.18);
  col = clamp(col, 0.0, 1.0);

  // Dithering gegen Banding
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
  vCol = mix(vCol, vec3(1.0), (1.0 - life) * 0.45);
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
