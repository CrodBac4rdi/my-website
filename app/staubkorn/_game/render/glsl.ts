import { FLOW_SLOTS, GLOW_SLOTS, LAMP_SLOTS, LEVEL_SLOTS, POWER_SLOTS, RING_SLOTS, SINK_SLOTS, VEIL_SLOTS } from './shared';

/** Rauschen, Farbumrechnung – in allen Shadern nutzbar. */
export const GLSL_UTIL = /* glsl */ `
#ifndef SK_UTIL
#define SK_UTIL
float skIgn(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
vec2 skVogel(int i, int n, float phi){
  float r = sqrt((float(i) + 0.5) / float(n));
  float t = float(i) * 2.399963229728653 + phi;
  return vec2(cos(t), sin(t)) * r;
}
float skHash(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec3 skLin(vec3 c){ return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
#endif
`;

/** Karte ↔ Welt: Obere Ebenen liegen in der Karte hinter dem Boden und schweben in der Welt darüber. */
export const GLSL_SPACE = /* glsl */ `
#ifndef SK_SPACE
#define SK_SPACE
uniform vec4 uLevel[${LEVEL_SLOTS}];
vec3 toWorld(vec3 m){
  for (int i = 0; i < ${LEVEL_SLOTS}; i++) if (m.z > uLevel[i].x) { m.yz += uLevel[i].yz; break; }
  return m;
}
vec3 toMap(vec3 w){
  for (int i = 0; i < ${LEVEL_SLOTS}; i++) if (w.y > uLevel[i].w) { w.yz -= uLevel[i].yz; break; }
  return w;
}
#endif
`;

/** Raumlicht: wie viel Umgebungslicht ankommt und was die Leuchten im Gehäuse beitragen. */
export const GLSL_ROOM = /* glsl */ `
#ifndef SK_ROOM
#define SK_ROOM
uniform sampler3D uRoomA;
uniform sampler3D uRoomB;
uniform vec3 uRoomMin;
uniform vec3 uRoomInv;
uniform vec3 uLamp[${LAMP_SLOTS}];
uniform float uRoomOn;
// rgb = Licht der Leuchten, a = Anteil des Umgebungslichts. Gespeichert als Wurzel, damit das Dunkel fein abgestuft ist
vec4 roomAt(vec3 w){
  vec3 p = (w - uRoomMin) * uRoomInv;
  vec4 a = textureLod(uRoomA, p, 0.0), b = textureLod(uRoomB, p, 0.0);
  a *= a; b *= b;
  return vec4((a.g * uLamp[0] + a.b * uLamp[1] + a.a * uLamp[2] + b.r * uLamp[3] + b.g * uLamp[4] + b.b * uLamp[5] + b.a * uLamp[6]) * uRoomOn, mix(1.0, a.r, uRoomOn));
}
#endif
`;

/** Alles mit `alphaToCoverage`: Deckung a, auch wenn die Kantenglättung fehlt. */
export const GLSL_THIN = /* glsl */ `
uniform float uGrain;
void thin(float a){ if (a < max(0.02, uGrain * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))))) discard; }
`;

/** Zugriff auf die Staubkarte. Alle Koordinaten in der Karte. */
export const GLSL_DUST = /* glsl */ `
#ifndef SK_DUST
#define SK_DUST
uniform sampler2D uDust;
uniform vec4 uRect;
uniform float uDustMax;
uniform float uWipe;
uniform sampler2D uFelt;
uniform sampler2D uFeltN;
uniform vec4 uNoz;
uniform float uNozR;
// x = Masse 0..1, y = plattgedrückt 0..1, z = Höhe der Oberfläche in cm
vec3 dustState(vec2 xz){
  vec4 d = textureLod(uDust, (xz - uRect.xy) * uRect.zw, 0.0);
  bool before = xz.x < uWipe;
  vec3 st = vec3(before ? d.b : d.r, before ? 0.0 : d.g, d.a * 2.55);
  return st;
}
// Klumpen in zwei Größen: dieselbe Funktion in Vertex- und Fragmentshader
float dustLump(vec2 xz){
  return textureLod(uFelt, xz * 0.115 + vec2(0.37, 0.11), 0.0).a * 0.62 + textureLod(uFelt, xz.yx * 0.41 + 0.13, 0.0).a * 0.62;
}
// Schichtdicke in cm
float dustDepth(vec3 st, vec2 xz){
  float m = smoothstep(0.06, 1.0, st.x);
  return uDustMax * m * (0.12 + 1.25 * dustLump(xz)) * (1.0 - 0.8 * st.y);
}
// Luftstrom nach -x, 0..1,5. Böen laufen mit dem Wind durch den Staub; hinter hohen Teilen ist es still
uniform sampler2D uWindMap;
uniform vec4 uWind;
float windAt(vec2 xz){
  if (uWind.x + uWind.y < 0.004) return 0.0;
  float f = xz.x + uWind.z;
  float front = smoothstep(0.15, 1.0, sin(f * 0.40 + 0.7 * sin(xz.y * 0.31 + f * 0.05)));
  float ripple = 0.5 + 0.5 * sin(f * 2.7 + xz.y * 0.9 + 1.6 * sin(xz.y * 0.8 + f * 0.45));
  return textureLod(uWindMap, (xz - uRect.xy) * uRect.zw, 0.0).r * (uWind.x * (0.5 + 0.5 * ripple) + uWind.y * front * (0.55 + 0.45 * ripple));
}
vec3 dustAlbedo(vec2 xz, float shade){
  float l = textureLod(uFelt, xz * 0.05 + 0.6, 0.0).a;
  vec3 warm = vec3(0.318, 0.288, 0.256), cool = vec3(0.262, 0.260, 0.262);
  return mix(cool, warm, l) * (0.72 + 0.56 * shade);
}
#endif
`;

/** Vorberechnete Umgebungsverdeckung als kleines Volumen + Kontaktschatten des Roboters. */
export const GLSL_AO = /* glsl */ `
#ifndef SK_AO
#define SK_AO
uniform sampler2D uAo;
uniform vec4 uBot;
float skyAt(vec3 z){
  vec4 a = textureLod(uAo, (z.xz - uRect.xy) * uRect.zw, 0.0);
  float y = max(z.y, 0.0);
  float s = y < 0.3 ? mix(a.r, a.g, y / 0.3)
          : y < 0.8 ? mix(a.g, a.b, (y - 0.3) / 0.5)
          : y < 1.6 ? mix(a.b, a.a, (y - 0.8) / 0.8)
          : mix(a.a, 1.0, clamp((y - 1.6) / 1.8, 0.0, 1.0));
  vec3 d = z - uBot.xyz;
  float r = length(vec3(d.x, max(d.y, 0.0) * 1.6, d.z)) / uBot.w;
  s *= 1.0 - 0.72 * (1.0 - smoothstep(0.45, 1.75, r)) * step(d.y, 0.34);
  return s;
}
#endif
`;

/** Guckloch: Was der Kamera die Sicht auf Roboter und Düse nimmt, wird weich ausgeschnitten. */
export const GLSL_PEEK = /* glsl */ `
#ifndef SK_PEEK
#define SK_PEEK
uniform vec4 uPeekA;
uniform vec3 uPeekB;
// x = 0 im Loch, 1 außerhalb; y = 0 vor dem Roboter, 1 ab seiner Tiefe
vec2 peek(vec3 w){
  vec3 p = w - cameraPosition, a = uPeekA.xyz - cameraPosition, b = uPeekB - cameraPosition;
  float la = length(a);
  vec3 f = a / la;
  float lb = dot(b, f), z = dot(p, f);
  // alles auf die Ebene durch den Roboter projiziert
  vec3 q = p * (la / max(z, 0.1)) - a, c = b * (la / lb) - a;
  float t = clamp(dot(q, c) / max(dot(c, c), 1e-4), 0.0, 1.0);
  return vec2(smoothstep(0.62, 0.98, length(q - c * t) / max(uPeekA.w, 0.01)), smoothstep(-0.6, -0.45, z - mix(la, lb, t)));
}
#endif
`;

/** Sonnenlicht, das durch Wasser gefallen ist (render/tint.ts): Faktor auf das Hauptlicht. Braucht uKeyMat */
export const GLSL_TINT = /* glsl */ `
#ifndef SK_TINT
#define SK_TINT
uniform sampler2D uWet;
uniform vec4 uWetPar;
vec3 tintOf(vec4 t, float z){
  if (t.b < 0.004) return vec3(1.0);
  float behind = smoothstep(0.7, 1.5, (z - t.a / t.b) * uWetPar.z);
  return 1.0 + behind * (t.r * vec3(0.50, 1.0, 0.93) + t.g * vec3(0.03, 0.44, 0.44) - t.b);
}
// eine Abfrage, für Filz, Flusen und Teilchen
vec3 waterLight1(vec3 w){
  if (uWetPar.x < 0.5) return vec3(1.0);
  vec3 c = (uKeyMat * vec4(w, 1.0)).xyz;
  if (c.x < 0.0 || c.y < 0.0 || c.x > 1.0 || c.y > 1.0) return vec3(1.0);
  return tintOf(textureLod(uWet, c.xy, uWetPar.w), c.z);
}
// weich: Je weiter das Wasser weg ist, desto mehr verschwimmen die Linien
vec3 waterLight(vec3 w, float phi){
  if (uWetPar.x < 0.5) return vec3(1.0);
  vec3 c = (uKeyMat * vec4(w, 1.0)).xyz;
  if (c.x < 0.0 || c.y < 0.0 || c.x > 1.0 || c.y > 1.0) return vec3(1.0);
  vec4 t = textureLod(uWet, c.xy, uWetPar.w + 3.0);
  if (t.b < 0.003) return vec3(1.0);
  float px = (0.014 + 0.0085 * clamp((c.z - t.a / t.b) * uWetPar.z, 0.0, 14.0)) * uWetPar.y, lod = max(log2(px) - 0.4, 0.0);
  vec3 sum = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    float a = phi + float(i) * 1.5708;
    sum += tintOf(textureLod(uWet, c.xy + vec2(cos(a), sin(a)) * px * 0.8 / float(textureSize(uWet, 0).x), lod), c.z);
  }
  return sum * 0.25;
}
#endif
`;

/** Hauptlicht mit Schatten und Umgebungslicht für die eigenen Shader. */
export const GLSL_KEY = /* glsl */ `
#ifndef SK_KEY
#define SK_KEY
uniform vec3 uKeyDir;
uniform vec3 uKeyCol;
uniform sampler2D uKeyMap;
uniform mat4 uKeyMat;
uniform vec4 uKeyPar;
uniform samplerCube uEnv;
uniform float uEnvLod;
uniform float uEnvGain;
float keyShadow1(vec3 w){
  vec3 c = (uKeyMat * vec4(w, 1.0)).xyz;
  if (c.x < 0.0 || c.y < 0.0 || c.x > 1.0 || c.y > 1.0 || c.z > 1.0) return 1.0;
  return step(c.z - uKeyPar.y, textureLod(uKeyMap, c.xy, 0.0).r);
}
float keyShadow(vec3 w, float radTexel, float phi){
  vec3 c = (uKeyMat * vec4(w, 1.0)).xyz;
  if (c.x < 0.0 || c.y < 0.0 || c.x > 1.0 || c.y > 1.0 || c.z > 1.0) return 1.0;
  float s = 0.0;
  for (int i = 0; i < 5; i++) s += step(c.z - uKeyPar.y, textureLod(uKeyMap, c.xy + skVogel(i, 5, phi) * radTexel * uKeyPar.x, 0.0).r);
  return s * 0.2;
}
vec3 envDiffuse(vec3 n){ return textureLod(uEnv, n, uEnvLod).rgb * uEnvGain; }
#endif
${GLSL_TINT}`;

/** Dazu die kleinen Leuchten (LEDs, Düsenring). */
export const GLSL_LIGHT = /* glsl */ `
${GLSL_KEY}
#ifndef SK_LIGHT
#define SK_LIGHT
uniform vec4 uGlowPos[${GLOW_SLOTS}];
uniform vec3 uGlowCol[${GLOW_SLOTS}];
// Diffuses Licht kleiner Leuchten (LEDs, Düsenring), Ergebnis wird mit der Albedo multipliziert
vec3 glowLight(vec3 w, vec3 n, float wrap){
  vec3 s = vec3(0.0);
  for (int i = 0; i < ${GLOW_SLOTS}; i++){
    vec3 d = uGlowPos[i].xyz - w;
    float r = uGlowPos[i].w, dd = dot(d, d);
    float f = clamp(1.0 - dd / (r * r), 0.0, 1.0);
    if (f <= 0.0) continue;
    float l = sqrt(dd) + 1e-4;
    s += uGlowCol[i] * f * f / (0.06 + dd) * clamp((dot(n, d) / l + wrap) / (1.0 + wrap), 0.0, 1.0);
  }
  return s;
}
#endif
`;

/** Leuchtringe, die sich in blanken Flächen spiegeln. P, R in PC-Koordinaten, ro = Rauheit */
export const GLSL_RING = /* glsl */ `
#ifndef SK_RING
#define SK_RING
uniform vec4 uRing[${RING_SLOTS}];
uniform vec4 uRingAx[${RING_SLOTS}];
uniform vec3 uRingCol[${RING_SLOTS}];
uniform int uRings;
vec3 ringGloss(vec3 P, vec3 R, float ro){
  vec3 sum = vec3(0.0);
  for (int i = 0; i < uRings; i++) {
    float dn = dot(R, uRingAx[i].xyz);
    vec3 d = uRing[i].xyz - P;
    float t = dot(d, uRingAx[i].xyz) / (abs(dn) < 1e-3 ? 1e-3 : dn);
    if (t <= 0.0) continue;
    float w = uRingAx[i].w, b = w + t * ro * 0.75, e = (length(R * t - d) - uRing[i].w) / b;
    sum += uRingCol[i] * exp(-e * e) * w / b;
  }
  return sum;
}
#endif
`;

/**
 * Kühlwasser: Der Farbstoff schluckt vor allem Rot, darin schweben helle Perlmuttplättchen. Dicht unter der Wand wirken sie
 * fast weiß, in der Tiefe sattes Petrol. Ihre Schlieren ziehen mit der Strömung.
 */
export const GLSL_WATER = /* glsl */ `
#ifndef SK_WATER
#define SK_WATER
uniform vec4 uFlow[${FLOW_SLOTS}];
const vec3 WATER_SIG = vec3(3.1, 0.44, 0.52);
const vec3 WATER_FLAKE = vec3(0.34, 0.70, 0.67);
// x = Lage im Querschnitt (cm), s = Weg im Rohr, ph = zurückgelegter Weg, lod = Unschärfe
float waterStreaks(vec2 x, float s, float ph, float lod){
  float a = textureLod(uFelt, vec2(x.x * 0.21 + x.y * 0.15 + 0.2, (s - ph) * 0.043), lod).a;
  float b = textureLod(uFelt, vec2(x.y * 0.52 - x.x * 0.37 + 0.7, (s - ph * 1.24) * 0.112), lod).a;
  float n = smoothstep(0.38, 0.72, a * 0.60 + b * 0.44);
  return n * n * (3.0 - 2.0 * n);
}
#endif
`;

/** Saugmünder (0 = Spieler) und Druckluft, wohin Flusen und Fasern fliegen */
export const GLSL_SINK = /* glsl */ `uniform vec3 uSink[${SINK_SLOTS}]; uniform vec2 uBlow;`;

export const GLSL_POWER = /* glsl */ `uniform float uPower[${POWER_SLOTS}]; uniform float uVeil[${VEIL_SLOTS}]; uniform vec3 uLampB[${LAMP_SLOTS}];`;
