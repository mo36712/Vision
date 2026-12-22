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

// Haarfeine Umlaufbahn. sp liegt in Kugelradien.
// line = Linie, behind = 1 auf der Rückseite, head = Position des Kometen auf der Bahn (Winkel),
// ang = Winkel des Punktes auf der Bahn, e = Abstand zur Bahn
void orbit(vec2 sp, float tilt, float ratio, float Ro, out float rr, out float ang, out float behind) {
  float c = cos(tilt);
  float s = sin(tilt);
  vec2 o = vec2(c * sp.x + s * sp.y, -s * sp.x + c * sp.y);
  vec2 e = vec2(o.x, o.y / ratio);
  rr = length(e) - Ro;
  ang = atan(e.y, e.x);
  behind = step(0.0, o.y);
}

void main() {
  vec2 uv = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y - uCenter;
  float r = length(uv);

  float breath = sin(uPhase) * 0.5 + 0.5;
  float R = uRadius * (1.0 + 0.026 * breath * (0.6 + 0.4 * uTurb) + uAmp * 0.1 + uBurst * 0.07);
  float d = r / R;
  float inside = 1.0 - smoothstep(0.985, 1.0, d);
  float dOut = max(d - 1.0, 0.0);
  vec2 sp = uv / R;
  vec2 dir = uv / max(r, 0.0001);
  float t = uSwirlT;

  vec3 white = vec3(1.0);
  vec3 hot = mix(uColA, white, 0.6);
  vec3 col = vec3(0.0);

  // ---------- Perlenkugel ----------
  if (d < 1.05) {
    float z = sqrt(max(0.0, 1.0 - d * d));
    vec3 N = vec3(sp, z);

    // seidiges Innenleben: langsam fließende Bänder
    vec2 q = sp * 1.1 + vec2(t * 0.05, -t * 0.035);
    vec2 w = vec2(fbm3(q + t * 0.03), fbm3(q + vec2(5.2, 1.3) - t * 0.02));
    float s = fbm(q * 1.2 + (w - 0.5) * (1.2 + uTurb * 0.9) + vec2(0.0, uAmp * 0.25));
    float band = smoothstep(0.15, 0.95, 0.5 + 0.5 * sin(s * 9.0 + sp.y * 2.2 + t * 0.15));

    vec3 deep = uColB * 0.34;
    vec3 body = mix(deep, mix(uColA, white, 0.24) * 1.02, smoothstep(0.05, 0.95, s * 1.1 + 0.05));
    body = mix(body, white * 0.97, band * 0.22);

    // Licht von innen, wandert ganz leicht
    vec2 ip = sp - vec2(0.02 + 0.05 * sin(uTime * 0.31), -0.16 + 0.04 * cos(uTime * 0.27));
    float inner = exp(-dot(ip, ip) * 3.2) * (0.78 + 0.22 * breath);
    body += mix(uColA, white, 0.68) * inner * 0.9;
    body += hot * exp(-dot(ip, ip) * 26.0) * 0.4 * (0.5 + 0.5 * breath);

    // Volumen
    float lam = dot(N, normalize(vec3(-0.5, 0.6, 0.65))) * 0.5 + 0.5;
    body *= 0.45 + 0.8 * lam;
    body = mix(body, body * body * 1.4, 0.25);

    // Perlmutt-Film am Rand
    float fr = pow(1.0 - z, 2.4);
    float a = sp.x * 0.9 + sp.y * 0.5;
    vec3 film = 0.5 + 0.5 * cos(6.2831853 * (vec3(0.0, 0.33, 0.67) + fr * 1.3 + a * 0.35 + uTime * 0.02));
    body = mix(body, mix(mix(uColA, white, 0.3), film, 0.55) * 1.25, fr * 0.7);
    float edge = smoothstep(0.90, 0.985, d) * (1.0 - smoothstep(0.985, 1.0, d));
    body += mix(white, uColA, 0.3) * edge * 0.8;

    // Glanzbogen und Glanzpunkt wie auf Glas
    float arc = exp(-sq((length(sp - vec2(-0.1, 0.1)) - 0.80) * 16.0)) *
                smoothstep(0.1, 0.9, dot(normalize(sp + 1e-4), normalize(vec2(-0.6, 0.8))));
    body += white * arc * 0.5;
    vec2 g = sp - vec2(-0.38, 0.44);
    body += white * exp(-dot(g * vec2(1.0, 1.8), g * vec2(1.0, 1.8)) * 30.0) * 0.5;

    // feine Funken im Inneren
    vec2 sc = sp * 13.0 + vec2(t * 0.2, -t * 0.15);
    vec2 cid = floor(sc);
    float ch = hash(cid);
    vec2 cf = fract(sc) - 0.5;
    float tw = pow(max(0.0, sin(uTime * (0.8 + ch * 2.6) + ch * 40.0)), 14.0);
    float star = step(0.9, ch) * tw * exp(-dot(cf, cf) * 26.0);
    body += mix(uColA, white, 0.7) * star * (0.4 + uSpark) * 0.8 * z;

    // Sprechen: Wellen im Inneren
    body += hot * sin(d * 16.0 - uTime * 6.0) * 0.5 * uAmp * uSpeak * 0.12 * z;

    body *= uBright;
    col = body * inside;
  }

  // ---------- Aura (Glow) ----------
  float outside = 1.0 - inside;
  float g1o = exp(-dOut * 6.5);
  float g2o = exp(-dOut * 2.1) * 0.3;
  float g3o = exp(-dOut * 0.8) * 0.085;
  vec3 glowCol = mix(uColB, uColA, 0.55 + 0.3 * g1o);
  col += glowCol * (g1o * 0.6 + g2o + g3o) * (0.78 + 0.22 * breath) * uBright * outside;

  // feine Glashüllen
  float shell = exp(-sq((d - 1.045) * 60.0)) * 0.34 + exp(-sq((d - 1.14) * 34.0)) * 0.07;
  col += mix(uColA, white, 0.5) * shell * uBright * outside;

  // weiche Strahlen (leise)
  float ray = fbm3(dir * 2.3 + vec2(d * 1.1 - t * 0.3, t * 0.08));
  float rays = pow(ray, 2.6) * exp(-dOut * 1.6) * uRays * 0.5;
  col += uColA * rays * outside * (0.4 + uAmp);

  // ---------- Zwei Haarlinien-Bahnen ----------
  float tl1 = -0.42 + 0.05 * sin(uTime * 0.17);
  float tl2 = 0.38 + 0.05 * sin(uTime * 0.13 + 1.0);
  float rr1;
  float an1;
  float bh1;
  float rr2;
  float an2;
  float bh2;
  orbit(sp, tl1, 0.30, 1.52, rr1, an1, bh1);
  orbit(sp, tl2, 0.26, 1.84, rr2, an2, bh2);
  float m1 = 1.0 - bh1 * inside;
  float m2 = 1.0 - bh2 * inside;
  float l1 = exp(-sq(rr1 * 70.0));
  float l2 = exp(-sq(rr2 * 70.0));
  vec3 lc = mix(uColA, white, 0.45);
  float lineAmt = (0.22 + 0.2 * uBelt) * uIntro * uBright;
  col += lc * (l1 * m1 * (0.5 + 0.5 * (1.0 - bh1)) + l2 * m2 * (0.35 + 0.5 * (1.0 - bh2)) * 0.6) * lineAmt;

  // ---------- Denken: Kometen laufen auf den Bahnen ----------
  if (uThink > 0.003) {
    float da1 = mod(uTime * 1.9 - an1, 6.2831853);
    float da2 = mod(-uTime * 1.4 + 2.0 - an2, 6.2831853);
    float da3 = mod(uTime * 1.1 + 4.0 - an1, 6.2831853);
    float tr1 = exp(-da1 * 1.5);
    float tr2 = exp(-da2 * 1.8);
    float tr3 = exp(-da3 * 2.1);
    float hd1 = exp(-sq(da1 * 3.6));
    float hd2 = exp(-sq(da2 * 3.6));
    float hd3 = exp(-sq(da3 * 3.6));
    float lw1 = exp(-sq(rr1 * 44.0));
    float lw2 = exp(-sq(rr2 * 44.0));
    vec3 cc = mix(uColA, white, 0.5);
    col += cc * (lw1 * (tr1 * 0.6 + hd1 * 1.7) * m1 * (0.6 + 0.4 * (1.0 - bh1))
               + lw2 * (tr2 * 0.55 + hd2 * 1.5) * m2 * (0.6 + 0.4 * (1.0 - bh2))
               + lw1 * (tr3 * 0.4 + hd3 * 1.2) * m1 * 0.8) * uThink * uBright;
    col += cc * exp(-d * d * 0.9) * uThink * 0.04;
  }

  // ---------- Zuhören: Wellen laufen nach innen ----------
  if (uListen > 0.003) {
    float f1 = fract(uTime * 0.5);
    float f2 = fract(uTime * 0.5 + 0.5);
    float w1 = exp(-sq((d - (2.1 - f1 * 1.0)) * 14.0)) * sin(f1 * 3.14159);
    float w2 = exp(-sq((d - (2.1 - f2 * 1.0)) * 14.0)) * sin(f2 * 3.14159);
    col += mix(uColA, white, 0.2) * (w1 + w2) * uListen * (0.26 + uAmp * 1.4) * outside;
  }

  // ---------- Sprechen: Wellen laufen nach außen ----------
  if (uSpeak > 0.003) {
    float s1 = fract(uTime * 0.7);
    float s2 = fract(uTime * 0.7 + 0.5);
    float v1 = exp(-sq((d - (1.08 + s1 * 0.95)) * 15.0)) * sq(1.0 - s1);
    float v2 = exp(-sq((d - (1.08 + s2 * 0.95)) * 15.0)) * sq(1.0 - s2);
    col += mix(uColA, white, 0.3) * (v1 + v2) * uSpeak * (0.25 + uAmp * 1.3) * outside;
    col += uColA * exp(-dOut * 3.0) * uAmp * uSpeak * 0.25 * outside;
  }

  // ---------- Emotionswechsel: Schockwelle und Aufglühen ----------
  float sw = exp(-sq((d - (1.05 + (1.0 - uBurst) * 1.5)) * 7.0)) * uBurst;
  col += mix(uColA, white, 0.5) * sw * 0.8;
  col += uColA * exp(-d * d * 1.6) * uBurst * 0.22;

  // ---------- Tonwerte: Farbe behalten, Lichter weich abrollen ----------
  float lum = dot(col, vec3(0.299, 0.587, 0.114));
  col = col / (1.0 + lum * 0.75);
  col *= 1.28;
  vec3 gray = vec3(dot(col, vec3(0.299, 0.587, 0.114)));
  col = mix(gray, col, 1.12);
  col = pow(max(col, vec3(0.0)), vec3(0.95));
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
    float rr = uRadius * (1.40 + lane * 0.42 + 0.025 * sin(uTime * 0.7 + aSeed.x * 40.0));
    float ang = aSeed.x * 6.2831853 + uSwirlT * (0.75 - lane * 0.35) * 0.9;
    vec2 e = vec2(cos(ang), sin(ang)) * rr;
    float tilt = -0.42 + 0.05 * sin(uTime * 0.17);
    float c = cos(tilt);
    float s = sin(tilt);
    vec2 o = vec2(e.x, e.y * 0.30 + (aSeed.w - 0.5) * uRadius * 0.07);
    p = vec2(c * o.x - s * o.y, s * o.x + c * o.y);
    float behind = step(0.0, sin(ang));
    float hidden = behind * (1.0 - smoothstep(uRadius * 0.96, uRadius * 1.02, length(p)));
    float tw = 0.55 + 0.45 * sin(uTime * (1.2 + aSeed.w * 2.4) + aSeed.x * 60.0);
    float frontOnBall = (1.0 - behind) * smoothstep(uRadius * 1.04, uRadius * 0.9, length(p));
    alpha = uBelt * 1.35 * (0.35 + aSeed.w * 0.9) * (0.6 + 0.4 * (1.0 - behind)) * (1.0 - hidden) * (1.0 - 0.6 * frontOnBall) * mix(1.0, tw, 0.5 + 0.3 * uSpark);
    alpha *= smoothstep(0.55, 1.0, uIntro) * (1.0 + uAmp * 0.8);
    size = (0.9 + aSeed.w * 1.7) * (0.8 + 0.4 * (1.0 - behind));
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
    size = (0.9 + aSeed.w * 1.9 + uAmp * 1.4) * (1.0 - life * 0.4);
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
