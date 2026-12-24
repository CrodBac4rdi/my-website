import * as THREE from 'three';
import { BALANCE } from '../config/balance';
import type { Quality } from '../config/quality';
import { clamp, clamp01, damp, makeRng, smoothstep, type Rng } from '../core/math';
import { GLSL_AO, GLSL_DUST, GLSL_LIGHT, GLSL_ROOM, GLSL_SINK, GLSL_SPACE, GLSL_THIN, GLSL_UTIL } from '../render/glsl';
import type { Shared } from '../render/shared';
import type { Levels } from '../world/levels';
import type { Wind } from '../world/wind';
import type { DustField } from './dustField';
import { GLSL_FIBER_LIGHT } from './strands';

/** Höchstzahl gleichzeitig; verschwundene Plätze werden neu vergeben */
export const MAX_BUNNIES = 28;
const MAX = MAX_BUNNIES;
/** Unter diesem Radius (Bildpunkte) reicht jede vierte Schicht und kein Faserkranz */
const TINY = 16;

export interface Bunny {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  r: number;
  q: THREE.Quaternion;
  squash: number;
  /** 0 = frei, danach Fortschritt beim Einsaugen */
  eat: number;
  pull: number;
  alive: boolean;
  /** Sekunden seit dem Abflug beim Finale, 0 = liegt noch */
  off: number;
  /** Klemmt fest (Barriere), bis ein Stoß sie löst */
  stuck: boolean;
  /** Ertrag in mg, falls abweichend von der Größe */
  mg: number;
  /** Nummer des Saugmunds, der sie gerade frisst (0 = Spieler) */
  sink: number;
  /** Mit dem Luftstrom hereingerollt: verschwindet nach dieser Zeit wieder, 0 = bleibt */
  life: number;
}

/** Ein Saugmund: Spieler oder Helfer */
export interface Mouth {
  x: number;
  y: number;
  z: number;
  suction: number;
  /** größte Wollmaus, die hineinpasst */
  maxR: number;
}

const GLSL_BUNNY = /* glsl */ `
uniform vec4 uBPos[${MAX}];
uniform vec4 uBQuat[${MAX}];
uniform vec4 uBSt[${MAX}]; // Stauchung, Einsaugen, Seed, Zug + 2 * Saugmund
${GLSL_SINK}
float bunnyPull(int i){ return fract(uBSt[i].w * 0.5) * 2.0; }
vec3 skRot(vec4 q, vec3 v){ return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
// Punkt der Wollmaus (Einheit: Radius) auf der Karte
vec3 bunnyPoint(int i, vec3 p, out float eaten){
  vec3 w = skRot(uBQuat[i], p);
  float s = uBSt[i].x, r = uBPos[i].w;
  w.y *= s; w.xz *= inversesqrt(max(s, 0.3));
  // liegt weich auf: unten platt
  w.y = w.y < -0.55 ? -0.55 + (w.y + 0.55) * 0.3 : w.y;
  vec3 c = uBPos[i].xyz;
  vec3 sink = uSink[int(uBSt[i].w * 0.5)];
  vec3 dir = sink - c; dir /= length(dir) + 1e-3;
  float al = dot(w, dir);
  vec3 pos = c + w * r;
  float pull = bunnyPull(i);
  pos += dir * pull * r * 0.75 * smoothstep(0.0, 1.1, al) * smoothstep(0.0, 1.1, al);
  float k = uBSt[i].y;
  eaten = k <= 0.0 ? 0.0 : smoothstep(0.0, 1.0, k * 1.8 - (0.5 - 0.5 * clamp(al, -1.0, 1.0)) * 0.8);
  vec3 side = (w - dir * al) * r * 0.2;
  return mix(pos, sink + side, eaten);
}
`;

/** Wollmäuse: verfilzter Kern aus Schichten, darum lose Fasern. Rollen im Sog zur Düse. */
export class Bunnies {
  readonly group = new THREE.Group();
  readonly list: Bunny[] = [];
  private readonly uni = {
    uBPos: { value: Array.from({ length: MAX }, () => new THREE.Vector4(0, -100, 0, 0)) },
    uBQuat: { value: Array.from({ length: MAX }, () => new THREE.Vector4(0, 0, 0, 1)) },
    uBSt: { value: Array.from({ length: MAX }, () => new THREE.Vector4(1, 0, 0, 0)) },
  };
  private readonly proxies: THREE.InstancedMesh;
  /** Schichten der Wollmäuse, die gerade im Bild sind */
  private readonly shells = { geo: new THREE.InstancedBufferGeometry(), inst: new THREE.InstancedBufferAttribute(new Float32Array(0), 2), layers: 0 };
  /** Fasern dazu: je Wollmaus ein Block, `slots` nennt die Reihenfolge im Puffer */
  private readonly fuzz = { geo: new THREE.InstancedBufferGeometry(), attrs: [] as THREE.InstancedBufferAttribute[], src: [] as Float32Array[], per: 0, slots: [] as number[] };
  private seen = -1;
  private close = -1;
  private readonly frustum = new THREE.Frustum();
  private readonly ball = new THREE.Sphere();
  private readonly m = new THREE.Matrix4();
  private readonly qd = new THREE.Quaternion();
  private readonly axis = new THREE.Vector3();

  private readonly rng: Rng;

  constructor(shared: Shared, private readonly dust: DustField, private readonly levels: Levels, q: Quality, seed: number) {
    const rng = (this.rng = makeRng(seed)), SEGS = q.strandSegments, count = MAX;
    const uniforms = { ...(shared as unknown as Record<string, THREE.IUniform>), ...this.uni } as Record<string, THREE.IUniform>;
    const layers = q.name === 'low' ? 7 : q.name === 'mid' ? 9 : 13;
    const sphere = new THREE.SphereGeometry(1, q.name === 'low' ? 20 : 30, q.name === 'low' ? 14 : 20);
    const g = this.shells.geo;
    g.setAttribute('position', sphere.getAttribute('position'));
    g.setIndex(sphere.index);
    this.shells.layers = layers;
    this.shells.inst = new THREE.InstancedBufferAttribute(new Float32Array(count * layers * 2), 2).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aInst', this.shells.inst);
    g.instanceCount = 0;
    const lumps = /* glsl */ `
      float lump(vec3 p, float s){ return 0.15 * sin(p.x * 3.3 + s) + 0.13 * sin(p.y * 4.1 + s * 2.3) + 0.12 * sin(p.z * 3.7 + s * 3.1) + 0.06 * sin((p.x + p.z) * 8.0 + s * 5.0); }`;
    const shell = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: /* glsl */ `
        attribute vec2 aInst;
        varying vec3 vO; varying vec3 vW; varying vec3 vN; varying float vL; varying float vE; varying vec3 vZ; varying vec4 vRoom;
        ${GLSL_UTIL}${GLSL_SPACE}${GLSL_DUST}${GLSL_ROOM}${GLSL_BUNNY}${lumps}
        void main(){
          int i = int(aInst.x + 0.5);
          if (uBSt[i].y >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
          vec3 n = normalize(position);
          float s = uBSt[i].z;
          float R = (0.60 + 0.52 * aInst.y) * (1.0 + lump(n, s));
          float e;
          vec3 z = bunnyPoint(i, n * R, e);
          vO = n * R; vL = aInst.y; vE = e; vZ = z;
          vN = skRot(uBQuat[i], n);
          vec4 w = modelMatrix * vec4(toWorld(z), 1.0);
          vW = w.xyz;
          vRoom = roomAt(vW + vN * 0.7);
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vO; varying vec3 vW; varying vec3 vN; varying float vL; varying float vE; varying vec3 vZ; varying vec4 vRoom;
        ${GLSL_UTIL}${GLSL_DUST}${GLSL_AO}${GLSL_LIGHT}
        void main(){
          vec3 an = abs(vO);
          vec2 q = an.y > an.x && an.y > an.z ? vO.xz : an.x > an.z ? vO.zy + 0.3 : vO.xy + 0.7;
          vec4 f = texture2D(uFelt, q * 0.34);
          vec4 g = texture2D(uFelt, q.yx * 0.52 + 0.41);
          bool second = g.r * 0.95 > f.r;
          float fh = second ? g.r * 0.95 : f.r;
          fh = fh * fh * 0.72 + fh * 0.30;
          if (vL > 0.02 && fh < 0.10 + 0.86 * vL) discard;
          float shade = second ? g.g : f.g;
          vec4 n1 = texture2D(uFeltN, q * 0.34), n2 = texture2D(uFeltN, q.yx * 0.52 + 0.41);
          vec2 nt = (second ? n2.rg : n1.rg) - 0.5;
          vec3 n = normalize(vN + vec3(nt.x, 0.0, nt.y) * 1.5);
          vec3 alb = mix(vec3(0.23, 0.215, 0.20), vec3(0.36, 0.315, 0.27), f.a) * (0.6 + 0.8 * shade);
          alb = mix(alb, vec3(0.03, 0.025, 0.022), smoothstep(0.16, 0.09, shade) * 0.85);
          alb = mix(alb, vec3(0.62, 0.60, 0.56), smoothstep(0.84, 0.92, shade));
          vec3 V = normalize(cameraPosition - vW);
          float phi = skIgn(gl_FragCoord.xy) * 6.2831853;
          float sh = keyShadow(vW + uKeyDir * uBotPad(), 4.0, phi);
          float nl = clamp((dot(n, uKeyDir) + 0.45) / 1.45, 0.0, 1.0);
          float rim = pow(clamp(dot(-V, uKeyDir), 0.0, 1.0), 2.5) * pow(1.0 - abs(dot(normalize(vN), V)), 1.5) * vL;
          float deep = mix(0.16, 1.0, vL);
          vec3 col = alb * (uKeyCol * sh * (nl * deep + rim * 2.6) + envDiffuse(n) * vRoom.a * skyAt(vZ) * mix(0.3, 1.1, vL) * mix(0.45, 1.0, clamp(vN.y * 0.5 + 0.7, 0.0, 1.0)) + glowLight(vW, n, 0.6) + vRoom.rgb * mix(0.35, 1.0, vL));
          gl_FragColor = vec4(min(col, vec3(20.0)), 1.0);
        }`.replace('uBotPad()', '0.35'),
      side: THREE.DoubleSide,
    });
    const shells = new THREE.Mesh(g, shell);
    shells.frustumCulled = false;
    shells.renderOrder = 3;
    this.group.add(shells);

    // lose Fasern um den Kern
    const per = q.name === 'low' ? 110 : q.name === 'mid' ? 190 : 340;
    const a: number[] = [], b: number[] = [], c: number[] = [];
    for (let i = 0; i < count; i++) {
      for (let s = 0; s < per; s++) {
        const u = new THREE.Vector3(rng() - 0.5, rng() - 0.5, rng() - 0.5).normalize();
        const t = new THREE.Vector3(rng() - 0.5, rng() - 0.5, rng() - 0.5).cross(u).normalize();
        const wild = rng.chance(0.24);
        a.push(u.x, u.y, u.z, rng.range(0.6, wild ? 1.5 : 2.6));
        b.push(t.x, t.y, t.z, i);
        const col = rng();
        c.push(rng.range(0.78, 1.04), wild ? rng.range(0.35, 1.05) : rng.range(-0.05, 0.22), rng() * 6.28, (col < 0.8 ? rng() * 0.99 : col < 0.9 ? 2 : col < 0.93 ? 3 : col < 0.95 ? 4 : 5) + 0.0001);
      }
    }
    const sg = this.fuzz.geo;
    const p: number[] = [], ix: number[] = [];
    for (let i = 0; i <= SEGS; i++) p.push(i / SEGS, -1, 0, i / SEGS, 1, 0);
    for (let i = 0; i < SEGS; i++) ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    sg.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    sg.setIndex(ix);
    this.fuzz.per = per;
    for (const [name, src] of [['aA', a], ['aB', b], ['aC', c]] as const) {
      const attr = new THREE.InstancedBufferAttribute(new Float32Array(src.length), 4).setUsage(THREE.DynamicDrawUsage);
      sg.setAttribute(name, attr);
      this.fuzz.attrs.push(attr);
      this.fuzz.src.push(new Float32Array(src));
    }
    sg.instanceCount = 0;
    const fib = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: /* glsl */ `
        attribute vec4 aA; attribute vec4 aB; attribute vec4 aC;
        uniform float uTime; uniform float uPx;
        varying vec3 vCol; varying float vCov;
        ${GLSL_UTIL}${GLSL_SPACE}${GLSL_DUST}${GLSL_AO}${GLSL_LIGHT}${GLSL_ROOM}${GLSL_FIBER_LIGHT}${GLSL_BUNNY}
        vec3 local(float t){
          float an = aA.w * t;
          vec3 n = normalize(aA.xyz * cos(an) + aB.xyz * sin(an) + cross(aA.xyz, aB.xyz) * 0.34 * sin(t * 5.0 + aC.z));
          return n * (aC.x + aC.y * t * t + 0.10 * sin(3.14159 * t));
        }
        void main(){
          int i = int(aB.w + 0.5);
          if (uBSt[i].y >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
          float t = position.x, e, e2;
          vec3 z = bunnyPoint(i, local(t), e);
          vec3 z2 = bunnyPoint(i, local(t + (t < 0.9 ? 0.07 : -0.07)), e2);
          // im Sog flattern die losen Enden
          float fl = (bunnyPull(i) + 0.4 * windAt(uBPos[i].xz)) * t * uBPos[i].w * 0.22;
          z += vec3(sin(uTime * 47.0 + aC.z * 5.0), sin(uTime * 39.0 + aC.z * 3.0), cos(uTime * 43.0 + aC.z * 7.0)) * fl * (1.0 - e);
          vec3 T = normalize(z2 - z + 1e-5) * (t < 0.9 ? 1.0 : -1.0);
          vec4 w = modelMatrix * vec4(toWorld(z), 1.0);
          vec3 V = normalize(cameraPosition - w.xyz);
          vec3 S = normalize(cross(T, V) + 1e-5);
          float px = distance(cameraPosition, w.xyz) * uPx;
          float w0 = 0.0016 * (0.6 + 0.4 * sin(3.14159 * clamp(t, 0.08, 0.92)));
          float hw = max(w0, px * 0.62);
          vCov = clamp(w0 / hw, 0.0, 1.0) * (1.0 - e);
          w.xyz += S * position.y * hw;
          float h = aC.w;
          vec3 alb = h < 1.0 ? mix(vec3(0.20, 0.19, 0.18), vec3(0.42, 0.385, 0.345), h)
                   : h < 2.5 ? vec3(0.030, 0.022, 0.016)
                   : h < 3.5 ? vec3(0.05, 0.10, 0.26)
                   : h < 4.5 ? vec3(0.32, 0.045, 0.04) : vec3(0.70, 0.68, 0.64);
          float sh = keyShadow1(w.xyz + uKeyDir * uBPos[i].w * 0.9);
          vCol = alb * fiberLight(w.xyz, T, V, sh, skyAt(z));
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vCol; varying float vCov;
        ${GLSL_THIN}
        void main(){ float a = smoothstep(0.0, 0.9, vCov); thin(a); gl_FragColor = vec4(min(vCol, vec3(16.0)), a); }`,
      side: THREE.DoubleSide,
      alphaToCoverage: true,
    });
    const fibers = new THREE.Mesh(sg, fib);
    fibers.frustumCulled = false;
    fibers.renderOrder = 3;
    this.group.add(fibers);
    this.group.name = 'Wollmäuse';

    // unsichtbare Stellvertreter werfen den Schatten
    this.proxies = new THREE.InstancedMesh(new THREE.SphereGeometry(0.82, 12, 8), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }), count);
    this.proxies.castShadow = true;
    this.proxies.frustumCulled = false;
    this.group.add(this.proxies);
    this.sync();
  }

  private readonly v = new THREE.Vector3();

  private sync() {
    this.list.forEach((b, i) => {
      this.uni.uBPos.value[i].set(b.x, b.y, b.z, b.r);
      this.uni.uBQuat.value[i].set(b.q.x, b.q.y, b.q.z, b.q.w);
      this.uni.uBSt.value[i].set(b.squash, b.alive ? b.eat : 1, i * 1.7 + 0.4, Math.min(0.98, b.pull) + 2 * b.sink);
      const s = b.alive ? b.r * (1 - b.eat * 0.9) : 0.0001;
      const p = this.levels.toWorld(this.v.set(b.x, b.y, b.z));
      this.m.makeScale(s, s * b.squash, s).setPosition(p);
      this.proxies.setMatrixAt(i, this.m);
    });
    this.proxies.count = this.list.length;
    this.proxies.instanceMatrix.needsUpdate = true;
  }

  /** Vor jedem Bild: zeichnet nur, was zu sehen ist, und Fernes einfacher. `px`: cm je Bildpunkt bei 1 cm Abstand */
  cull(camera: THREE.Camera, px: number) {
    this.frustum.setFromProjectionMatrix(this.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    let seen = 0, close = 0;
    this.list.forEach((b, i) => {
      if (!b.alive) return;
      const p = this.levels.toWorld(this.v.set(b.x, b.y, b.z));
      // großzügig: lose Fasern stehen weit ab, im Sog zieht sie sich in die Länge
      if (!this.frustum.intersectsSphere(this.ball.set(p, b.r * 3 + 0.4))) return;
      seen |= 1 << i;
      if (b.r > TINY * px * p.distanceTo(camera.position)) close |= 1 << i;
    });
    if (seen === this.seen && close === this.close) return;
    this.seen = seen;
    this.close = close;
    // außen zuerst, damit die inneren Schichten früh verdeckt sind
    const { geo, inst, layers } = this.shells, coarse = layers === 7 ? 3 : 4;
    let n = 0;
    for (let l = layers - 1; l >= 0; l--) {
      for (let i = 0; i < MAX; i++) if (seen & (1 << i) && (close & (1 << i) || l % coarse === 0)) inst.setXY(n++, i, l / (layers - 1));
    }
    geo.instanceCount = n;
    inst.needsUpdate = true;
    // Faserblöcke nur tauschen statt alle neu zu schreiben
    const { slots, per } = this.fuzz;
    for (let k = slots.length - 1; k >= 0; k--) {
      if (close & (1 << slots[k])) continue;
      const last = slots.pop()!;
      if (k < slots.length) this.fill(k, last);
    }
    for (let i = 0; i < MAX; i++) if (close & (1 << i) && !slots.includes(i)) this.fill(slots.length, i);
    this.fuzz.geo.instanceCount = slots.length * per;
  }

  private fill(slot: number, i: number) {
    const { attrs, src, per, slots } = this.fuzz, size = per * 4;
    slots[slot] = i;
    attrs.forEach((a, k) => {
      a.array.set(src[k].subarray(i * size, (i + 1) * size), slot * size);
      a.addUpdateRange(slot * size, size);
      a.needsUpdate = true;
    });
  }

  /** Neue Wollmaus. Gibt null zurück, wenn alle Plätze belegt sind. */
  add(x: number, z: number, r: number, o: Partial<Pick<Bunny, 'vx' | 'vy' | 'vz' | 'stuck' | 'mg' | 'life' | 'y'>> = {}): Bunny | null {
    const { rng } = this;
    const b: Bunny = {
      x, z, r, y: this.dust.field.at(x, z) + r * 0.7, vx: 0, vy: 0, vz: 0,
      q: new THREE.Quaternion(rng() - 0.5, rng() - 0.5, rng() - 0.5, rng() - 0.5).normalize(),
      squash: rng.range(0.78, 0.92), eat: 0, pull: 0, alive: true, off: 0, stuck: false, mg: 0, sink: 0, life: 0, ...o,
    };
    const free = this.list.findIndex((o) => !o.alive);
    if (free >= 0) this.list[free] = b;
    else if (this.list.length < MAX) this.list.push(b);
    else return null;
    return b;
  }

  /**
   * Leichte Physik: Sog zieht, Luftstrom schiebt, Reibung bremst, Bauteile halten auf.
   * `eaten` meldet den Ertrag, `grab` das Festsaugen (für Kamera, Ton, Roboter).
   */
  update(
    dt: number, mouths: readonly Mouth[], bot: { x: number; y: number; z: number; r: number }, wind: Wind,
    on: { eaten: (b: Bunny, mg: number, sink: number) => void; grab: (b: Bunny, sink: number) => void },
  ) {
    const f = this.dust.field;
    const B = BALANCE.bunny;
    for (const b of this.list) {
      if (!b.alive) continue;
      if (b.off > 0) {
        this.fly(b, dt);
        continue;
      }
      // Wer am nächsten saugt, bekommt sie
      if (b.eat === 0) {
        let best = Infinity;
        mouths.forEach((m, i) => {
          if (m.suction < 0.05 || b.r > m.maxR) return;
          const d = Math.hypot(m.x - b.x, m.y - b.y, m.z - b.z);
          if (d < best) {
            best = d;
            b.sink = i;
          }
        });
      }
      const mouth = mouths[b.sink] ?? mouths[0], suction = b.r <= mouth.maxR ? mouth.suction : 0;
      const dx = mouth.x - b.x, dy = mouth.y - b.y, dz = mouth.z - b.z;
      const d = Math.hypot(dx, dy, dz) + 1e-4;
      if (b.eat > 0) {
        // sitzt an der Düse und wird Stück für Stück eingesaugt
        const rate = suction > 0.3 ? suction / (B.eatTime * (0.55 + b.r * 1.3)) : -0.6;
        const before = b.eat;
        b.eat = Math.max(0, b.eat + rate * dt);
        b.stuck = false;
        const k = 1 - Math.exp(-14 * dt);
        const hold = b.r * (0.75 - 0.5 * b.eat);
        b.x += (mouth.x - (dx / d) * hold - b.x) * k;
        b.z += (mouth.z - (dz / d) * hold - b.z) * k;
        const floor = f.at(b.x, b.z) + b.r * 0.62 * b.squash;
        b.y += (Math.max(floor, mouth.y - (dy / d) * hold) - b.y) * k;
        b.vx = b.vy = b.vz = 0;
        b.pull = damp(b.pull, 1, 12, dt);
        b.squash = damp(b.squash, 0.86 + 0.1 * Math.sin(before * 60), 18, dt);
        this.axis.set(dz, 0.6, -dx).normalize();
        b.q.premultiply(this.qd.setFromAxisAngle(this.axis, dt * (2 + 9 * b.eat)));
        if (b.eat >= 1) {
          b.alive = false;
          on.eaten(b, b.mg || B.mgPerRadius * b.r, b.sink);
        }
        continue;
      }
      let ax = 0, az = 0;
      const reach = B.pullRadius * (0.7 + b.r);
      const pull = suction * smoothstep(reach, reach * 0.25, d);
      b.pull = damp(b.pull, pull, 10, dt);
      if (b.stuck) {
        // festgeklemmt: zittert nur im Sog
        b.vx = b.vz = 0;
        b.squash = damp(b.squash, 0.88 + 0.05 * pull * Math.sin(b.x * 9 + pull * 40), 8, dt);
        continue;
      }
      if (pull > 0) {
        const a = (B.pull * pull) / (0.45 + b.r * 1.5);
        ax += (dx / d) * a;
        az += (dz / d) * a;
      }
      // Böen rollen sie wie Steppenläufer vor sich her
      const w = wind.at(b.x, b.z);
      if (w > 0.12) {
        ax -= (B.wind * w) / (0.5 + b.r);
        az += Math.sin(b.x * 1.3 + b.r * 40) * w * 5;
      }
      // vom Roboter weggeschoben
      const rx = b.x - bot.x, rz = b.z - bot.z, rd = Math.hypot(rx, rz) + 1e-4;
      const min = bot.r + b.r * 0.75;
      if (rd < min && Math.abs(bot.y - b.y) < 0.9) {
        b.vx += (rx / rd) * (min - rd) * 26;
        b.vz += (rz / rd) * (min - rd) * 26;
      }
      const g = f.at(b.x, b.z);
      const rest = g + b.r * 0.62 * b.squash;
      const onGround = b.y <= rest + 0.01;
      const hold = this.dust.massAt(b.x, b.z);
      const fr = onGround ? 5.5 + 5 * hold : 0.8;
      // Haftung: erst ab etwas Zug löst sie sich vom Filz
      const force = Math.hypot(ax, az);
      if (onGround && force < 5 && Math.hypot(b.vx, b.vz) < 0.25) {
        ax = az = 0;
        b.vx *= 0.8;
        b.vz *= 0.8;
      }
      b.vx += (ax - b.vx * fr) * dt;
      b.vz += (az - b.vz * fr) * dt;
      b.vy += -60 * dt;
      // Hangabtrieb und Stufen
      const e = b.r * 0.6;
      const nx = b.x + b.vx * dt, nz = b.z + b.vz * dt;
      const stepX = f.at(nx + Math.sign(b.vx) * e, b.z) - g, stepZ = f.at(b.x, nz + Math.sign(b.vz) * e) - g;
      const climb = b.r * (0.55 + 0.5 * pull);
      if (stepX < climb + Math.max(0, b.y - rest)) b.x = nx;
      else b.vx *= -0.25;
      if (stepZ < climb + Math.max(0, b.y - rest)) b.z = nz;
      else b.vz *= -0.25;
      const area = this.levels.at(b.z).rect;
      b.x = clamp(b.x, area.x0 + b.r, area.x1 - b.r);
      b.z = clamp(b.z, area.z0 + b.r, area.z1 - b.r);
      b.y += b.vy * dt;
      const floor = f.at(b.x, b.z) + b.r * 0.62 * b.squash;
      if (b.y < floor) {
        if (b.vy < -4) b.squash = Math.max(0.55, b.squash + b.vy * 0.02);
        b.y = floor;
        b.vy = Math.max(0, -b.vy * 0.22);
      }
      b.squash = damp(b.squash, 0.86 + 0.12 * pull, 7, dt);
      // rollt in Fahrtrichtung
      const v = Math.hypot(b.vx, b.vz);
      if (v > 0.05) {
        this.axis.set(b.vz / v, 0, -b.vx / v);
        b.q.premultiply(this.qd.setFromAxisAngle(this.axis, (v * dt) / b.r));
      }
      if (suction > 0.35 && d < b.r * 0.8 + 0.2) {
        b.eat = 0.001;
        on.grab(b, b.sink);
      }
      if (b.life > 0 && pull < 0.05) {
        b.life -= dt;
        // zerfällt am Ende zu nichts
        if (b.life < 0.7) b.r *= Math.exp(-dt * 4);
        if (b.life <= 0) b.alive = false;
      }
    }
    this.sync();
  }

  private fly(b: Bunny, dt: number) {
    b.off += dt;
    b.vy -= 13 * dt;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.z += b.vz * dt;
    b.pull = damp(b.pull, 0, 4, dt);
    this.axis.set(b.vz, 2, -b.vx).normalize();
    b.q.premultiply(this.qd.setFromAxisAngle(this.axis, dt * 9));
    if (b.off > 1.1) b.r *= Math.exp(-dt * 5);
    if (b.off > 2) b.alive = false;
  }

  /** Druckwelle beim Finale: wen sie erreicht, der fliegt im hohen Bogen davon. */
  sweep(x: number, z: number, reached: (x: number, z: number) => boolean) {
    for (const b of this.list) {
      if (!b.alive || b.off > 0 || !reached(b.x, b.z)) continue;
      const dx = b.x - x, dz = b.z - z, d = Math.hypot(dx, dz) + 1e-3;
      b.off = 0.001;
      b.eat = 0;
      b.vx = (dx / d) * 11;
      b.vz = (dz / d) * 11;
      b.vy = 7.5;
    }
  }

  /** Luftstoß: pustet Wollmäuse in der Nähe weg und löst festgeklemmte. */
  blast(x: number, z: number, radius: number, power: number, dir?: { x: number; z: number }) {
    for (const b of this.list) {
      if (!b.alive) continue;
      const dx = b.x - x, dz = b.z - z, d = Math.hypot(dx, dz) + 1e-3;
      const k = clamp01(1 - d / radius);
      if (k <= 0) continue;
      b.stuck = false;
      b.vx += (dir ? dir.x : dx / d) * power * k;
      b.vz += (dir ? dir.z : dz / d) * power * k;
      b.vy += power * k * 0.8;
    }
  }

  dispose() {
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
      }
    });
    this.proxies.dispose();
  }
}
