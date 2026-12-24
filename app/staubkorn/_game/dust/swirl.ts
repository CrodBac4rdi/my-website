import * as THREE from 'three';
import { makeRng } from '../core/math';
import { GLSL_LIGHT, GLSL_ROOM, GLSL_UTIL } from '../render/glsl';
import type { Shared } from '../render/shared';

export interface SwirlShape {
  /** Radius und Höhe unten/oben; `bend` < 1 verjüngt unten schneller */
  r0: number;
  r1: number;
  y0: number;
  y1: number;
  bend: number;
  /** Umdrehungen und Durchläufe pro Sekunde, Größe einer Fluse */
  spin: number;
  rise: number;
  size: number;
}

/** Staubwirbel hinter Glas: im Trichter nach oben, im Tank als Zyklon nach unten. */
export class Swirl {
  readonly mesh: THREE.Mesh;
  /** 0 = nichts, 1 = dichter Wirbel */
  readonly flow = { value: 0 };
  /** Untere Grenze (Füllstand im Tank) */
  readonly floor: { value: number };

  constructor(shared: Shared, tuft: THREE.Texture, count: number, s: SwirlShape, seed: number) {
    const rng = makeRng(seed);
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const seeds = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) seeds.set([rng(), rng(), rng(), (i + 0.5) / count], i * 4);
    g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4));
    g.instanceCount = count;
    this.floor = { value: s.y0 };
    const m = new THREE.ShaderMaterial({
      uniforms: {
        ...(shared as unknown as Record<string, THREE.IUniform>), uTuft: { value: tuft }, uFlow: this.flow, uFloor: this.floor,
        uS: { value: new THREE.Vector4(s.r0, s.r1, s.y0, s.y1) }, uK: { value: new THREE.Vector4(s.bend, s.spin * 6.2831853, s.rise, s.size) },
      },
      vertexShader: /* glsl */ `
        attribute vec4 aSeed; uniform vec4 uS, uK; uniform float uTime, uFlow, uFloor;
        varying vec2 vUv; varying vec3 vCol; varying float vA;
        ${GLSL_UTIL}${GLSL_LIGHT}${GLSL_ROOM}
        void main(){
          vec4 room;
          float h = fract(aSeed.x + uTime * uK.z * (0.7 + 0.6 * aSeed.y));
          float y = mix(max(uS.z, uFloor), uS.w, h);
          float k = clamp((y - uS.z) / (uS.w - uS.z), 0.0, 1.0);
          float r = mix(uS.x, uS.y, pow(k, uK.x)) * (0.45 + 0.5 * aSeed.z);
          float a = aSeed.y * 6.2831853 + uTime * uK.y * (0.75 + 0.5 * aSeed.z);
          vec4 w = modelMatrix * vec4(cos(a) * r, y, sin(a) * r, 1.0);
          float on = step(aSeed.w, uFlow);
          vA = on * smoothstep(0.0, 0.12, h) * smoothstep(1.0, 0.85, h);
          float b = aSeed.z * 6.28 + uTime * 9.0;
          float size = uK.w * (0.55 + 0.9 * aSeed.y);
          vec2 c = mat2(cos(b), sin(b), -sin(b), cos(b)) * position.xy * size;
          float v = floor(aSeed.z * 3.999);
          vUv = (position.xy * 0.5 + 0.5) * 0.5 + vec2(mod(v, 2.0), floor(v / 2.0)) * 0.5;
          float sh = keyShadow1(w.xyz);
          room = roomAt(w.xyz);
          vCol = vec3(0.30, 0.27, 0.24) * (uKeyCol * (0.2 + 0.8 * sh) * 0.7 + envDiffuse(vec3(0.0, 1.0, 0.0)) * 1.2 * room.a + glowLight(w.xyz, vec3(0.0, -1.0, 0.0), 1.0) * 0.45 + room.rgb);
          vec4 mv = viewMatrix * w;
          mv.xy += c;
          gl_Position = vA < 0.01 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uTuft; varying vec2 vUv; varying vec3 vCol; varying float vA;
        void main(){
          vec4 t = texture2D(uTuft, vUv);
          if (t.a * vA < 0.2) discard;
          gl_FragColor = vec4(min(vCol * (0.35 + 1.1 * t.r), vec3(16.0)), smoothstep(0.15, 0.7, t.a * vA));
        }`,
      side: THREE.DoubleSide,
      alphaToCoverage: true,
    });
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    this.mesh.name = 'Wirbel';
  }

  dispose() {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
