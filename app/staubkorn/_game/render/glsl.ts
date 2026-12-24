import { GLOW_SLOTS, POWER_SLOTS } from './shared';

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

/** Alles mit `alphaToCoverage`: Deckung a, auch wenn die Kantenglättung fehlt. */
export const GLSL_THIN = /* glsl */ `
uniform float uGrain;
void thin(float a){ if (a < max(0.02, uGrain * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))))) discard; }
`;

/** Zugriff auf die Staubkarte des Bereichs. */
export const GLSL_DUST = /* glsl */ `
#ifndef SK_DUST
#define SK_DUST
uniform sampler2D uDust;
uniform vec4 uRect;
uniform float uDustMax;
uniform float uWipe;
uniform float uOuter;
uniform sampler2D uFelt;
uniform sampler2D uFeltN;
uniform vec4 uNoz;
uniform float uNozR;
// x = Masse 0..1, y = plattgedrückt 0..1, z = Höhe der Oberfläche in cm
vec3 dustState(vec2 xz){
  vec4 d = textureLod(uDust, (xz - uRect.xy) * uRect.zw, 0.0);
  bool before = xz.x < uWipe;
  vec3 st = vec3(before ? d.b : d.r, before ? 0.0 : d.g, d.a * 2.55);
  // Links und hinten geht die Platine weiter: Dort begrenzt ein dicker Staubwall das Spielfeld
  float o = max(uRect.x - xz.x, uRect.y - xz.y);
  if (o > -0.3) {
    float n = textureLod(uFelt, xz * 0.23 + 0.71, 0.0).a;
    float k = smoothstep(-0.05, 0.3, o + (n - 0.5) * 0.5);
    st.x = mix(st.x, clamp(0.5 + 0.6 * n, 0.0, 1.0) * (before ? 1.0 : uOuter), k);
    st.y = mix(st.y, -0.7, k);
  }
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

/** Hauptlicht mit Schatten, Umgebungslicht und kleine Leuchten für die eigenen Shader. */
export const GLSL_LIGHT = /* glsl */ `
#ifndef SK_LIGHT
#define SK_LIGHT
uniform vec3 uKeyDir;
uniform vec3 uKeyCol;
uniform sampler2D uKeyMap;
uniform mat4 uKeyMat;
uniform vec4 uKeyPar;
uniform samplerCube uEnv;
uniform float uEnvLod;
uniform float uEnvGain;
uniform vec4 uGlowPos[${GLOW_SLOTS}];
uniform vec3 uGlowCol[${GLOW_SLOTS}];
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

export const GLSL_POWER = /* glsl */ `uniform float uPower[${POWER_SLOTS}];`;
