import * as THREE from 'three';
import { makeRng } from '../core/math';
import { GLSL_LIGHT, GLSL_ROOM, GLSL_UTIL } from '../render/glsl';
import type { Shared } from '../render/shared';

export interface Puff {
  /** Welt */
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** Lebensdauer in s und Verzögerung bis zum Start */
  life: number;
  wait?: number;
  size: number;
  /** Endgröße als Vielfaches */
  grow?: number;
  /** Luftwiderstand 1/s und Schwerkraft cm/s² */
  drag?: number;
  fall?: number;
  /** 0 = Staubwolke, 1 = Druckluft, 2 = Rauch, 3 = Funke, 4 = Glitzern, 5 = Wassertropfen */
  kind: 0 | 1 | 2 | 3 | 4 | 5;
}

/**
 * Kurzlebige Wölkchen und Funken. Bahn und Alter rechnet die Grafikkarte aus Startwerten,
 * die CPU schreibt nur beim Losschicken.
 */
export class Puffs {
  readonly mesh: THREE.Mesh;
  private readonly at: THREE.InstancedBufferAttribute;
  private readonly speed: THREE.InstancedBufferAttribute;
  private readonly form: THREE.InstancedBufferAttribute;
  private readonly more: THREE.InstancedBufferAttribute;
  private readonly rng = makeRng(61);
  private next = 0;
  /** bis zu dieser Spielzeit ist noch etwas unterwegs */
  private until = -1;

  constructor(shared: Shared, readonly count: number) {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const attr = (n: number) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(count * n), n);
      a.setUsage(THREE.DynamicDrawUsage);
      return a;
    };
    this.at = attr(4);
    this.speed = attr(4);
    this.form = attr(4);
    this.more = attr(3);
    for (let i = 0; i < count; i++) this.at.setW(i, -100);
    g.setAttribute('aAt', this.at);
    g.setAttribute('aSpeed', this.speed);
    g.setAttribute('aForm', this.form);
    g.setAttribute('aMore', this.more);
    g.instanceCount = count;
    const m = new THREE.ShaderMaterial({
      uniforms: shared as unknown as Record<string, THREE.IUniform>,
      vertexShader: /* glsl */ `
        attribute vec4 aAt; attribute vec4 aSpeed; attribute vec4 aForm; attribute vec3 aMore;
        uniform float uTime;
        varying vec2 vQ; varying vec4 vCol; varying float vKind; varying float vSeed;
        ${GLSL_UTIL}${GLSL_LIGHT}${GLSL_ROOM}
        void main(){
          float age = uTime - aAt.w, k = age / aSpeed.w;
          if (k <= 0.0 || k >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
          float drag = aForm.z, kind = aMore.x, seed = aMore.y;
          float way = drag > 0.01 ? (1.0 - exp(-drag * age)) / drag : age;
          vec3 v = aSpeed.xyz * exp(-drag * age); v.y -= aForm.w * age;
          vec3 p = aAt.xyz + aSpeed.xyz * way; p.y -= 0.5 * aForm.w * age * age;
          if (kind < 2.5) p += vec3(sin(seed * 40.0 + age * 2.1), cos(seed * 70.0 + age * 1.7), sin(seed * 90.0 + age * 1.9)) * aForm.x * 0.35 * k;
          p.y = max(p.y, aMore.z);
          float size = aForm.x * mix(1.0, aForm.y, 1.0 - (1.0 - k) * (1.0 - k));
          vec4 mv = viewMatrix * vec4(p, 1.0);
          vec2 q = position.xy;
          vQ = q; vKind = kind; vSeed = seed;
          if (kind > 2.5 && kind < 3.5) {
            // Funke: Strich in Flugrichtung
            vec2 d = (viewMatrix * vec4(v, 0.0)).xy; float l = length(d);
            d = l > 1e-3 ? d / l : vec2(0.0, 1.0);
            q = d * q.y * (size + l * 0.012) + vec2(-d.y, d.x) * q.x * size * 0.34;
          } else if (kind > 4.5) {
            // Tropfen: Kugel, im Flug etwas gestreckt
            vec2 d = (viewMatrix * vec4(v, 0.0)).xy; float l = length(d), s = min(l * 0.012, 0.35);
            d = l > 1e-3 ? d / l : vec2(0.0, 1.0);
            q = (q + d * dot(q, d) * s) * size;
          } else {
            float r = seed * 6.28 + age * (seed - 0.5) * 1.4;
            q = mat2(cos(r), sin(r), -sin(r), cos(r)) * q * size;
          }
          mv.xy += q;
          gl_Position = projectionMatrix * mv;
          float fade = smoothstep(0.0, 0.10, k) * (1.0 - k) * (1.0 - k * 0.4);
          if (kind > 4.5) {
            vec4 room = roomAt(p);
            vCol = vec4(envDiffuse(vec3(0.0, 1.0, 0.0)) * room.a + room.rgb + glowLight(p, vec3(0.0, 1.0, 0.0), 0.9), keyShadow1(p));
          } else if (kind > 2.5) {
            vec3 hot = kind < 3.5 ? mix(vec3(9.0, 13.0, 20.0), vec3(14.0, 5.5, 1.2), smoothstep(0.0, 0.5, k)) : vec3(9.0, 7.6, 4.6) * (0.5 + 0.5 * sin(age * 20.0 + seed * 30.0));
            vCol = vec4(hot * (1.0 - k), 0.0);
          } else {
            vec4 room = roomAt(p);
            vec3 V = normalize(cameraPosition - p);
            float back = pow(clamp(dot(-V, uKeyDir), 0.0, 1.0), 3.0);
            vec3 L = uKeyCol * keyShadow1(p) * (0.42 + back * 1.2) + envDiffuse(vec3(0.0, 1.0, 0.0)) * room.a + glowLight(p, vec3(0.0, 1.0, 0.0), 0.9) + room.rgb;
            vec3 alb = kind < 0.5 ? vec3(0.36, 0.33, 0.30) : kind < 1.5 ? vec3(0.62, 0.66, 0.70) : vec3(0.50, 0.47, 0.45);
            float a = kind < 0.5 ? 0.42 : kind < 1.5 ? 0.20 : 0.5;
            vCol = vec4(alb * L, fade * a);
          }
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uFelt; uniform vec3 uKeyDir; uniform vec3 uKeyCol;
        varying vec2 vQ; varying vec4 vCol; varying float vKind; varying float vSeed;
        void main(){
          float r = length(vQ);
          if (r > 1.0) discard;
          if (vKind > 4.5) {
            // Eine Kugel aus Wasser: Glanzpunkt zur Sonne hin, gegenüber sammelt sich ihr Licht, der Rand ist dunkel
            vec3 n = vec3(vQ, sqrt(1.0 - r * r)), l = (viewMatrix * vec4(uKeyDir, 0.0)).xyz;
            float back = pow(clamp(dot(normalize(vec3(-l.xy, 0.55)), n), 0.0, 1.0), 5.0), rim = smoothstep(0.45, 0.98, r);
            vec3 c = vec3(0.10, 0.42, 0.40) * vCol.rgb * (1.0 - 0.6 * rim) + uKeyCol * vCol.a * (vec3(0.16, 0.62, 0.58) * back + 7.0 * pow(clamp(dot(n, normalize(l + vec3(0.0, 0.0, 1.0))), 0.0, 1.0), 260.0));
            float a = (0.5 + 0.4 * rim) * smoothstep(1.0, 0.9, r);
            gl_FragColor = vec4(min(c, vec3(14.0)) * smoothstep(1.0, 0.9, r), a);
            return;
          }
          if (vKind > 2.5) {
            float a = vKind < 3.5 ? (1.0 - r) * (1.0 - r) : pow(max(0.0, 1.0 - abs(vQ.x) * 5.0), 2.0) * (1.0 - r) + pow(max(0.0, 1.0 - abs(vQ.y) * 5.0), 2.0) * (1.0 - r);
            gl_FragColor = vec4(vCol.rgb * a, 0.0);
            return;
          }
          // Schwaden statt Kreise: grobes Filzrauschen frisst den Rand an
          float n = texture2D(uFelt, vQ * 0.11 + vSeed).a * 0.6 + texture2D(uFelt, vQ * 0.27 - vSeed).a * 0.4;
          float a = smoothstep(1.0, 0.15, r + (n - 0.5) * 0.9) * vCol.a;
          gl_FragColor = vec4(min(vCol.rgb, vec3(12.0)) * a, a);
        }`,
      transparent: true, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation,
    });
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 7;
    this.mesh.name = 'Wölkchen';
  }

  /** Nichts unterwegs: gar nicht erst zeichnen */
  idle(time: number) {
    this.mesh.visible = time < this.until;
  }

  /** `floor`: tiefer sinkt es nicht (Welt) */
  add(p: Puff, time: number, floor = -100) {
    const i = this.next;
    this.next = (i + 1) % this.count;
    const t0 = time + (p.wait ?? 0);
    this.at.setXYZW(i, p.x, p.y, p.z, t0);
    this.speed.setXYZW(i, p.vx, p.vy, p.vz, p.life);
    this.form.setXYZW(i, p.size, p.grow ?? 1, p.drag ?? 0, p.fall ?? 0);
    this.more.setXYZ(i, p.kind, this.rng(), floor);
    for (const a of [this.at, this.speed, this.form, this.more]) a.needsUpdate = true;
    this.until = Math.max(this.until, t0 + p.life);
  }

  /** Funkenregen an einer Stelle (Welt) */
  sparks(x: number, y: number, z: number, n: number, time: number, floor: number) {
    const { rng } = this;
    for (let i = 0; i < n; i++) {
      const a = rng() * Math.PI * 2, s = rng.range(2, 11);
      this.add({ kind: 3, x, y, z, vx: Math.cos(a) * s, vz: Math.sin(a) * s, vy: rng.range(4, 15), life: rng.range(0.25, 0.7), size: rng.range(0.02, 0.045), drag: 1.2, fall: 34, wait: rng() * 0.06 }, time, floor);
    }
  }

  /** Spritzer: kleine Tropfen fliegen hoch und fallen zurück (Welt) */
  splash(x: number, y: number, z: number, n: number, power: number, time: number, floor: number, wait = 0) {
    const { rng } = this;
    for (let i = 0; i < n; i++) {
      const a = rng() * Math.PI * 2, s = rng.range(0.5, 1.6) * power, up = rng.range(3, 6.5) * power, fall = 34;
      this.add({ kind: 5, x, y: y + 0.02, z, vx: Math.cos(a) * s, vz: Math.sin(a) * s, vy: up, life: (2 * up) / fall, size: rng.range(0.025, 0.055), fall, wait: wait + rng() * 0.03 }, time, floor);
    }
  }

  /** Aufgewirbelte Wolke, breitet sich flach aus (Welt) */
  cloud(x: number, y: number, z: number, r: number, n: number, time: number, floor: number) {
    const { rng } = this;
    for (let i = 0; i < n; i++) {
      const a = rng() * Math.PI * 2, s = rng.range(0.4, 1) * r * 2.4;
      this.add({ kind: 0, x: x + Math.cos(a) * r * 0.3, y: y + rng.range(0, 0.5), z: z + Math.sin(a) * r * 0.3, vx: Math.cos(a) * s, vz: Math.sin(a) * s, vy: rng.range(0.3, 2.4), life: rng.range(1.2, 3), size: rng.range(0.3, 0.75) * Math.sqrt(r), grow: 2.4, drag: 2.2, wait: rng() * 0.12 }, time, floor);
    }
  }

  dispose() {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
