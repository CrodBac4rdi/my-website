import * as THREE from 'three';
import type { Quality } from '../config/quality';
import { GLSL_POWER, GLSL_UTIL, GLSL_WATER } from './glsl';
import type { Shared } from './shared';

/**
 * Was das Wasser aus dem Sonnenlicht macht, von der Sonne aus gesehen: helle Brennlinien und sattes Petrol statt eines
 * schwarzen Schattens. Gleicher Ausschnitt wie die Schattenkarte. Alles ist mit der Deckung vorgewichtet, damit sich die
 * Karte verkleinern und weichzeichnen lässt: R heller Kern, G Petrol, B Deckung, A Deckung × Tiefe.
 * Gelesen wird sie mit `waterLight` aus render/glsl.ts.
 */
export class WaterLight {
  /** Nur das Wasser, eigene Szene ohne Licht */
  readonly scene = new THREE.Scene();
  private readonly pairs: { from: THREE.Mesh; proxy: THREE.Mesh; mat: THREE.ShaderMaterial }[] = [];
  private map: THREE.WebGLRenderTarget | null = null;
  private readonly size: number;
  private readonly before = new THREE.Color();

  constructor(private readonly shared: Shared, q: Quality) {
    this.size = q.name === 'high' ? 1024 : q.name === 'mid' ? 768 : 512;
    this.scene.matrixWorldAutoUpdate = false;
  }

  /** `mesh` = Rohre und Behälter aus build/waterMesh.ts, `shared` = Werte dieses PCs */
  add(mesh: THREE.Mesh, shared: Shared) {
    const mat = tintMaterial(shared), proxy = new THREE.Mesh(mesh.geometry, mat);
    proxy.matrixAutoUpdate = proxy.matrixWorldAutoUpdate = false;
    proxy.matrixWorld = mesh.matrixWorld;
    this.scene.add(proxy);
    this.pairs.push({ from: mesh, proxy, mat });
  }

  remove(mesh: THREE.Mesh) {
    const i = this.pairs.findIndex((p) => p.from === mesh);
    if (i < 0) return;
    this.pairs[i].proxy.removeFromParent();
    this.pairs[i].mat.dispose();
    this.pairs.splice(i, 1);
  }

  /** Nur zusammen mit einer neuen Schattenkarte aufrufen: Beide benutzen dieselbe Matrix. `half`, `depth` = Lichtraum in cm */
  render(r: THREE.WebGLRenderer, sun: THREE.Camera, half: number, depth: number) {
    let any = false;
    for (const { from, proxy } of this.pairs) {
      proxy.visible = from.visible;
      for (let o = from.parent; o; o = o.parent) proxy.visible &&= o.visible;
      if (proxy.visible) from.updateWorldMatrix(true, false);
      any ||= proxy.visible;
    }
    const par = this.shared.uWetPar.value;
    par.set(any ? 1 : 0, this.size / (half * 2), depth, Math.max(0, Math.log2((this.size / (half * 2)) * 0.05)));
    if (!any) return;
    this.map ??= new THREE.WebGLRenderTarget(this.size, this.size, {
      type: THREE.HalfFloatType, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, depthBuffer: true,
    });
    this.shared.uWet.value = this.map.texture;
    const old = r.getRenderTarget(), alpha = r.getClearAlpha(), shadows = r.shadowMap.autoUpdate;
    r.getClearColor(this.before);
    r.shadowMap.autoUpdate = false;
    r.setRenderTarget(this.map);
    r.setClearColor(0x000000, 0);
    r.clear();
    r.render(this.scene, sun);
    r.setClearColor(this.before, alpha);
    r.setRenderTarget(old);
    r.shadowMap.autoUpdate = shadows;
  }

  dispose() {
    for (const p of this.pairs) p.mat.dispose();
    this.map?.dispose();
  }
}

function tintMaterial(shared: Shared) {
  // Die Karte selbst darf hier nicht gelesen werden
  const uniforms = Object.fromEntries(Object.entries(shared).filter(([k]) => k !== 'uWet')) as unknown as Record<string, THREE.IUniform>;
  return new THREE.ShaderMaterial({
    uniforms, blending: THREE.NoBlending,
    vertexShader: /* glsl */ `
      attribute vec4 aRun; attribute vec3 aAxis; attribute vec3 aSide;
      varying vec3 vP; varying vec3 vN; varying vec4 vRun; varying vec3 vAxis; varying vec3 vSide;
      void main(){
        vP = position; vN = normal; vRun = aRun; vAxis = aAxis; vSide = aSide;
        gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vP; varying vec3 vN; varying vec4 vRun; varying vec3 vAxis; varying vec3 vSide;
      uniform float uTime; uniform float uWipe; uniform vec3 uKeyDir; uniform mat4 uHome; uniform float uPool; uniform sampler2D uFelt;
      ${GLSL_UTIL}${GLSL_POWER}${GLSL_WATER}
      // Lichtnetz wie am Boden eines Schwimmbeckens
      float web(vec2 p, float t){
        float a = texture2D(uFelt, p * 0.11 + vec2(t * 0.013, t * 0.021)).a, b = texture2D(uFelt, p * 0.16 - vec2(t * 0.019, t * 0.011) + 0.4).a;
        float w = 1.0 - abs(a - b) * 5.5;
        return w > 0.0 ? w * w * w : 0.0;
      }
      void main(){
        vec3 N = normalize(vN), L = mat3(uHome) * uKeyDir;
        vec4 fl = uFlow[int(vRun.y + 0.5)];
        bool old = vP.x < uWipe;
        if (old) fl = vec4(-1.0, fl.y, 1.0, 0.0);
        float core, deep, cover;
        if (vRun.z < 0.5) {
          float ro = length(vAxis), ri = length(vSide);
          vec3 D = vAxis / ro, A = vSide / ri, B = cross(D, A);
          vec2 l = normalize(vec2(dot(L, A), dot(L, B)));
          float h = dot(vec2(dot(N, A), dot(N, B)), vec2(-l.y, l.x)), s = vRun.x, edge = smoothstep(0.6, 1.0, abs(h));
          float fill = smoothstep(-0.15, 0.15, fl.x - s), dust = fl.z * (1.0 - smoothstep(-0.6, 1.6, fl.x - s));
          float n = waterStreaks(vec2(h * ri, 0.3), s, fl.w, 1.0), w = texture2D(uFelt, vec2((s - fl.w * 1.1) * 0.085, 0.37)).a - 0.5;
          float a = (h - w * 0.8) / 0.13, b = (h + w * 1.2 + 0.12) / 0.075, net = web(vec2(h * ri * 1.5, s * 0.7 - fl.w * 0.75), uTime);
          core = fill * ((exp(-a * a) * 2.6 + exp(-b * b) * 1.6) * (0.3 + 1.2 * n) + net * 1.1 * (1.0 - edge));
          deep = fill * (1.0 - 0.8 * edge) * (0.8 - 0.45 * n);
          cover = mix(mix(mix(0.14, 0.6, edge), 0.92, dust), 1.0, fill);
        } else {
          bool pool = vRun.z > 1.5;
          float ri = vSide.x, dust = old ? 1.0 : uVeil[int(vRun.w + 0.5)], y = vP.y - vAxis.y;
          vec2 l = normalize(L.xz);
          float h = dot(N.xz, vec2(-l.y, l.x));
          // Je höher das Licht eintritt, desto weiter hinten landet es: erst laufen die Strahlen zusammen, dann wieder auseinander
          float d = vP.y * length(L.xz) / L.y - ri * sqrt(max(1.0 - h * h, 0.0)), wide = ri * abs(1.0 - d / 5.2) + 0.16, u = abs(h) * ri / wide;
          float in_ = smoothstep(1.0, 0.82, u), net = web(vec2(h * ri, y) + 3.0, uTime);
          float wet = pool ? smoothstep(0.05, -0.05, vP.y - uPool) : step(0.01, fl.x);
          core = wet * (pool ? in_ * (min(ri / wide, 3.6) * 0.36 + 0.7 * smoothstep(0.55, 0.95, u)) * (0.35 + 2.2 * net) : 0.25);
          deep = wet * (pool ? 0.62 - 0.3 * in_ : 0.6);
          cover = mix(mix(0.14, 1.0, wet), 1.0, dust * 0.55);
          core *= 1.0 - 0.6 * dust;
          deep *= 1.0 - 0.6 * dust;
        }
        gl_FragColor = vec4(core, deep, cover, cover * gl_FragCoord.z);
      }`,
  });
}
