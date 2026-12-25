import * as THREE from 'three';
import type { Channel } from '../build/channel';
import { GLSL_AO, GLSL_DUST, GLSL_KEY, GLSL_PEEK, GLSL_POWER, GLSL_RING, GLSL_ROOM, GLSL_SPACE, GLSL_TINT, GLSL_UTIL, GLSL_WATER } from './glsl';
import { GLOW_SLOTS, type Shared } from './shared';

/** part = im Spielfeld, Staub aus der Karte; set = Kulisse mit eigenem Staubschleier; acryl = Platte über gefrästem Wasserkanal */
export type SurfaceKind = 'part' | 'set' | 'robot' | 'pcb' | 'acryl';

export interface PcbArt {
  art: THREE.Texture;
  aux: THREE.Texture;
  /** min.xy, 1/Größe.zw */
  rect: THREE.Vector4;
  size: THREE.Vector2;
  /** Lötstopplack über Kupfer / über Glasfaser (linear) */
  maskOverCopper: THREE.Color;
  maskOverGlass: THREE.Color;
  /** 1 = Papieretikett */
  paper: number;
  /** Weitere Druckfarben statt blankem Metall und weißem Siebdruck, Oberfläche dann lackiert */
  inks?: readonly THREE.Color[];
}

const VERT_PARS = /* glsl */ `
#ifndef PCB
attribute vec2 aUv;
attribute vec4 aCol;
attribute vec4 aPbr;
attribute vec4 aMisc;
varying vec2 vLuv;
varying vec4 vCol;
varying vec4 vPbr;
flat varying vec4 vMisc;
varying vec3 vO;
varying vec3 vOn;
#endif
varying vec3 vW;
varying vec3 vWn;
#ifdef SET
varying vec3 vC;
uniform mat4 uHome;
#endif
`;

const VERT_MAIN = /* glsl */ `
{
  vec4 skW = vec4(transformed, 1.0);
  vec3 skN = objectNormal;
  #ifdef USE_INSTANCING
    skW = instanceMatrix * skW;
    skN = mat3(instanceMatrix) * skN;
  #endif
  skW = modelMatrix * skW;
  vW = skW.xyz;
  vWn = mat3(modelMatrix) * skN;
  #ifdef SET
    vC = (uHome * skW).xyz;
  #endif
  #ifndef PCB
    vLuv = aUv; vCol = aCol; vPbr = aPbr; vMisc = aMisc; vO = position; vOn = normal;
  #endif
}
`;

const FRAG_PARS = /* glsl */ `
#ifndef PCB
varying vec2 vLuv;
varying vec4 vCol;
varying vec4 vPbr;
flat varying vec4 vMisc;
varying vec3 vO;
varying vec3 vOn;
uniform sampler2D uLabel;
uniform mediump sampler2DArray uDetail;
uniform mat3 normalMatrix;
#elif defined(ACRYL)
uniform sampler2D uChan;
uniform vec4 uChanRect;
uniform vec4 uCut;
uniform vec4 uFins;
#else
uniform sampler2D uArt;
uniform sampler2D uArt2;
uniform vec4 uArtRect;
uniform vec2 uArtSize;
uniform vec3 uMaskCu;
uniform vec3 uMaskGl;
uniform float uPaper;
uniform vec3 uInkA;
uniform vec3 uInkB;
uniform float uInks;
uniform mat4 uBoard;
#endif
varying vec3 vW;
varying vec3 vWn;
// Kulisse kann versetzt und gedreht stehen: Muster, Raumlicht und Ringe zählen in Koordinaten des PCs
#ifdef SET
varying vec3 vC;
uniform mat4 uHome;
uniform vec3 uInMin;
uniform vec3 uInMax;
#define CPOS vC
#define CDIR(v) (mat3(uHome) * (v))
#define WDIR(v) ((v) * mat3(uHome))
#else
#define CPOS vW
#define CDIR(v) (v)
#define WDIR(v) (v)
#endif
uniform float uTime;
${GLSL_RING}
uniform vec4 uGlowPos[${GLOW_SLOTS}];
uniform vec3 uGlowCol[${GLOW_SLOTS}];
#ifdef ROBOT
uniform float uGrime;
#endif
${GLSL_POWER}
${GLSL_UTIL}
${GLSL_SPACE}
${GLSL_DUST}
${GLSL_AO}
${GLSL_ROOM}
#ifdef ACRYL
${GLSL_KEY}
${GLSL_WATER}
#else
uniform mat4 uKeyMat;
${GLSL_TINT}
#endif

const float DET_SCALE[9] = float[9](1.2, 2.6, 2.2, 2.4, 1.1, 5.0, 3.2, 1.6, 0.056);

// Staubfilm auf festen Flächen. x = Deckung, y = Helligkeit der Fasern, zw = Neigung
vec4 skFilm(vec3 z, vec3 n, float hold, int veil){
  #ifdef ROBOT
    float m = uGrime * hold * mix(0.25, 1.0, smoothstep(-0.2, 0.8, n.y));
    vec2 q = vO.xz + vO.y * vec2(0.71, 0.37) + 3.1;
  #elif defined(SET)
    // Kulisse: oben liegt es dick, an Wänden haftet nur ein Schleier, nach unten fast nichts
    float up = smoothstep(0.05, 0.9, n.y);
    // außen am Gehäuse wischt gelegentlich jemand drüber
    vec3 room = smoothstep(uInMin - 0.7, uInMin + 0.7, vC) * (1.0 - smoothstep(uInMax - 0.7, uInMax + 0.7, vC));
    float m = (vC.x < uWipe ? 1.0 : uVeil[veil]) * hold * (0.13 * smoothstep(-0.9, 0.0, n.y) + 0.78 * up) * mix(0.3, 1.0, room.x * room.y * room.z);
    #ifdef PCB
      vec3 at = vC, an = abs(CDIR(n));
    #else
      vec3 at = vO, an = abs(vOn);
    #endif
    vec2 q = an.y > an.x && an.y > an.z ? at.xz : an.x > an.z ? at.zy : at.xy;
    // Dicke Schichten liegen nie gleichmäßig: hier ein Haufen, dort scheint das Blech durch
    float lump = texture2D(uFelt, q * 0.13 + 0.7).a * 0.6 + texture2D(uFelt, q * 0.041 + 0.3).a * 0.4;
    m *= mix(1.0, smoothstep(0.12, 0.62, lump + 0.12 * uVeil[veil]), up * 0.85);
  #else
    vec3 st = dustState(z.xz + n.xz * 0.03);
    float m = st.x * hold * mix(0.36, 1.0, smoothstep(-0.15, 0.7, n.y));
    vec2 q = z.xz + z.y * vec2(0.71, 0.37);
  #endif
  vec4 f = texture2D(uFelt, q * 0.55);
  vec4 g = texture2D(uFelt, q * 1.7 + 0.23);
  float nz = 0.12 + 0.46 * f.r + 0.30 * g.r + 0.22 * (1.0 - f.a);
  // zusammenhängende Decke ab mittlerer Menge, darunter ein feiner Puderschleier
  float mat = smoothstep(nz * 0.42, nz * 0.42 + 0.2, m);
  float haze = smoothstep(0.0, 0.22, m) * (0.34 + 0.5 * g.r * f.g * 1.6);
  float cov = 1.0 - (1.0 - mat) * (1.0 - clamp(haze, 0.0, 0.8));
  vec2 nn = (texture2D(uFeltN, q * 0.55).rg - 0.5) * 1.1;
  float shade = mix(f.g, g.g, 0.4);
  #ifdef SET
    // Klumpen und Kuhlen werfen im Streiflicht kleine Schatten: Neigung aus der Änderung von Pixel zu Pixel
    if (up > 0.02) {
      vec2 dx = dFdx(q), dy = dFdy(q);
      float det = dx.x * dy.y - dx.y * dy.x, ex = dFdx(lump), ey = dFdy(lump);
      vec2 slope = abs(det) < 1e-9 ? vec2(0.0) : vec2(ex * dy.y - ey * dx.y, ey * dx.x - ex * dy.x) / det;
      nn -= clamp(slope * 0.34, vec2(-0.7), vec2(0.7)) * up;
      shade += (lump - 0.5) * 0.55 * up;
    }
  #endif
  return vec4(cov, shade, nn);
}
`;

/** Ausgeschnittene Bauteile zeigen innen eine dunkle Schnittfläche statt eines hohlen Modells. */
const PEEK = /* glsl */ `
{
  vec2 hole = peek(vW);
  float n = skIgn(gl_FragCoord.xy);
  if (gl_FrontFacing ? max(hole.x, hole.y) < n : (hole.x >= n || hole.y < 0.5)) discard;
  if (!gl_FrontFacing) { gl_FragColor = vec4(0.004, 0.004, 0.005, 1.0); return; }
}
`;

/** Bauteile: Farbe, Etikett, Mikrostruktur. */
const EVAL_PART = /* glsl */ `
vec3 sZ = toMap(CPOS);
vec3 sAlb = skLin(vCol.rgb);
float sRough = vPbr.x, sMetal = vPbr.y;
int sLayer = int(vMisc.x + 0.5);
int sFlag = int(vMisc.y + 0.5);
bool sTube = (sFlag & 1) == 1;
int sVeil = sFlag >> 1;
if (!sTube) {
  vec4 lab = texture2D(uLabel, vLuv);
  sAlb = sAlb * (1.0 - lab.a) + lab.rgb;
  sRough = mix(sRough, 0.5, lab.a * 0.6);
  sMetal *= 1.0 - lab.a * 0.92;
}
vec3 sT, sB; vec2 sUv, sDx, sDy;
{
  vec3 an = abs(vOn), dx = dFdx(vO), dy = dFdy(vO);
  if (an.y >= an.x && an.y >= an.z) { sUv = vO.xz; sDx = dx.xz; sDy = dy.xz; sT = vec3(1,0,0); sB = vec3(0,0,1); }
  else if (an.x > an.z) { sUv = vO.zy; sDx = dx.zy; sDy = dy.zy; sT = vec3(0,0,1); sB = vec3(0,1,0); }
  else { sUv = vO.xy; sDx = dx.xy; sDy = dy.xy; sT = vec3(1,0,0); sB = vec3(0,1,0); }
}
vec2 lDx = dFdx(vLuv), lDy = dFdy(vLuv);
if (sTube) { sUv = vLuv; sDx = lDx; sDy = lDy; }
// Holz mit Maserung quer
else if (int(vMisc.x + 0.5) == 8 && vCol.a > 0.5) { sUv = sUv.yx; sDx = sDx.yx; sDy = sDy.yx; vec3 k = sT; sT = sB; sB = k; }
float sSc = DET_SCALE[sLayer];
// Holz: jede Lamelle ist aus einem anderen Brett
if (sLayer == 8) sUv += floor(fract(vCol.rg * vec2(97.3, 71.9)) * 40.0) * vec2(3.7, 1.9);
vec4 det = textureGrad(uDetail, vec3(sUv * sSc, float(sLayer)), sDx * sSc, sDy * sSc);
vec2 sGrad = (det.rg - 0.5019) * 2.0 * vPbr.z;
float sCav = (det.a - 0.5) * 2.0 * vPbr.z;
sRough = clamp(sRough + (0.5 - det.b) * 0.34 * (0.35 + vPbr.z), 0.04, 1.0);
sAlb *= 1.0 + clamp(sCav, -0.6, 0.4) * 0.5;
if (sLayer == 8) sAlb *= mix(vec3(0.42, 0.36, 0.32), vec3(1.34, 1.36, 1.38), det.b);
float sHold = vPbr.w;
vec3 sEmit = vec3(0.0);
{
  int pi = int(vMisc.z + 0.5);
  if (pi >= 64) {
    // RGB-Leuchte: zwei Farben wandern langsam durch die Gruppe
    float ph = dot(CPOS, vec3(0.42, 0.36, 0.30)) - uTime * 1.15;
    sEmit = mix(uLamp[pi - 64], uLampB[pi - 64], 0.5 + 0.5 * sin(ph)) * (0.86 + 0.14 * sin(ph * 2.3 + 1.0)) * (vMisc.w / 16.0);
  } else if (pi > 0) sEmit = sAlb * uPower[pi] * (vMisc.w / 16.0);
}
`;

const NORMAL_PART = /* glsl */ `
{
  vec3 sN;
  if (sTube) {
    vec3 p1 = dFdx(-vViewPosition), p2 = dFdy(-vViewPosition);
    vec3 c1 = cross(p2, normal), c2 = cross(normal, p1);
    vec3 T = c1 * lDx.x + c2 * lDy.x, B = c1 * lDx.y + c2 * lDy.y;
    float inv = inversesqrt(max(max(dot(T, T), dot(B, B)), 1e-20));
    sN = normal - (T * sGrad.x + B * sGrad.y) * inv * faceDirection;
  } else {
    sN = normal - normalMatrix * (sT * sGrad.x + sB * sGrad.y) * faceDirection;
  }
  #ifdef SET
    normal = normalize(mix(sN, normal - normalMatrix * (sT * film.z + sB * film.w) * faceDirection, film.x));
  #else
    normal = normalize(mix(sN, normal, film.x));
  #endif
}
`;

/** Platine: Lötstopplack über Kupfer und Glasgewebe, blanke Pads, Siebdruck, Durchkontaktierungen. */
const EVAL_PCB = /* glsl */ `
vec3 sZ = toMap(CPOS);
vec2 sP = (uBoard * vec4(CPOS, 1.0)).xz;
const int sVeil = 0;
vec2 auv = (sP - uArtRect.xy) * uArtRect.zw;
vec2 atx = 1.0 / uArtSize;
vec4 art = texture2D(uArt, auv);
vec4 art2 = texture2D(uArt2, auv);
float tpp = max(length(dFdx(auv * uArtSize)), length(dFdy(auv * uArtSize)));
float aw = clamp(tpp * 0.8, 0.12, 0.5);
#define SH(v) smoothstep(0.5 - aw, 0.5 + aw, v)
vec4 ax = texture2D(uArt, auv + vec2(atx.x, 0.0)), az = texture2D(uArt, auv + vec2(0.0, atx.y));
float cu = SH(art.r), ex = SH(art.g), ink = SH(art.b) * 0.96;
float near = clamp(1.6 - tpp * 0.7, 0.0, 1.0);
vec2 sGrad = vec2(SH(ax.r) - cu, SH(az.r) - cu) * 0.62
           + vec2(SH(ax.g) - ex, SH(az.g) - ex) * 0.35
           + vec2(SH(ax.b) - SH(art.b), SH(az.b) - SH(art.b)) * 0.22;
vec4 a2x = texture2D(uArt2, auv + vec2(atx.x, 0.0) * 1.5), a2z = texture2D(uArt2, auv + vec2(0.0, atx.y) * 1.5);
sGrad -= vec2(a2x.r - art2.r, a2z.r - art2.r) * 0.9;
sGrad *= near * (1.0 - uPaper);
// Glasgewebe schimmert nur dort durch, wo kein Kupfer liegt
vec2 wv = sP * vec2(17.0, 13.0);
float wf = fwidth(wv.x) + fwidth(wv.y);
float weave = (sin(wv.x * 3.14159) * sin(wv.y * 3.14159) > 0.0 ? abs(sin(wv.x * 3.14159)) : abs(sin(wv.y * 3.14159)));
weave = mix(weave, 0.64, max(uPaper, clamp(wf * 1.4, 0.0, 1.0)));
vec4 fl = texture2D(uFelt, sP * 0.21);
vec3 sAlb = mix(uMaskGl * (0.72 + 0.5 * weave), uMaskCu * (0.9 + 0.2 * fl.a), cu);
float sRough = mix(mix(0.36, 0.30, cu), 0.56, uPaper) + 0.10 * (fl.a - 0.5);
float sMetal = cu * 0.42 * (1.0 - uPaper);
vec3 metalCol = mix(vec3(0.72, 0.72, 0.73), vec3(0.90, 0.62, 0.25), art2.g);
if (uInks > 0.5) {
  // Mehrfarbendruck: Flächen zuerst, Linien obenauf, darüber Lack
  sAlb = mix(mix(mix(uMaskGl, uInkB, ink), uInkA, ex), uMaskCu, cu * 0.94) * (0.97 + 0.06 * fl.a);
  sRough = 0.40 + 0.12 * (fl.a - 0.5);
  sMetal = 0.0;
  ex = ink = 0.0;
} else {
  sAlb = mix(sAlb, metalCol, ex);
  sMetal = mix(sMetal, 1.0, ex);
  sRough = mix(sRough, 0.30 + 0.14 * fl.r, ex);
  sAlb = mix(sAlb, vec3(0.70, 0.71, 0.66), ink);
  sMetal *= 1.0 - ink;
  sRough = mix(sRough, 0.62, ink);
}
float hole = smoothstep(0.35, 0.95, art2.r);
sAlb *= 1.0 - 0.82 * hole;
float sHold = 1.0;
float sCoat = (1.0 - ex) * (1.0 - ink * 0.7) * (1.0 - 0.85 * uPaper + 0.35 * uInks);
vec3 sEmit = vec3(0.0);
`;

const NORMAL_PCB = /* glsl */ `
{
  vec2 op = (vec2(textureLod(uFelt, sP * 0.9, 2.0).a, textureLod(uFelt, sP * 0.9 + 0.5, 2.0).a) - 0.5) * 0.03;
  vec3 sN = normalize(vec3(-sGrad.x - op.x, 1.0, -sGrad.y - op.y));
  sN = normalize(mix(sN, normalize(vec3(film.z, 1.0, film.w)), film.x));
  normal = normalize((viewMatrix * vec4(WDIR(transpose(mat3(uBoard)) * sN), 0.0)).xyz);
}
`;

/**
 * Acrylplatte: Blick an der Oberseite brechen und bis auf die vernickelte Platte verfolgen. Dort liegt der Kanal mit
 * Rippen, Dichtung und Wasser. Das Ergebnis leuchtet selbst (es ist schon beleuchtet), darüber liegen Glanz und Staub.
 */
const EVAL_ACRYL = /* glsl */ `
vec3 sZ = toMap(CPOS);
const int sVeil = 0;
const float sHold = 1.0, sCoat = 0.0;
vec3 sAlb = vec3(0.004), sEmit = vec3(0.0);
float sRough = 0.05, sMetal = 0.0;
{
  vec3 V = CDIR(normalize(vW - cameraPosition)), R = refract(V, vec3(0.0, 1.0, 0.0), 1.0 / 1.49), L = CDIR(uKeyDir);
  float nv = clamp(-V.y, 0.0, 1.0), k = 1.0 / max(-R.y, 0.3), px = max(length(fwidth(CPOS.xz)) * 0.7, 0.012);
  // Kanaldecke und Kanalgrund liegen verschieden tief: Dazwischen sieht man die Wand
  vec2 qa = CPOS.xz + R.xz * (uCut.z - uCut.y) * k, qb = CPOS.xz + R.xz * (uCut.z - uCut.x) * k;
  vec4 ca = texture2D(uChan, (qa - uChanRect.xy) * uChanRect.zw), cb = texture2D(uChan, (qb - uChanRect.xy) * uChanRect.zw);
  float ia = smoothstep(-px, px, ca.r), ib = smoothstep(-px, px, cb.r);
  #ifdef SET
    float ao = 1.0;
  #else
    float ao = skyAt(sZ + vec3(0.0, 0.045, 0.0));
  #endif
  vec4 room = roomAt(CPOS + vec3(0.0, 0.8, 0.0));
  vec3 key = uKeyCol * keyShadow1(vW + uKeyDir * 0.03) * waterLight1(vW) * L.y, amb = (envDiffuse(vec3(0.0, 1.0, 0.0)) * room.a + room.rgb) * ao, led = uLamp[6] * 0.16;
  vec4 fl4 = texture2D(uFelt, qb * vec2(0.31, 0.04));
  vec3 M = normalize(vec3(V.x, -V.y, V.z) + vec3((fl4.r - 0.4) * 0.06, 0.0, (fl4.a - 0.5) * 0.16));
  // gebürstet: feine Striche in x-Richtung, von weitem glatt
  float brush = textureLod(uFelt, qb * vec2(0.035, 2.3), 1.0).r - 0.42, fine = clamp(1.3 - fwidth(qb.y) * 14.0, 0.0, 1.0);
  vec3 nickel = vec3(0.71, 0.715, 0.71) * (1.0 + 0.55 * brush * fine) * (textureLod(uEnv, WDIR(M), 1.6).rgb * uEnvGain * mix(0.3, 1.0, room.a) * mix(0.4, 1.0, ao) + key * (0.13 + 3.4 * pow(max(dot(M, L), 0.0), 70.0)) + amb * 0.22);
  // Rippen über dem Chip, von weitem nur noch ein Schimmer
  vec2 fe = smoothstep(vec2(-px), vec2(px), qb - uFins.xy) * smoothstep(vec2(-px), vec2(px), uFins.zw - qb);
  float f = 0.5 + 0.5 * sin(qb.x * 52.0), keep = clamp(1.5 - fwidth(qb.x) * 26.0, 0.0, 1.0);
  vec3 bed = nickel * mix(vec3(1.0), vec3(1.05, 0.86, 0.68) * mix(0.5, 0.12 + 0.86 * f, keep), fe.x * fe.y);

  vec4 fl = uFlow[int(uCut.w + 0.5)];
  if (CPOS.x < uWipe) fl = vec4(-1.0, fl.y, 1.0, 0.0);
  float lod = clamp(log2(max(px * 130.0, 1.0)), 0.0, 6.0), head = fl.x - cb.g + 0.14 * sin(cb.r * 17.0 + uTime * 21.0);
  float fill = smoothstep(-0.08, 0.08, head), deep = (uCut.y - uCut.x) * k;
  // Zwei Schichten Plättchen: unten im Trüben, oben fast weiß
  float n0 = waterStreaks(vec2(cb.a * 1.3, 0.3), cb.g, fl.w, lod), n1 = waterStreaks(vec2(ca.a * 1.1 + 0.4, 0.9), ca.g + 7.0, fl.w * 1.12, lod);
  vec3 lit = key * 1.05 + amb, wet = bed * exp(-WATER_SIG * deep * 2.4);
  wet = mix(wet, WATER_FLAKE * exp(-WATER_SIG * deep * 1.5) * lit, 1.0 - exp(-mix(0.5, 5.5, n0) * deep));
  wet = mix(wet, WATER_FLAKE * exp(-WATER_SIG * deep * 0.5) * lit, 0.72 * n1);
  float foam = (1.0 - step(fl.y, fl.x)) * smoothstep(5.0, 0.2, head) * smoothstep(0.3, 0.8, texture2D(uFelt, vec2(cb.g - fl.w, cb.a) * 0.33).r + 0.4 * smoothstep(1.4, 0.0, head));
  wet = mix(wet, vec3(0.72, 0.86, 0.85) * (key + amb), foam * 0.8);
  vec3 inside = mix(bed * 0.85 + (key + amb) * 0.05, wet, fill);
  // gefräste Wand, matt und vom Rand her beleuchtet
  vec3 wall = vec3(0.50) * (key * 0.6 + amb) + led;
  wall = mix(wall, wall * vec3(0.22, 0.86, 0.80), fill);
  vec3 outside = nickel * vec3(0.88, 0.95, 0.94);
  // Dichtring in seiner Nut
  float ring = abs(cb.r + 0.40);
  outside = mix(outside, vec3(0.012) * (key + amb) + amb * 0.10 * smoothstep(0.05, 0.0, abs(cb.r + 0.37)), smoothstep(0.115 + px, 0.10, ring));
  vec3 c = mix(mix(outside, inside, ib), wall, abs(ia - ib));
  c += smoothstep(0.03 + px, 0.0, abs(ca.r)) * (key * 0.35 + amb * 0.4 + led * 1.6);
  // Gravur auf der Unterseite
  c = mix(c, vec3(0.80) * (key * 0.8 + amb) + led * 1.5, cb.b * 0.88);
  sEmit = c * (1.0 - 0.04 - 0.96 * pow(1.0 - nv, 5.0));
}
`;

const NORMAL_ACRYL = /* glsl */ `
normal = normalize((viewMatrix * vec4(WDIR(normalize(mix(vec3(0.0, 1.0, 0.0), normalize(vec3(film.z, 1.0, film.w)), film.x))), 0.0)).xyz);
`;

/** Gemeinsamer Abschluss: Film, Verdeckung, kleine Leuchten. */
const FILM = /* glsl */ `
vec3 sWn = normalize(vWn);
vec4 film = skFilm(sZ, sWn, sHold, sVeil);
{
  vec3 dc = dustAlbedo(sZ.xz + sZ.y * 0.7, film.y);
  #if !defined(ROBOT) && !defined(SET)
    // unter dem Filz ist es dunkel
    float under = smoothstep(0.015, 0.11, dustDepth(dustState(sZ.xz), sZ.xz)) * smoothstep(0.4, 0.9, sWn.y);
    dc *= mix(1.0, 0.40, under);
  #endif
  sAlb = mix(sAlb, dc, film.x);
  sMetal *= 1.0 - film.x;
  sRough = mix(sRough, 1.0, film.x);
  #ifdef ACRYL
    sEmit *= 1.0 - film.x;
  #else
    sEmit *= 1.0 - 0.8 * film.x;
  #endif
}
diffuseColor.rgb = sAlb;
`;

const AO_MAIN = /* glsl */ `
{
  #ifdef ROBOT
    float ambientOcclusion = mix(0.35, 1.0, smoothstep(-0.02, 0.42, sZ.y - uBot.y));
  #elif defined(SET)
    float ambientOcclusion = 1.0;
  #else
    float ambientOcclusion = skyAt(sZ + sWn * 0.045);
  #endif
  vec4 room = roomAt(CPOS + CDIR(sWn) * 0.8);
  reflectedLight.directDiffuse += material.diffuseContribution * room.rgb * (0.3 + 0.7 * ambientOcclusion);
  ambientOcclusion *= room.a;
  reflectedLight.indirectDiffuse *= computeMultiBounceOcclusion(ambientOcclusion, material.diffuseContribution);
  float skNV = saturate(dot(geometryNormal, geometryViewDir));
  float so = computeSpecularOcclusion(skNV, ambientOcclusion, material.roughness);
  reflectedLight.indirectSpecular *= computeMultiBounceOcclusion(so, material.specularColorBlended);
  #ifdef USE_CLEARCOAT
    clearcoatSpecularIndirect *= computeSpecularOcclusion(saturate(dot(geometryClearcoatNormal, geometryViewDir)), ambientOcclusion, material.clearcoatRoughness);
  #endif
  reflectedLight.directSpecular *= mix(0.35, 1.0, smoothstep(0.0, 0.45, ambientOcclusion));
}
`;

/** Hauptlicht färben, wo es vorher durch Wasser gefallen ist */
const LIGHTS = THREE.ShaderChunk.lights_fragment_begin.replace(
  'getDirectionalLightInfo( directionalLight, directLight );',
  '$&\n\t\tdirectLight.color *= waterLight(vW, skIgn(gl_FragCoord.xy) * 6.2831853);',
);
if (!LIGHTS.includes('waterLight')) throw new Error('Staubkorn: Licht-Shader von three.js hat sich geändert (render/surface.ts anpassen).');

const GLOW_MAIN = /* glsl */ `
#include <lights_fragment_end>
{
  vec3 wn = transformNormalByInverseViewMatrix(normal, viewMatrix);
  vec3 wv2 = normalize(cameraPosition - vW);
  // Leuchtringe spiegeln sich in blanken Flächen
  if (film.x < 0.9) {
    float ro = material.roughness, fres = pow(1.0 - clamp(dot(wn, wv2), 0.0, 1.0), 5.0);
    vec3 sum = ringGloss(CPOS, CDIR(reflect(-wv2, wn)), ro);
    reflectedLight.directSpecular += sum * (material.specularColorBlended + (1.0 - material.specularColorBlended) * fres * (1.0 - ro)) * (1.0 - film.x);
  }
  for (int i = 0; i < ${GLOW_SLOTS}; i++) {
    vec3 d = uGlowPos[i].xyz - vW;
    float r = uGlowPos[i].w, dd = dot(d, d);
    float f = clamp(1.0 - dd / (r * r), 0.0, 1.0);
    if (f <= 0.0) continue;
    vec3 L = d / (sqrt(dd) + 1e-4);
    vec3 e = uGlowCol[i] * f * f / (0.06 + dd);
    reflectedLight.directDiffuse += material.diffuseContribution * e * clamp(dot(wn, L) * 0.8 + 0.2, 0.0, 1.0);
    // einfacher Glanzpunkt, damit LEDs auch auf Metall und Lack sichtbar sind
    float a = max(material.roughness * material.roughness, 0.02);
    float nh = clamp(dot(wn, normalize(L + wv2)), 0.0, 1.0);
    float den = nh * nh * (a * a - 1.0) + 1.0;
    reflectedLight.directSpecular += material.specularColorBlended * e * min(a * a / (den * den) * 0.25, 6.0) * clamp(dot(wn, L), 0.0, 1.0);
  }
}
`;

export function makeSurfaceMaterial(
  shared: Shared,
  kind: SurfaceKind,
  o: { clearcoat: boolean; art?: PcbArt; board?: THREE.Matrix4; transparent?: boolean; opacity?: number; grime?: { value: number }; side?: THREE.Side; peek?: boolean; set?: boolean; channel?: Channel },
): THREE.MeshPhysicalMaterial | THREE.MeshStandardMaterial {
  const coat = o.clearcoat && (kind === 'pcb' || kind === 'robot'), set = o.set || kind === 'set';
  const mat = coat
    ? new THREE.MeshPhysicalMaterial({ clearcoat: 1, clearcoatRoughness: kind === 'pcb' ? 0.16 : 0.12 })
    : new THREE.MeshStandardMaterial();
  mat.side = o.side ?? (o.peek ? THREE.DoubleSide : THREE.FrontSide);
  // Schatten sollen sich beim Umschalten nicht verändern
  if (o.peek) mat.shadowSide = THREE.BackSide;
  if (o.transparent) {
    mat.transparent = true;
    mat.opacity = o.opacity ?? 0.3;
  }
  const flat = kind === 'pcb' || kind === 'acryl';
  const defines = `${flat ? '#define PCB\n' : ''}${kind === 'acryl' ? '#define ACRYL\n' : ''}${kind === 'robot' ? '#define ROBOT\n' : ''}${set ? '#define SET\n' : ''}`;
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, shared);
    if (kind === 'robot') s.uniforms.uGrime = o.grime ?? { value: 0.12 };
    if (o.art) {
      s.uniforms.uArt = { value: o.art.art };
      s.uniforms.uArt2 = { value: o.art.aux };
      s.uniforms.uArtRect = { value: o.art.rect };
      s.uniforms.uArtSize = { value: o.art.size };
      s.uniforms.uMaskCu = { value: o.art.maskOverCopper };
      s.uniforms.uMaskGl = { value: o.art.maskOverGlass };
      s.uniforms.uPaper = { value: o.art.paper };
      s.uniforms.uInks = { value: o.art.inks ? 1 : 0 };
      s.uniforms.uInkA = { value: o.art.inks?.[0] ?? new THREE.Color() };
      s.uniforms.uInkB = { value: o.art.inks?.[1] ?? new THREE.Color() };
      s.uniforms.uBoard = { value: o.board ?? new THREE.Matrix4() };
    }
    if (o.channel) {
      s.uniforms.uChan = { value: o.channel.map };
      s.uniforms.uChanRect = { value: o.channel.rect };
      s.uniforms.uCut = { value: o.channel.cut };
      s.uniforms.uFins = { value: o.channel.fins };
    }
    s.vertexShader = defines + s.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT_PARS}`)
      .replace('#include <fog_vertex>', `#include <fog_vertex>\n${VERT_MAIN}`);
    s.fragmentShader = defines + s.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAG_PARS}${o.peek ? GLSL_PEEK : ''}`)
      .replace('#include <map_fragment>', (o.peek ? PEEK : '') + (kind === 'pcb' ? EVAL_PCB : kind === 'acryl' ? EVAL_ACRYL : EVAL_PART) + FILM)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = sRough;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = sMetal;')
      .replace('#include <normal_fragment_maps>', kind === 'pcb' ? NORMAL_PCB : kind === 'acryl' ? NORMAL_ACRYL : NORMAL_PART)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += sEmit;')
      .replace(
        '#include <lights_physical_fragment>',
        `#include <lights_physical_fragment>
        #ifdef USE_CLEARCOAT
          material.clearcoat *= ${kind === 'pcb' ? 'sCoat' : 'vCol.a'} * (1.0 - film.x);
        #endif`,
      )
      .replace('#include <lights_fragment_begin>', LIGHTS)
      .replace('#include <lights_fragment_end>', GLOW_MAIN)
      .replace('#include <aomap_fragment>', AO_MAIN)
      .replace('#include <opaque_fragment>', '#include <opaque_fragment>\n  gl_FragColor.rgb = min(gl_FragColor.rgb, vec3(26.0));');
  };
  mat.customProgramCacheKey = () => `sk-${kind}-${set ? 1 : 0}-${coat ? 1 : 0}-${o.transparent ? 1 : 0}-${o.peek ? 1 : 0}`;
  return mat;
}
