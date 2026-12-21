// GLSL ES 1.00 (läuft in WebGL 1 und 2).
// Kern von Vision: Glaskugel mit lebendigem Innenleben, weicher Aura, Bahnring aus Lichtstaub und
// Zustandsanimationen (Denken: Kometen, Zuhören: einlaufende Wellen, Sprechen: auslaufende Wellen).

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
uniform float uSpark;
uniform float uBelt;
uniform float uIntro;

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
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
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

float fbm3(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
  for (int i = 0; i < 3; i++) {
    v += a * noise(p);
    p = m * p;
    a *= 0.5;
  }
  return v;
}

// Umlaufbahn mit Komet. sp liegt in Kugelradien. Rückgabe: Helligkeit, behind = 1 auf der Rückseite.
float orbitLine(vec2 sp, float tilt, float ratio, float Ro, float head, float tail, out float behind, out float head01) {
  float c = cos(tilt);
  float s = sin(tilt);
  vec2 o = vec2(c * sp.x + s * sp.y, -s * sp.x + c * sp.y);
  vec2 e = vec2(o.x, o.y / ratio);
  float rr = length(e);
  float a = atan(e.y, e.x);
  float line = exp(-sq((rr - Ro) * 26.0));
  float da = mod(head - a, 6.2831853);
  float trail = exp(-da * tail);
  head01 = exp(-sq(da * 3.2)) * line;
  behind = step(0.0, o.y);
  return line * trail;
}

void main() {
  vec2 uv = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y - uCenter;
  float r = length(uv);
  vec2 dir = uv / max(r, 0.0001);

  float breath = sin(uPhase) * 0.5 + 0.5;
  float R = uRadius * (1.0 + 0.03 * breath * (0.6 + 0.4 * uTurb) + uAmp * 0.12 + uBurst * 0.08);
  float d = r / R;
  float inside = 1.0 - smoothstep(0.975, 1.0, d);
  float dOut = max(d - 1.0, 0.0);
  vec2 sp = uv / R;
  float t = uSwirlT;

  vec3 white = vec3(1.0);
  vec3 hot = mix(uColA, white, 0.6);
  vec3 col = vec3(0.0);

  // ---------- Kugel ----------
  if (d < 1.05) {
    float z = sqrt(max(0.0, 1.0 - d * d));
    vec3 N = vec3(sp, z);

    // zwei Schichten Rauch mit Tiefenversatz
    vec2 q0 = sp * 1.45 + vec2(t * 0.09, -t * 0.06);
    vec2 wv = vec2(fbm(q0 + vec2(0.0, t * 0.05)), fbm(q0 + vec2(5.2, 1.3) - t * 0.04));
    vec2 warp = (wv - 0.5) * (1.0 + uTurb * 1.2);
    float n1 = fbm(q0 + warp + vec2(0.0, uAmp * 0.3));
    float n2 = fbm3(sp * 0.85 - N.xy * 0.4 + warp * 0.55 + vec2(11.0 - t * 0.05, 3.0 + t * 0.03));
    float dens = smoothstep(0.22, 0.88, n1 * 0.62 + n2 * 0.55);

    vec3 deep = uColB * 0.66;
    vec3 body = mix(deep, mix(uColB, uColA, 0.72), smoothstep(0.0, 0.62, dens));
    body = mix(body, hot, smoothstep(0.55, 1.0, dens) * 0.7);

    // sanfte Seidenbänder im Rauch
    float silk = smoothstep(0.78, 1.0, sin(n1 * 15.0 + warp.x * 4.0 + t * 0.35) * 0.5 + 0.5);
    body += mix(uColA, white, 0.45) * silk * 0.07 * (0.4 + dens);

    // Licht von links oben gibt Volumen
    vec3 Ld = normalize(vec3(-0.45, 0.55, 0.72));
    float lam = dot(N, Ld) * 0.5 + 0.5;
    body *= 0.66 + 0.55 * lam;

    // lebendiges Herz, wandert langsam
    vec2 hp = vec2(sin(uTime * 0.37), cos(uTime * 0.29)) * 0.16;
    float hd = length(sp - hp);
    float heart = exp(-hd * hd * 5.5) * (0.65 + 0.35 * breath);
    body += hot * heart * 0.62;
    body += mix(uColA, white, 0.8) * exp(-hd * hd * 40.0) * 0.45 * (0.5 + 0.5 * breath);
    body += mix(uColA, white, 0.25) * exp(-d * d * 1.5) * 0.2;

    // Glasrand: weiches Fresnel, feine Kante, leichter Irisfarbton
    float fr = pow(1.0 - z, 3.0);
    float ang = atan(sp.y, sp.x);
    vec3 irid = 0.5 + 0.5 * cos(6.2831853 * (vec3(0.0, 0.33, 0.67) + ang * 0.159 + uTime * 0.03));
    vec3 rimCol = mix(mix(uColA, white, 0.4), irid, 0.2);
    body += rimCol * fr * 0.95;
    float edge = smoothstep(0.84, 0.975, d) * (1.0 - smoothstep(0.975, 1.0, d));
    body += rimCol * edge * 0.45;

    // Glanzlichter wie auf Glas
    vec2 g1 = sp - vec2(-0.40, 0.46);
    float glint = exp(-dot(g1 * vec2(1.0, 1.7), g1 * vec2(1.0, 1.7)) * 22.0) * 0.55;
    vec2 g2 = sp - vec2(0.34, -0.50);
    glint += exp(-dot(g2 * vec2(1.6, 1.0), g2 * vec2(1.6, 1.0)) * 40.0) * 0.18;
    body += white * glint * z;

    // kleine Funken im Inneren
    vec2 sc = sp * 15.0 + vec2(t * 0.25, -t * 0.18);
    vec2 cid = floor(sc);
    float ch = hash(cid);
    vec2 cf = fract(sc) - 0.5;
    float tw = pow(max(0.0, sin(uTime * (0.8 + ch * 2.6) + ch * 40.0)), 14.0);
    float star = step(0.9, ch) * tw * exp(-dot(cf, cf) * 26.0);
    body += mix(uColA, white, 0.7) * star * (0.5 + uSpark) * 0.9 * z;

    // Sprechen: Wellen im Inneren
    body += hot * sin(d * 16.0 - uTime * 6.0) * 0.5 * uAmp * uSpeak * 0.12 * z;

    body *= uBright;
    col = body * inside;
  }

  // ---------- Aura ----------
  float outside = 1.0 - inside;
  float g1o = exp(-dOut * 5.5);
  float g2o = exp(-dOut * 1.7) * 0.34;
  float g3o = exp(-dOut * 0.62) * 0.10;
  vec3 glowCol = mix(uColB, uColA, 0.55 + 0.3 * g1o);
  col += glowCol * (g1o * 0.62 + g2o + g3o) * (0.78 + 0.22 * breath) * uBright * outside;

  // feine Glashülle um die Kugel
  float shell = exp(-sq((d - 1.05) * 34.0)) * 0.28 + exp(-sq((d - 1.16) * 22.0)) * 0.07;
  col += mix(uColA, white, 0.5) * shell * uBright * outside;

  // weiche Strahlen
  float ray = fbm3(dir * 2.3 + vec2(d * 1.1 - t * 0.3, t * 0.08));
  float rays = pow(ray, 2.6) * exp(-dOut * 1.35) * uRays * 0.75;
  col += uColA * rays * outside * (0.45 + uAmp);

  // ---------- Bahnring und Kometen ----------
  float behindA;
  float headA;
  float tl = -0.42 + 0.06 * sin(uTime * 0.17);
  float ring0 = orbitLine(sp, tl, 0.30, 1.62, uTime * 0.0, 0.0, behindA, headA);
  float faint = exp(-sq((length(vec2(cos(tl) * sp.x + sin(tl) * sp.y, (-sin(tl) * sp.x + cos(tl) * sp.y) / 0.30)) - 1.62) * 26.0));
  float backMask = 1.0 - behindA * inside;
  col += mix(uColA, white, 0.4) * faint * 0.13 * uBelt * uIntro * backMask * uBright;

  if (uThink > 0.003) {
    float b1;
    float b2;
    float b3;
    float h1;
    float h2;
    float h3;
    float c1 = orbitLine(sp, tl, 0.30, 1.62, uTime * 1.9, 1.5, b1, h1);
    float c2 = orbitLine(sp, tl + 0.55, 0.34, 1.86, -uTime * 1.4 + 2.0, 1.8, b2, h2);
    float c3 = orbitLine(sp, tl - 0.62, 0.28, 2.1, uTime * 1.1 + 4.0, 2.1, b3, h3);
    vec3 cc = mix(uColA, white, 0.45);
    float m1 = 1.0 - b1 * inside;
    float m2 = 1.0 - b2 * inside;
    float m3 = 1.0 - b3 * inside;
    col += cc * ((c1 * 0.55 + h1 * 1.5) * m1 * (0.6 + 0.4 * (1.0 - b1))
               + (c2 * 0.5 + h2 * 1.3) * m2 * (0.6 + 0.4 * (1.0 - b2))
               + (c3 * 0.45 + h3 * 1.1) * m3 * (0.6 + 0.4 * (1.0 - b3))) * uThink * uBright;
  }

  // ---------- Zuhören: Wellen laufen nach innen ----------
  if (uListen > 0.003) {
    float f1 = fract(uTime * 0.5);
    float f2 = fract(uTime * 0.5 + 0.5);
    float w1 = exp(-sq((d - (2.35 - f1 * 1.3)) * 14.0)) * sin(f1 * 3.14159);
    float w2 = exp(-sq((d - (2.35 - f2 * 1.3)) * 14.0)) * sin(f2 * 3.14159);
    col += mix(uColA, white, 0.2) * (w1 + w2) * uListen * (0.28 + uAmp * 1.4) * outside;
  }

  // ---------- Sprechen: Wellen laufen nach außen ----------
  if (uSpeak > 0.003) {
    float s1 = fract(uTime * 0.7);
    float s2 = fract(uTime * 0.7 + 0.5);
    float v1 = exp(-sq((d - (1.08 + s1 * 1.25)) * 15.0)) * sq(1.0 - s1);
    float v2 = exp(-sq((d - (1.08 + s2 * 1.25)) * 15.0)) * sq(1.0 - s2);
    col += mix(uColA, white, 0.3) * (v1 + v2) * uSpeak * (0.25 + uAmp * 1.3) * outside;
    col += uColA * exp(-dOut * 3.0) * uAmp * uSpeak * 0.25 * outside;
  }

  // ---------- Emotionswechsel: Schockwelle und Aufglühen ----------
  float sw = exp(-sq((d - (1.05 + (1.0 - uBurst) * 1.8)) * 6.5)) * uBurst;
  col += mix(uColA, white, 0.5) * sw * 0.85;
  col += uColA * exp(-d * d * 1.6) * uBurst * 0.25;

  // ---------- Tonwerte: Farbe behalten, Lichter weich abrollen ----------
  float lum = dot(col, vec3(0.299, 0.587, 0.114));
  col = col / (1.0 + lum * 0.85);
  col *= 1.3;
  vec3 gray = vec3(dot(col, vec3(0.299, 0.587, 0.114)));
  col = mix(gray, col, 1.18);
  col = pow(max(col, vec3(0.0)), vec3(0.94));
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
uniform float uSpark;
uniform float uBelt;
uniform float uIntro;
uniform vec3  uColA;
uniform vec3  uColB;

varying float vAlpha;
varying vec3  vCol;

float h(float x) {
  return fract(sin(x * 127.1) * 43758.5453);
}

void main() {
  vec2 p;
  float alpha;
  float size;
  vec3 col;

  if (aSeed.y < 0.22) {
    // ---------- Bahnring aus Lichtstaub ----------
    float lane = aSeed.z;
    float rr = uRadius * (1.42 + lane * 0.5 + 0.03 * sin(uTime * 0.7 + aSeed.x * 40.0));
    float ang = aSeed.x * 6.2831853 + uSwirlT * (0.75 - lane * 0.35) * 0.9;
    vec2 e = vec2(cos(ang), sin(ang)) * rr;
    float tilt = -0.42 + 0.06 * sin(uTime * 0.17);
    float c = cos(tilt);
    float s = sin(tilt);
    vec2 o = vec2(e.x, e.y * 0.30 + (aSeed.w - 0.5) * uRadius * 0.07);
    p = vec2(c * o.x - s * o.y, s * o.x + c * o.y);
    float behind = step(0.0, sin(ang));
    float hidden = behind * (1.0 - smoothstep(uRadius * 0.96, uRadius * 1.02, length(p)));
    float tw = 0.55 + 0.45 * sin(uTime * (1.2 + aSeed.w * 2.4) + aSeed.x * 60.0);
    alpha = uBelt * 1.35 * (0.35 + aSeed.w * 0.9) * (0.6 + 0.4 * (1.0 - behind)) * (1.0 - hidden) * mix(1.0, tw, 0.5 + 0.3 * uSpark);
    alpha *= smoothstep(0.55, 1.0, uIntro) * (1.0 + uAmp * 0.8);
    size = (1.3 + aSeed.w * 2.4) * (0.8 + 0.4 * (1.0 - behind));
    col = mix(uColA, vec3(1.0), 0.35 * aSeed.w);
  } else {
    // ---------- Staubhülle ----------
    float life = fract(aSeed.y + uRiseT * (0.4 + aSeed.w));
    float rad = uRadius * (1.04 + life * uSpread * (0.6 + aSeed.z * 1.4));
    float ang = aSeed.x * 6.2831853 + uSwirlT * (aSeed.w - 0.35) * 0.6 + life * 1.2 * (aSeed.z - 0.5);
    p = vec2(cos(ang), sin(ang)) * rad;
    p.y -= uGravity * life * life * 0.5;
    float jt = floor(uTime * 24.0);
    p += uJitter * 0.02 * vec2(h(aSeed.x * 91.0 + jt) - 0.5, h(aSeed.y * 57.0 + jt * 1.3) - 0.5) * (0.3 + life);
    float fadeIn = smoothstep(0.0, 0.1, life);
    float tw = 0.6 + 0.4 * sin(uTime * (1.0 + aSeed.z * 3.0) + aSeed.x * 80.0);
    alpha = fadeIn * (1.0 - life) * (1.0 - life) * (0.5 + aSeed.z * 0.8) * (1.0 + uAmp) * mix(1.0, tw, 0.4 + 0.3 * uSpark);
    size = (1.4 + aSeed.w * 3.2 + uAmp * 2.0) * (1.0 - life * 0.4);
    col = mix(uColB, uColA, aSeed.z);
    col = mix(col, vec3(1.0), (1.0 - life) * (1.0 - life) * 0.35);
  }

  p += uCenter;
  gl_Position = vec4(p.x / (uAspect * 0.5), p.y / 0.5, 0.0, 1.0);
  vAlpha = alpha * uBright;
  vCol = col;
  gl_PointSize = size * uDpr;
}
`;

export const FRAG_PART = `
precision mediump float;
varying float vAlpha;
varying vec3  vCol;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c) * 2.0;
  float a = exp(-d * d * 5.0) + 0.22 * exp(-d * 1.8);
  a *= 1.0 - smoothstep(0.82, 1.0, d);
  gl_FragColor = vec4(vCol * a * vAlpha, a * vAlpha);
}
`;
