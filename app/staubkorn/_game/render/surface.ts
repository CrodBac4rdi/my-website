import * as THREE from 'three';
import { GLSL_AO, GLSL_DUST, GLSL_PEEK, GLSL_POWER, GLSL_UTIL } from './glsl';
import { GLOW_SLOTS, type Shared } from './shared';

export type SurfaceKind = 'part' | 'robot' | 'pcb';

export interface PcbArt {
  art: THREE.Texture;
  aux: THREE.Texture;
  /** min.xy, 1/Größe.zw */
  rect: THREE.Vector4;
  size: THREE.Vector2;
  /** Lötstopplack über Kupfer / über Glasfaser (linear) */
  maskOverCopper: THREE.Color;
  maskOverGlass: THREE.Color;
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
varying vec3 vZ;
varying vec3 vZn;
uniform mat4 uZone;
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
  vZ = (uZone * skW).xyz;
  vZn = mat3(uZone) * (mat3(modelMatrix) * skN);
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
${GLSL_POWER}
#else
uniform sampler2D uArt;
uniform sampler2D uArt2;
uniform vec4 uArtRect;
uniform vec2 uArtSize;
uniform vec3 uMaskCu;
uniform vec3 uMaskGl;
#endif
varying vec3 vW;
varying vec3 vZ;
varying vec3 vZn;
uniform float uTime;
uniform vec4 uGlowPos[${GLOW_SLOTS}];
uniform vec3 uGlowCol[${GLOW_SLOTS}];
#ifdef ROBOT
uniform float uGrime;
#endif
${GLSL_UTIL}
${GLSL_DUST}
${GLSL_AO}

const float DET_SCALE[8] = float[8](1.2, 2.6, 2.2, 2.4, 1.1, 5.0, 3.2, 1.6);

// Staubfilm auf festen Flächen. x = Deckung, y = Helligkeit der Fasern, zw = Neigung
vec4 skFilm(vec3 z, vec3 n, float hold){
  #ifdef ROBOT
    float m = uGrime * hold * mix(0.25, 1.0, smoothstep(-0.2, 0.8, n.y));
    vec2 q = vO.xz + vO.y * vec2(0.71, 0.37) + 3.1;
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
  float veil = smoothstep(0.0, 0.22, m) * (0.34 + 0.5 * g.r * f.g * 1.6);
  float cov = 1.0 - (1.0 - mat) * (1.0 - clamp(veil, 0.0, 0.8));
  vec2 nn = (texture2D(uFeltN, q * 0.55).rg - 0.5) * 1.1;
  return vec4(cov, mix(f.g, g.g, 0.4), nn);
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
vec3 sAlb = skLin(vCol.rgb);
float sRough = vPbr.x, sMetal = vPbr.y;
int sLayer = int(vMisc.x + 0.5);
bool sTube = vMisc.y > 0.5;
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
float sSc = DET_SCALE[sLayer];
vec4 det = textureGrad(uDetail, vec3(sUv * sSc, float(sLayer)), sDx * sSc, sDy * sSc);
vec2 sGrad = (det.rg - 0.5019) * 2.0 * vPbr.z;
float sCav = (det.a - 0.5) * 2.0 * vPbr.z;
sRough = clamp(sRough + (0.5 - det.b) * 0.34 * (0.35 + vPbr.z), 0.04, 1.0);
sAlb *= 1.0 + clamp(sCav, -0.6, 0.4) * 0.5;
float sHold = vPbr.w;
vec3 sEmit = vec3(0.0);
{
  int pi = int(vMisc.z + 0.5);
  if (pi > 0) sEmit = sAlb * uPower[pi] * (vMisc.w / 16.0);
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
  normal = normalize(mix(sN, normal, film.x));
}
`;

/** Platine: Lötstopplack über Kupfer und Glasgewebe, blanke Pads, Siebdruck, Durchkontaktierungen. */
const EVAL_PCB = /* glsl */ `
vec2 auv = (vZ.xz - uArtRect.xy) * uArtRect.zw;
vec2 atx = 1.0 / uArtSize;
vec4 art = texture2D(uArt, auv);
vec4 art2 = texture2D(uArt2, auv);
float tpp = max(length(dFdx(auv * uArtSize)), length(dFdy(auv * uArtSize)));
float aw = clamp(tpp * 0.8, 0.12, 0.5);
#define SH(v) smoothstep(0.5 - aw, 0.5 + aw, v)
vec4 ax = texture2D(uArt, auv + vec2(atx.x, 0.0)), az = texture2D(uArt, auv + vec2(0.0, atx.y));
// Außerhalb wiederholt sich das Bild gespiegelt: Leiterbahnen ja, Schrift nein
vec3 own = vec3(1.0, 1.0, step(uArtRect.x, vZ.x) * step(uArtRect.y, vZ.z));
art.rgb *= own; ax.rgb *= own; az.rgb *= own;
float cu = SH(art.r), ex = SH(art.g), ink = SH(art.b) * 0.96;
float near = clamp(1.6 - tpp * 0.7, 0.0, 1.0);
vec2 sGrad = vec2(SH(ax.r) - cu, SH(az.r) - cu) * 0.62
           + vec2(SH(ax.g) - ex, SH(az.g) - ex) * 0.35
           + vec2(SH(ax.b) - SH(art.b), SH(az.b) - SH(art.b)) * 0.22;
vec4 a2x = texture2D(uArt2, auv + vec2(atx.x, 0.0) * 1.5), a2z = texture2D(uArt2, auv + vec2(0.0, atx.y) * 1.5);
sGrad -= vec2(a2x.r - art2.r, a2z.r - art2.r) * 0.9;
sGrad *= near;
// Glasgewebe schimmert nur dort durch, wo kein Kupfer liegt
vec2 wv = vZ.xz * vec2(17.0, 13.0);
float wf = fwidth(wv.x) + fwidth(wv.y);
float weave = (sin(wv.x * 3.14159) * sin(wv.y * 3.14159) > 0.0 ? abs(sin(wv.x * 3.14159)) : abs(sin(wv.y * 3.14159)));
weave = mix(weave, 0.64, clamp(wf * 1.4, 0.0, 1.0));
vec4 fl = texture2D(uFelt, vZ.xz * 0.21);
vec3 sAlb = mix(uMaskGl * (0.72 + 0.5 * weave), uMaskCu * (0.9 + 0.2 * fl.a), cu);
float sRough = mix(0.36, 0.30, cu) + 0.10 * (fl.a - 0.5);
float sMetal = cu * 0.42;
vec3 metalCol = mix(vec3(0.72, 0.72, 0.73), vec3(0.90, 0.62, 0.25), art2.g);
sAlb = mix(sAlb, metalCol, ex);
sMetal = mix(sMetal, 1.0, ex);
sRough = mix(sRough, 0.30 + 0.14 * fl.r, ex);
sAlb = mix(sAlb, vec3(0.70, 0.71, 0.66), ink);
sMetal *= 1.0 - ink;
sRough = mix(sRough, 0.62, ink);
float hole = smoothstep(0.35, 0.95, art2.r);
sAlb *= 1.0 - 0.82 * hole;
float sHold = 1.0;
float sCoat = (1.0 - ex) * (1.0 - ink * 0.7);
vec3 sEmit = vec3(0.0);
`;

const NORMAL_PCB = /* glsl */ `
{
  vec2 op = (vec2(textureLod(uFelt, vZ.xz * 0.9, 2.0).a, textureLod(uFelt, vZ.xz * 0.9 + 0.5, 2.0).a) - 0.5) * 0.03;
  vec3 sN = normalize(vec3(-sGrad.x - op.x, 1.0, -sGrad.y - op.y));
  sN = normalize(mix(sN, normalize(vec3(film.z, 1.0, film.w)), film.x));
  normal = normalize((viewMatrix * vec4(transpose(mat3(uZone)) * sN, 0.0)).xyz);
}
`;

/** Gemeinsamer Abschluss: Film, Verdeckung, kleine Leuchten. */
const FILM = /* glsl */ `
vec4 film = skFilm(vZ, normalize(vZn), sHold);
{
  vec3 dc = dustAlbedo(vZ.xz, film.y);
  #ifndef ROBOT
    // unter dem Filz ist es dunkel
    float under = smoothstep(0.015, 0.11, dustDepth(dustState(vZ.xz), vZ.xz)) * smoothstep(0.4, 0.9, vZn.y);
    dc *= mix(1.0, 0.40, under);
  #endif
  sAlb = mix(sAlb, dc, film.x);
  sMetal *= 1.0 - film.x;
  sRough = mix(sRough, 1.0, film.x);
  sEmit *= 1.0 - 0.8 * film.x;
}
diffuseColor.rgb = sAlb;
`;

const AO_MAIN = /* glsl */ `
{
  float ambientOcclusion = skyAt(vZ + normalize(vZn) * 0.045);
  #ifdef ROBOT
    ambientOcclusion = mix(1.0, ambientOcclusion, 0.0) * mix(0.35, 1.0, smoothstep(-0.02, 0.42, vZ.y - uBot.y));
  #endif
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

const GLOW_MAIN = /* glsl */ `
#include <lights_fragment_end>
{
  vec3 wn = transformNormalByInverseViewMatrix(normal, viewMatrix);
  vec3 wv2 = normalize(cameraPosition - vW);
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
  o: { clearcoat: boolean; art?: PcbArt; transparent?: boolean; opacity?: number; grime?: { value: number }; side?: THREE.Side; peek?: boolean },
): THREE.MeshPhysicalMaterial | THREE.MeshStandardMaterial {
  const coat = o.clearcoat && kind !== 'part';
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
  const defines = `${kind === 'pcb' ? '#define PCB\n' : ''}${kind === 'robot' ? '#define ROBOT\n' : ''}`;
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
    }
    s.vertexShader = defines + s.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT_PARS}`)
      .replace('#include <fog_vertex>', `#include <fog_vertex>\n${VERT_MAIN}`);
    s.fragmentShader = defines + s.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAG_PARS}${kind === 'pcb' ? 'uniform mat4 uZone;' : ''}${o.peek ? GLSL_PEEK : ''}`)
      .replace('#include <map_fragment>', (o.peek ? PEEK : '') + (kind === 'pcb' ? EVAL_PCB : EVAL_PART) + FILM)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = sRough;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = sMetal;')
      .replace('#include <normal_fragment_maps>', kind === 'pcb' ? NORMAL_PCB : NORMAL_PART)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += sEmit;')
      .replace(
        '#include <lights_physical_fragment>',
        `#include <lights_physical_fragment>
        #ifdef USE_CLEARCOAT
          material.clearcoat *= ${kind === 'pcb' ? 'sCoat' : 'vCol.a'} * (1.0 - film.x);
        #endif`,
      )
      .replace('#include <lights_fragment_end>', GLOW_MAIN)
      .replace('#include <aomap_fragment>', AO_MAIN)
      .replace('#include <opaque_fragment>', '#include <opaque_fragment>\n  gl_FragColor.rgb = min(gl_FragColor.rgb, vec3(26.0));');
  };
  mat.customProgramCacheKey = () => `sk-${kind}-${coat ? 1 : 0}-${o.transparent ? 1 : 0}-${o.peek ? 1 : 0}`;
  return mat;
}
