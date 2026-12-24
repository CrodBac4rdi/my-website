import * as THREE from 'three';
import type { LabelAtlas } from '../build/labelAtlas';
import { MeshBuilder, smoothPath, type Surface } from '../build/meshBuilder';
import { glow, S } from '../build/surfaces';
import { clamp01, damp, spring, TAU } from '../core/math';
import { JarFill } from '../dust/jarFill';
import type { Shared } from '../render/shared';
import { makeSurfaceMaterial } from '../render/surface';
import { ALU, bolt, BOT, FRAME, PAINT, PAINT_DARK, TYRE } from './model';

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export const HELPERS = [
  { name: 'Krümel', color: 0xf3b512 }, { name: 'Fussel', color: 0x2fb7a6 }, { name: 'Flocke', color: 0xe9e4d8 }, { name: 'Knäuel', color: 0xe2603c },
] as const;
export const DOG_NAME = 'Pixel';

export interface MiniGeometry {
  pucks: THREE.BufferGeometry[];
  star: THREE.BufferGeometry;
  dog: { body: THREE.BufferGeometry; head: THREE.BufferGeometry; thigh: THREE.BufferGeometry; shin: THREE.BufferGeometry; tail: THREE.BufferGeometry };
}

/** Korb für die Beute auf dem Rücken der Helfer */
const BASKET = { r: 0.125, y: 0.168, z: 0.075, h: 0.1 };

/** Kleine Verwandte des Spielers: Helfer (rund, saugen allein) und Suchhund. Vorne ist −z, Boden y = 0. */
export function buildMinis(labels: LabelAtlas, fine: boolean): MiniGeometry {
  const rs = fine ? 34 : 22;
  const pucks = HELPERS.map(({ color }, n) => {
    const shell: Surface = { ...PAINT, color }, m = new MeshBuilder();
    m.use(FRAME).lathe([[0.2, 0.02], [0.27, 0.022], [0.292, 0.04], [0.294, 0.085], [0.284, 0.094]], rs, { crease: 40 });
    m.use(S.rubber).lathe([[0.293, 0.045], [0.306, 0.05], [0.306, 0.078], [0.293, 0.083]], rs, { a0: -Math.PI * 0.94, a1: -Math.PI * 0.06, crease: 40 });
    m.use(shell).lathe([[0.284, 0.094], [0.29, 0.1], [0.286, 0.128], [0.262, 0.152], [0.215, 0.164], [0.15, 0.168], [0, 0.17]], rs, { crease: 38 });
    m.use(glow(0xbfeeff, BOT.helper, 2.4)).lathe([[0.226, 0.1625], [0.222, 0.169], [0.206, 0.172], [0.202, 0.1665]], rs, { crease: 60 });
    // Korb: Ring auf Stegen
    m.at(0, BASKET.y, BASKET.z, () => {
      m.use(FRAME).lathe([[BASKET.r + 0.002, 0], [BASKET.r + 0.012, 0], [BASKET.r + 0.012, 0.02], [BASKET.r + 0.002, 0.02]], 26, { crease: 40 });
      m.use(ALU).lathe([[BASKET.r + 0.002, 0.06], [BASKET.r + 0.01, 0.06], [BASKET.r + 0.01, 0.07], [BASKET.r + 0.002, 0.07]], 26, { crease: 40 });
      for (let i = 0; i < 10; i++) m.at(Math.cos((i / 10) * TAU) * (BASKET.r + 0.006), 0.01, Math.sin((i / 10) * TAU) * (BASKET.r + 0.006), () => m.use(ALU).cyl(0.0045, 0.055, { seg: 6, bevel: 0.001 }));
    });
    // Auge vorn, mit Schirm
    m.at(0, 0.152, -0.2, () => {
      m.use(PAINT_DARK).pillow(0.17, 0.085, 0.1, { rc: 0.035, rt: 0.03, rb: 0.02, seg: 4, steps: 3 });
      m.at(0, 0.042, -0.046, () => {
        m.use(ALU).lathe([[0.03, 0], [0.036, 0.004], [0.036, 0.014], [0.03, 0.017]], 20, { crease: 40 });
        m.use(glow(0xbfeeff, BOT.helper, 3)).cyl(0.026, 0.012, { seg: 20, bevel: 0.005 });
        m.use({ color: 0x050607, rough: 0.1, metal: 0, bump: 0 }).cyl(0.012, 0.004, { y: 0.0115, seg: 14, bevel: 0.001 });
      }, 0, -Math.PI / 2 + 0.2);
    });
    const tag = labels.add(60, 60, (g, w) => {
      g.fillStyle = n === 2 ? 'rgba(40,42,46,0.95)' : 'rgba(28,29,32,0.95)';
      g.textAlign = 'center';
      g.font = `800 ${w * 0.72}px "Helvetica Neue", Arial, sans-serif`;
      g.fillText(String(n + 2), w / 2, w * 0.54);
    });
    for (const s of [-1, 1]) {
      m.at(s * 0.2, 0.1662, -0.02, () => m.use(shell).box(0.06, 0.002, 0.06, { bevel: 0.0006, top: tag }), s * 0.3);
      m.at(s * 0.262, 0.07, 0.03, () => m.use(TYRE).cyl(0.07, 0.04, { y: -0.02, seg: 20, bevel: 0.01, bottom: true }), 0, 0, Math.PI / 2);
    }
    m.at(-0.13, 0.155, 0.17, () => m.use(ALU).tube(smoothPath([v(0, 0, 0), v(-0.01, 0.1, 0.01), v(-0.03, 0.19, 0.03)], 8), 0.0045, 5));
    m.at(-0.16, 0.345, 0.2, () => m.use(glow(0xffb84a, BOT.helper, 1.6)).lathe([[0, -0.014], [0.012, -0.006], [0.013, 0.004], [0, 0.014]], 10));
    return m.build();
  });
  const st = new MeshBuilder();
  st.use(FRAME).cyl(0.018, 0.02, { seg: 12, bevel: 0.004 });
  for (let i = 0; i < 3; i++) for (let j = -2; j <= 2; j++) {
    const a = (i / 3) * TAU + j * 0.07;
    st.use({ ...S.rubber, color: j % 2 ? 0x1a1b1d : 0xf0ab0c }).tube([v(Math.cos(a) * 0.014, 0.01, Math.sin(a) * 0.014), v(Math.cos(a) * 0.075, 0.004, Math.sin(a) * 0.075), v(Math.cos(a - 0.12) * 0.125, -0.02, Math.sin(a - 0.12) * 0.125)], 0.0042, 4, { caps: false });
  }

  // ---- Hund ----
  const b = new MeshBuilder();
  b.use(FRAME).pillow(0.17, 0.12, 0.44, { y: 0.27, rc: 0.05, rt: 0.03, rb: 0.05, seg: 5, steps: 4 });
  b.use(PAINT).pillow(0.225, 0.12, 0.46, { y: 0.335, rc: 0.075, rt: 0.06, rb: 0.02, seg: 6, steps: 5 });
  for (const z of [-0.13, 0.14]) b.at(0, 0.345, z, () => b.use(FRAME).pillow(0.234, 0.05, 0.05, { rc: 0.02, rt: 0.012, rb: 0.012, seg: 4, steps: 3 }));
  const patch = labels.add(120, 90, (g, w, h) => {
    g.fillStyle = 'rgba(245,243,236,0.96)';
    // Knochen
    for (const [x, y] of [[0.24, 0.36], [0.24, 0.64], [0.76, 0.36], [0.76, 0.64]]) {
      g.beginPath();
      g.arc(w * x, h * y, h * 0.17, 0, TAU);
      g.fill();
    }
    g.fillRect(w * 0.24, h * 0.36, w * 0.52, h * 0.28);
  });
  b.at(0, 0.4545, 0.02, () => b.use(PAINT).box(0.12, 0.002, 0.09, { bevel: 0.0006, top: patch }), Math.PI / 2);
  b.at(0, 0.4, -0.21, () => b.use(FRAME).cyl(0.042, 0.13, { seg: 16, bevel: 0.01 }), 0, -0.62);
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) b.at(x * 0.095, 0.325, z * 0.165, () => {
    b.use(PAINT_DARK).cyl(0.052, 0.045, { seg: 20, bevel: 0.01, bottom: true });
    b.at(0, 0.045, 0, () => bolt(b, 0.014));
  }, 0, 0, -x * Math.PI / 2);
  // Kopf: Ursprung am Nacken
  const h = new MeshBuilder();
  h.at(0, 0, -0.08, () => {
    h.use(PAINT).pillow(0.19, 0.155, 0.19, { y: -0.03, rc: 0.055, rt: 0.045, rb: 0.03, seg: 6, steps: 4 });
    h.at(0, -0.022, -0.125, () => {
      h.use(PAINT_DARK).pillow(0.105, 0.082, 0.11, { rc: 0.035, rt: 0.03, rb: 0.02, seg: 5, steps: 3 });
      h.at(0, 0.055, -0.052, () => h.use(glow(0xff7b3a, BOT.dog, 2.2)).lathe([[0, -0.004], [0.02, 0], [0.023, 0.01], [0.014, 0.02], [0, 0.022]], 16), 0, -Math.PI / 2);
    });
    for (const s of [-1, 1]) {
      h.at(s * 0.046, 0.058, -0.094, () => {
        h.use(ALU).lathe([[0.022, 0], [0.027, 0.003], [0.027, 0.01], [0.022, 0.012]], 18, { crease: 40 });
        h.use(glow(0xbfeeff, BOT.dog, 3)).cyl(0.02, 0.008, { seg: 18, bevel: 0.004 });
      }, 0, -Math.PI / 2);
      // Schlappohren
      h.at(s * 0.088, 0.112, 0.03, () => {
        h.use(PAINT_DARK).pillow(0.02, 0.12, 0.075, { y: -0.115, rc: 0.009, rt: 0.008, rb: 0.03, seg: 3, steps: 3 });
        h.use(FRAME).cyl(0.014, 0.03, { y: -0.01, seg: 10, bevel: 0.004 });
      }, 0, 0, s * 0.42);
    }
    h.at(0, 0.122, 0.02, () => h.use(FRAME).pillow(0.07, 0.016, 0.1, { rc: 0.02, rt: 0.006, rb: 0.004, seg: 3, steps: 2 }));
  });
  const beam = (len: number, w0: number, w1: number, paint: Surface, foot: boolean) => {
    const o = new MeshBuilder();
    o.use(paint).pillow(w0, len + 0.02, w1, { y: -len - 0.01, rc: w0 * 0.3, rt: 0.012, rb: 0.012, seg: 3, steps: 2 });
    o.at(-w0 * 0.65, 0, 0, () => o.use(ALU).cyl(0.017, w0 * 1.3, { seg: 14, bevel: 0.004, bottom: true }), 0, 0, -Math.PI / 2);
    if (foot) o.at(0, -len - 0.02, 0, () => o.use(TYRE).lathe([[0, -0.018], [0.022, -0.014], [0.032, 0], [0.026, 0.018], [0, 0.026]], 14));
    return o.build();
  };
  const t = new MeshBuilder();
  t.use(ALU).tube(smoothPath([v(0, 0, 0), v(0, 0.08, 0.05), v(0, 0.17, 0.07)], 8), 0.0065, 6);
  t.at(0, 0.18, 0.07, () => t.use(glow(0xffb84a, BOT.dog, 1.6)).lathe([[0, -0.016], [0.014, -0.006], [0.015, 0.005], [0, 0.016]], 12));
  t.use(FRAME).cyl(0.02, 0.03, { y: -0.012, seg: 12, bevel: 0.005 });
  return { pucks, star: st.build(), dog: { body: b.build(), head: h.build(), thigh: beam(0.15, 0.034, 0.052, PAINT, false), shin: beam(0.15, 0.026, 0.036, FRAME, true), tail: t.build() } };
}

/** Gemeinsames Material und Aufräumen für die kleinen Roboter */
export class MiniKit {
  readonly grime = { value: 0.08 };
  readonly mat: THREE.Material;
  constructor(readonly shared: Shared, readonly geo: MiniGeometry, clearcoat: boolean) {
    this.mat = makeSurfaceMaterial(shared, 'robot', { clearcoat, grime: this.grime });
  }

  mesh(geo: THREE.BufferGeometry, parent: THREE.Object3D) {
    const m = new THREE.Mesh(geo, this.mat);
    m.castShadow = m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  dispose() {
    this.mat.dispose();
    for (const g of [...this.geo.pucks, this.geo.star, ...Object.values(this.geo.dog)]) g.dispose();
  }
}

/** Darstellung eines Helfers */
export class PuckView {
  readonly root = new THREE.Group();
  /** 0..1 */
  fill = 0;
  private readonly stars: THREE.Mesh[] = [];
  private readonly load: JarFill;
  private spin = 0;
  private readonly tilt = { x: 0, vx: 0 };

  constructor(kit: MiniKit, n: number) {
    kit.mesh(kit.geo.pucks[n], this.root);
    for (const s of [-1, 1]) {
      const m = kit.mesh(kit.geo.star, this.root);
      m.position.set(s * 0.2, 0.03, -0.215);
      this.stars.push(m);
    }
    this.load = new JarFill(kit.shared, 1.1);
    this.load.mesh.position.set(0, BASKET.y, BASKET.z);
    this.root.add(this.load.mesh);
  }

  update(dt: number, speed: number, accel: number, suction: number, time: number) {
    this.spin += dt * (2 + 15 * suction);
    this.stars.forEach((s, i) => {
      s.rotation.y = this.spin * (i ? 1 : -1);
    });
    const t = this.tilt;
    [t.x, t.vx] = spring(t.x, t.vx, Math.max(-0.12, Math.min(0.12, accel * 0.006)) + suction * 0.012 * Math.sin(time * 61), 5, 0.4, dt);
    this.root.rotation.x = t.x;
    this.load.mesh.visible = this.fill > 0.03;
    const w = BASKET.r * (0.86 + 0.16 * this.fill);
    this.load.mesh.scale.set(w, 0.02 + BASKET.h * 1.5 * this.fill, w);
  }

  dispose() {
    this.load.dispose();
  }
}

export type DogPose = 'gehen' | 'schnueffeln' | 'sitzen';

/** Darstellung des Hundes: Trab, Schnüffeln, Sitzen mit Schwanzwedeln */
export class DogView {
  readonly root = new THREE.Group();
  pose: DogPose = 'gehen';
  private readonly body = new THREE.Group();
  private readonly head = new THREE.Group();
  private readonly tail = new THREE.Group();
  private readonly legs: { hip: THREE.Group; knee: THREE.Group; front: boolean; phase: number }[] = [];
  private stride = 0;
  private sit = 0;
  private sniff = 0;
  private wag = 0;

  constructor(kit: MiniKit) {
    const g = kit.geo.dog;
    this.root.add(this.body);
    kit.mesh(g.body, this.body);
    this.head.position.set(0, 0.5, -0.265);
    this.body.add(this.head);
    kit.mesh(g.head, this.head);
    this.tail.position.set(0, 0.43, 0.22);
    this.body.add(this.tail);
    kit.mesh(g.tail, this.tail);
    for (const [x, z, phase] of [[-1, -1, 0], [1, -1, 0.5], [-1, 1, 0.5], [1, 1, 0]] as const) {
      const hip = new THREE.Group(), knee = new THREE.Group();
      hip.position.set(x * 0.125, 0.325, z * 0.165);
      knee.position.set(0, -0.15, 0);
      hip.add(knee);
      kit.mesh(g.thigh, hip);
      kit.mesh(g.shin, knee);
      this.body.add(hip);
      this.legs.push({ hip, knee, front: z < 0, phase });
    }
  }

  update(dt: number, speed: number, time: number, excited: number) {
    const go = clamp01(speed / 1.6);
    this.stride += speed * dt * 1.9;
    this.sit = damp(this.sit, this.pose === 'sitzen' ? 1 : 0, 7, dt);
    this.sniff = damp(this.sniff, this.pose === 'schnueffeln' ? 1 : 0, 8, dt);
    const { sit, sniff } = this;
    this.wag += dt * (6 + 16 * excited);
    // Im Sitzen klappen die Hinterläufe ein, der Rumpf kippt nach hinten
    this.body.position.y = -0.015 - 0.1 * sit + 0.012 * go * Math.abs(Math.sin(this.stride * TAU));
    this.body.position.z = 0.05 * sit;
    this.body.rotation.x = 0.46 * sit - 0.1 * sniff;
    for (const l of this.legs) {
      const p = (this.stride + l.phase) * TAU, swing = Math.sin(p) * 0.62 * go, lift = Math.max(0, Math.cos(p)) * go;
      const bend = l.front ? 0.32 : -0.32;
      const hip = bend + swing - (l.front ? 0.46 : -1.05) * sit + (l.front ? 0.18 * sniff : 0);
      const knee = -2 * bend + (l.front ? -1 : 1) * lift * 0.7 + (l.front ? 0.2 : -1.35) * sit;
      l.hip.rotation.x = hip;
      l.knee.rotation.x = knee;
    }
    this.head.rotation.x = -0.72 * sniff - 0.3 * sit + 0.06 * Math.sin(time * 11) * sniff + 0.05 * Math.sin(this.stride * TAU * 2) * go + 0.14 * excited * Math.max(0, Math.sin(time * 9)) * sit;
    this.head.rotation.y = 0.35 * sniff * Math.sin(time * 2.3);
    this.head.rotation.z = 0.2 * sit * Math.sin(time * 0.9);
    this.head.position.y = 0.5 - 0.05 * sniff;
    this.tail.rotation.z = Math.sin(this.wag) * (0.18 + 0.5 * excited);
    this.tail.rotation.x = 0.2 * go;
  }
}

