import * as THREE from 'three';
import { makeRng } from '../core/math';
import { GLSL_AO, GLSL_DUST, GLSL_LIGHT, GLSL_ROOM, GLSL_SINK, GLSL_SPACE, GLSL_UTIL } from '../render/glsl';
import type { Shared } from '../render/shared';

/** Vier Flusen als Textur, gezeichnet aus Fasern. */
export function makeTuftTexture(size: number): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const rng = makeRng(8);
  const h = size / 2;
  g.lineCap = 'round';
  for (let v = 0; v < 4; v++) {
    const ox = (v % 2) * h + h / 2, oy = Math.floor(v / 2) * h + h / 2;
    g.save();
    g.beginPath();
    g.rect(ox - h / 2 + 2, oy - h / 2 + 2, h - 4, h - 4);
    g.clip();
    const n = 90 + v * 25;
    for (let i = 0; i < n; i++) {
      const t = i / n;
      const a = rng() * 6.28, r = Math.sqrt(rng()) * h * 0.2;
      const x = ox + Math.cos(a) * r * (v === 1 ? 1.4 : 1), y = oy + Math.sin(a) * r * (v === 2 ? 0.6 : 1);
      const L = rng.range(0.1, 0.34) * h, b = rng() * 6.28, k = rng.range(-1.6, 1.6);
      const s = Math.round(90 + 120 * t + rng.range(-25, 25));
      g.strokeStyle = `rgba(${s},${s},${s},0.95)`;
      g.lineWidth = rng.range(0.006, 0.016) * h;
      g.beginPath();
      g.moveTo(x, y);
      g.bezierCurveTo(x + Math.cos(b) * L * 0.4, y + Math.sin(b) * L * 0.4, x + Math.cos(b + k) * L * 0.8, y + Math.sin(b + k) * L * 0.8, x + Math.cos(b + 2 * k) * L, y + Math.sin(b + 2 * k) * L);
      g.stroke();
    }
    g.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

/** Fliegende Flusen: vom Boden in die Düse oder vom Lüfter weggeschleudert. */
export class Tufts {
  readonly mesh: THREE.Mesh;
  private readonly from: THREE.InstancedBufferAttribute;
  private readonly to: THREE.InstancedBufferAttribute;
  private readonly time: THREE.InstancedBufferAttribute;
  private next = 0;
  private readonly rng = makeRng(99);
  readonly tex: THREE.Texture;

  constructor(shared: Shared, readonly count: number) {
    this.tex = makeTuftTexture(512);
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const attr = () => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4);
      a.setUsage(THREE.DynamicDrawUsage);
      return a;
    };
    this.from = attr();
    this.to = attr();
    this.time = attr();
    for (let i = 0; i < count; i++) this.time.setXYZW(i, -100, 1, 0, 0);
    g.setAttribute('aFrom', this.from);
    g.setAttribute('aTo', this.to);
    g.setAttribute('aTime', this.time);
    g.instanceCount = count;
    const mat = new THREE.ShaderMaterial({
      uniforms: { ...(shared as unknown as Record<string, THREE.IUniform>), uTuft: { value: this.tex } },
      vertexShader: /* glsl */ `
        attribute vec4 aFrom; attribute vec4 aTo; attribute vec4 aTime;
        uniform float uTime;
        varying vec2 vUv; varying vec3 vCol; varying float vGone;
        ${GLSL_UTIL}${GLSL_SPACE}${GLSL_DUST}${GLSL_AO}${GLSL_LIGHT}${GLSL_ROOM}${GLSL_SINK}
        void main(){
          float k = (uTime - aTime.x) / aTime.y;
          vGone = (k < 0.0 || k >= 1.0) ? 1.0 : 0.0;
          float seed = aTo.w;
          vec3 p; float size = aTime.z;
          if (aFrom.w < 0.5) { // in die Düse
            float e = k * k * (1.7 - 0.7 * k);
            vec3 n = uSink[int(aTime.w + 0.5)];
            p = mix(aFrom.xyz, n, e);
            float an = seed * 6.28 + k * 9.0;
            p += vec3(cos(an), 0.0, sin(an)) * 0.11 * sin(3.14159 * e);
            // hebt sich erst aus dem Filz, dann reißt der Sog sie mit
            p.y += sin(3.14159 * pow(k, 0.7)) * (0.07 + 0.2 * seed * seed);
            size *= smoothstep(0.0, 0.16, k) * mix(1.0, 0.4, e * e);
          } else { // weggeschleudert, segelt aus
            float e = 1.0 - pow(1.0 - k, 2.6);
            p = mix(aFrom.xyz, aTo.xyz, e);
            p.y += sin(3.14159 * min(1.0, k * 1.1)) * 0.5 * seed;
            size *= smoothstep(1.0, 0.7, k) * smoothstep(0.0, 0.05, k);
          }
          float r = seed * 6.28 + uTime * (3.0 + seed * 9.0) * (seed > 0.5 ? 1.0 : -1.0);
          vec2 c = mat2(cos(r), sin(r), -sin(r), cos(r)) * position.xy * size;
          float v = floor(seed * 3.999);
          vUv = (position.xy * 0.5 + 0.5) * 0.5 + vec2(mod(v, 2.0), floor(v / 2.0)) * 0.5;
          vec4 w = modelMatrix * vec4(toWorld(p), 1.0);
          vec4 room = roomAt(w.xyz);
          float sh = keyShadow1(w.xyz);
          vec3 V = normalize(cameraPosition - w.xyz);
          vCol = vec3(0.32, 0.29, 0.26) * (uKeyCol * sh * (0.75 + pow(clamp(dot(-V, uKeyDir), 0.0, 1.0), 4.0) * 1.8) + envDiffuse(vec3(0,1,0)) * skyAt(p) * room.a + glowLight(w.xyz, vec3(0,1,0), 0.9) + room.rgb);
          vec4 mv = viewMatrix * w;
          mv.xy += c;
          gl_Position = vGone > 0.5 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uTuft; varying vec2 vUv; varying vec3 vCol; varying float vGone;
        void main(){
          vec4 t = texture2D(uTuft, vUv);
          if (vGone > 0.5 || t.a < 0.22) discard;
          gl_FragColor = vec4(min(vCol * (0.35 + 1.1 * t.r), vec3(16.0)), smoothstep(0.2, 0.75, t.a));
        }`,
      side: THREE.DoubleSide,
      alphaToCoverage: true,
    });
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    this.mesh.name = 'Flusen';
  }

  private put(from: THREE.Vector3Like, mode: number, to: THREE.Vector3Like, t0: number, dur: number, size: number, sink = 0) {
    const i = this.next;
    this.next = (this.next + 1) % this.count;
    this.from.setXYZW(i, from.x, from.y, from.z, mode);
    this.to.setXYZW(i, to.x, to.y, to.z, this.rng());
    this.time.setXYZW(i, t0, dur, size, sink);
    this.from.needsUpdate = this.to.needsUpdate = this.time.needsUpdate = true;
  }

  /** Fluse am Rand des Saugflecks loslassen; fliegt zum Saugmund Nummer `sink`. */
  toNozzle(x: number, y: number, z: number, time: number, size: number, sink = 0) {
    this.put({ x, y, z }, 0, { x: 0, y: 0, z: 0 }, time, this.rng.range(0.2, 0.46), size, sink);
  }

  /** Staubfontäne um einen Punkt (Lüfter läuft an). */
  burst(x: number, y: number, z: number, radius: number, time: number, n: number) {
    for (let i = 0; i < n; i++) {
      const a = this.rng() * Math.PI * 2, r = Math.sqrt(this.rng()) * radius;
      const d = radius + this.rng.range(1.2, 4.2);
      const b = a + this.rng.range(0.2, 0.9);
      this.put(
        { x: x + Math.cos(a) * r, y, z: z + Math.sin(a) * r }, 1,
        { x: x + Math.cos(b) * d, y: y + this.rng.range(0.2, 2.6), z: z + Math.sin(b) * d },
        time + this.rng() * 0.9, this.rng.range(1.0, 2.6), this.rng.range(0.04, 0.13),
      );
    }
  }

  /** Fetzen in Richtung (dx, dz) davonwehen. `size` = 1: groß genug für die Totale */
  fling(x: number, y: number, z: number, dx: number, dz: number, time: number, far = 1, size = 1) {
    const d = this.rng.range(2, 6) * far, s = this.rng();
    this.put({ x, y, z }, 1, { x: x + dx * d, y: y + this.rng.range(0.4, 2.8) * far, z: z + dz * d }, time, this.rng.range(0.9, 1.9), (0.06 + 0.24 * s * s) * size);
  }

  /** Klumpen fällt aus der Höhe auf den Punkt (Staublawine) */
  fall(x: number, y: number, z: number, height: number, time: number, size: number) {
    this.put({ x: x + this.rng.range(-1, 1), y: y + height, z: z + this.rng.range(-1, 1) }, 1, { x, y, z }, time, this.rng.range(0.5, 1.1), size);
  }

  dispose() {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.tex.dispose();
  }
}
