import * as THREE from 'three';
import type { Quality } from '../config/quality';
import { makeRng, smoothstep } from '../core/math';
import { GLSL_AO, GLSL_DUST, GLSL_LIGHT, GLSL_PEEK, GLSL_THIN, GLSL_UTIL } from '../render/glsl';
import type { Shared } from '../render/shared';
import type { DustField } from './dustField';

export const STRAND_FLY = 0.42;
/** So weit reichen Fasern in den Staubwall links und hinten (cm) */
const OUT = 2.8;

/** Beleuchtung für dünne Fasern: Licht streift quer zur Faser und scheint von hinten durch. */
export const GLSL_FIBER_LIGHT = /* glsl */ `
vec3 fiberLight(vec3 w, vec3 T, vec3 V, float sh, float ao){
  float tl = dot(T, uKeyDir);
  float s = sqrt(max(0.0, 1.0 - tl * tl));
  float back = pow(clamp(dot(-V, uKeyDir), 0.0, 1.0), 4.0);
  vec3 H = normalize(uKeyDir + V);
  float th = dot(T, H);
  float spec = pow(max(0.0, 1.0 - th * th), 24.0) * 0.35;
  return uKeyCol * sh * (s * 0.62 + back * 2.2 + spec) + envDiffuse(vec3(0.0, 1.0, 0.0)) * ao + glowLight(w, vec3(0.0, 1.0, 0.0), 0.9);
}
`;

/**
 * Einzelne Haare und Textilfasern, die sich über Staub und Bauteile legen.
 * Trifft der Sog eine Faser, wird sie der Länge nach in die Düse gezogen.
 */
export class Strands {
  readonly mesh: THREE.Mesh;
  private readonly look: THREE.InstancedBufferAttribute;
  private readonly probes: Float32Array;
  private readonly gone: Uint8Array;
  private readonly grid = new Map<number, number[]>();
  private readonly count: number;

  constructor(shared: Shared, dust: DustField, q: Quality, seed: number) {
    const rng = makeRng(seed), count = q.strands, SEGS = q.strandSegments;
    const f = dust.field;
    const r = f.rect;
    const root: number[] = [];
    const shape: number[] = [];
    const look: number[] = [];
    const probes: number[] = [];
    let tries = 0;
    while (root.length / 4 < count && tries++ < count * 14) {
      const x = rng.range(r.x0 - OUT, r.x1 - 0.1), z = rng.range(r.z0 - OUT, r.z1 - 0.1);
      const m = x < r.x0 || z < r.z0 ? 0.8 : dust.massAt(x, z);
      if (rng() > smoothstep(0.08, 0.6, m)) continue;
      const long = rng.chance(0.03);
      let len = long ? rng.range(1.4, 3.0) : rng.range(0.16, 0.85) * (rng.chance(0.3) ? 1.5 : 1);
      const phi = rng() * Math.PI * 2;
      const curv = rng.range(-1, 1) * (long ? 1.1 : 3.4) / Math.max(0.35, len);
      const h0 = f.at(x, z);
      const pt = (t: number): [number, number] => {
        const s = t * len;
        return Math.abs(curv) > 0.02
          ? [x + (Math.sin(phi + curv * s) - Math.sin(phi)) / curv, z + (Math.cos(phi) - Math.cos(phi + curv * s)) / curv]
          : [x + Math.cos(phi) * s, z + Math.sin(phi) * s];
      };
      // nicht frei über hohe Kanten spannen
      let ok = true;
      for (let i = 1; i <= 6; i++) {
        const [px, pz] = pt(i / 6);
        if (px < r.x0 - OUT || pz < r.z0 - OUT || px > r.x1 - 0.05 || pz > r.z1 - 0.05 || Math.abs(f.at(px, pz) - h0) > 0.35) {
          if (i > 2) len *= (i - 1) / 6;
          else ok = false;
          break;
        }
      }
      if (!ok) continue;
      root.push(x, z, phi, len);
      shape.push(curv, rng.range(0.01, 0.05) + (rng.chance(0.25) ? rng.range(0.03, 0.14) : 0), rng.range(0, 6.28), rng.range(0.0011, 0.0025) * (long ? 1.4 : 1));
      // Farbe: 0..1 = grau/beige, 2 = dunkles Haar, 3 = blau, 4 = rot, 5 = weiß
      const c = rng();
      const hue = long ? (rng.chance(0.65) ? 2 : 5) : c < 0.8 ? rng() * 0.99 : c < 0.9 ? 2 : c < 0.94 ? 3 : c < 0.965 ? 4 : 5;
      look.push(hue, rng(), 0, 0);
      const i = root.length / 4 - 1;
      for (const t of [0.12, 0.5, 0.88]) {
        const [px, pz] = pt(t);
        probes.push(px, pz);
        this.cellOf(px, pz).push(i);
      }
    }
    this.count = root.length / 4;
    this.probes = new Float32Array(probes);
    this.gone = new Uint8Array(this.count);

    const g = new THREE.InstancedBufferGeometry();
    const p: number[] = [];
    const ix: number[] = [];
    for (let i = 0; i <= SEGS; i++) p.push(i / SEGS, -1, 0, i / SEGS, 1, 0);
    for (let i = 0; i < SEGS; i++) ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setIndex(ix);
    g.setAttribute('aRoot', new THREE.InstancedBufferAttribute(new Float32Array(root), 4));
    g.setAttribute('aShape', new THREE.InstancedBufferAttribute(new Float32Array(shape), 4));
    this.look = new THREE.InstancedBufferAttribute(new Float32Array(look), 4);
    this.look.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aLook', this.look);
    g.instanceCount = this.count;

    const mat = new THREE.ShaderMaterial({
      uniforms: shared as unknown as Record<string, THREE.IUniform>,
      vertexShader: /* glsl */ `
        attribute vec4 aRoot; attribute vec4 aShape; attribute vec4 aLook;
        uniform float uTime; uniform float uPx;
        varying vec3 vCol; varying float vCov;
        ${GLSL_UTIL}${GLSL_DUST}${GLSL_AO}${GLSL_LIGHT}${GLSL_FIBER_LIGHT}${GLSL_PEEK}
        vec3 curve(float t){
          float s = t * aRoot.w, k = aShape.x, a = aRoot.z;
          vec2 p = abs(k) > 0.02 ? aRoot.xy + vec2(sin(a + k * s) - sin(a), cos(a) - cos(a + k * s)) / k : aRoot.xy + vec2(cos(a), sin(a)) * s;
          float an = a + k * s;
          p += vec2(-sin(an), cos(an)) * sin(t * 8.0 + aShape.z) * 0.022 * min(1.0, aRoot.w);
          vec3 st = dustState(p);
          float y = st.z + dustDepth(st, p) * 0.86 + 0.006 + aShape.y * sin(3.14159 * t) + 0.008 * sin(t * 13.0 + aShape.z * 2.0);
          // Sog biegt lose Fasern
          vec2 d = uNoz.xz - p; float dl = length(d) + 1e-3;
          float pull = uNoz.w * smoothstep(uNozR * 3.4, uNozR * 0.6, dl);
          float fl = sin(uTime * 41.0 + aShape.z * 9.0 + t * 7.0);
          p += d / dl * pull * t * (0.10 + 0.05 * fl);
          y += pull * t * (0.05 + 0.03 * fl);
          return vec3(p.x, y, p.y);
        }
        void main(){
          float t = position.x;
          vec3 a = curve(t), b = curve(t + (t < 0.9 ? 0.06 : -0.06));
          vec3 T = normalize(b - a) * (t < 0.9 ? 1.0 : -1.0);
          float w0 = aShape.w * (0.55 + 0.45 * sin(3.14159 * clamp(t, 0.06, 0.94)));
          float gone = 0.0;
          if (aLook.z > 0.0 && aRoot.x > uWipe) {
            float k = (uTime - aLook.z) / ${STRAND_FLY.toFixed(2)};
            float near = aLook.w > 0.5 ? 1.0 - t : t;
            float e = smoothstep(0.0, 1.0, k * 1.7 - near * 0.7);
            vec3 n = uNoz.xyz;
            float an = uTime * 38.0 + t * 7.0 + aLook.y * 6.28;
            a = mix(a, n, e) + vec3(cos(an), 0.35, sin(an)) * 0.05 * sin(3.14159 * e);
            T = normalize(mix(T, normalize(n - a + 1e-3), e * 0.9));
            gone = step(1.0, k);
          }
          vec4 w = modelMatrix * vec4(a, 1.0);
          vec3 V = normalize(cameraPosition - w.xyz);
          vec3 S = normalize(cross(mat3(modelMatrix) * T, V));
          float px = distance(cameraPosition, w.xyz) * uPx;
          float hw = max(w0, px * 0.62);
          vCov = clamp(w0 / hw, 0.0, 1.0) * (1.0 - gone);
          if (uPeekA.w > 0.0 && a.y > 0.3) { vec2 hole = peek(w.xyz); vCov *= max(hole.x, hole.y); }
          w.xyz += S * position.y * hw * (1.0 - gone);
          float h = aLook.x;
          vec3 alb = h < 1.0 ? mix(vec3(0.17, 0.16, 0.15), vec3(0.40, 0.365, 0.325), h)
                   : h < 2.5 ? vec3(0.030, 0.022, 0.016)
                   : h < 3.5 ? vec3(0.05, 0.10, 0.26)
                   : h < 4.5 ? vec3(0.26, 0.045, 0.04) : vec3(0.52, 0.50, 0.47);
          float sh = keyShadow1(w.xyz);
          vCol = alb * fiberLight(w.xyz, T, V, sh, skyAt(a));
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vCol; varying float vCov;
        ${GLSL_THIN}
        void main(){ float a = smoothstep(0.0, 0.9, vCov); thin(a); gl_FragColor = vec4(min(vCol, vec3(16.0)), a); }`,
      side: THREE.DoubleSide,
      alphaToCoverage: true,
    });
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    this.mesh.name = 'Fasern';
  }

  private key(x: number, z: number) {
    return Math.floor(x * 2 + 400) * 1000 + Math.floor(z * 2 + 400);
  }

  private cellOf(x: number, z: number) {
    const k = this.key(x, z);
    let c = this.grid.get(k);
    if (!c) this.grid.set(k, (c = []));
    return c;
  }

  /** Löst Fasern im Sog. Gibt die Anzahl zurück. */
  suck(x: number, z: number, radius: number, time: number): number {
    let n = 0;
    const R = radius * 1.05;
    for (let gx = -1; gx <= 1; gx++)
      for (let gz = -1; gz <= 1; gz++) {
        const c = this.grid.get(this.key(x + gx * 0.5, z + gz * 0.5));
        if (!c) continue;
        for (const i of c) {
          if (this.gone[i]) continue;
          for (let p = 0; p < 3; p++) {
            const dx = this.probes[i * 6 + p * 2] - x, dz = this.probes[i * 6 + p * 2 + 1] - z;
            if (dx * dx + dz * dz > R * R) continue;
            this.gone[i] = 1;
            this.look.setZ(i, Math.max(0.001, time));
            this.look.setW(i, p === 2 ? 1 : 0);
            this.look.addUpdateRange(i * 4, 4);
            n++;
            break;
          }
        }
      }
    if (n) this.look.needsUpdate = true;
    return n;
  }

  /** Nach dem Hochladen aufrufen, damit die Bereiche nicht anwachsen. */
  afterRender() {
    if (this.look.updateRanges.length > 64) this.look.clearUpdateRanges();
  }

  /** Alle Fasern in einem Kreis entfernen (Lüfter schleudert sie weg). */
  clearCircle(x: number, z: number, r: number, time: number) {
    for (let i = 0; i < this.count; i++) {
      if (this.gone[i]) continue;
      const dx = this.probes[i * 6 + 2] - x, dz = this.probes[i * 6 + 3] - z;
      if (dx * dx + dz * dz < r * r) {
        this.gone[i] = 1;
        this.look.setZ(i, Math.max(0.001, time - 10));
      }
    }
    this.look.clearUpdateRanges();
    this.look.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
