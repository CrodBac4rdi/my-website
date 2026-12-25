import type * as THREE from 'three';
import { v3 } from '../build/kit';
import type { LabelAtlas } from '../build/labelAtlas';
import { MeshBuilder, roundRect, type P2, type Surface } from '../build/meshBuilder';
import { S } from '../build/surfaces';
import { makeRng, TAU } from '../core/math';
import type { Contact } from '../render/contacts';

/** Staub hält auf der Werkbank kaum: Hier wird gearbeitet */
const CLEAN = 0.12;
const oak = (color: number): Surface => ({ color, rough: 0.46, metal: 0, bump: 0.35, pattern: 'wood', dust: CLEAN });
export const plain = (color: number, rough: number, metal = 0): Surface => ({ color, rough, metal, bump: 0.12, pattern: 'smooth', dust: CLEAN });
const YELLOW = plain(0xf0b414, 0.38), INK = plain(0x17181b, 0.5);

/** Schleier der Werkbank in `uVeil`: derselbe wie der auf den Glasscheiben */
export const BENCH_VEIL = 7;
/** Dicke der Arbeitsmatte */
const MAT = 0.24;

/** Hinstellen samt Kontaktschatten w × b mit Eckradius r; `shift`: dessen Mitte entlang der Längsachse */
type Put = (x: number, h: number, z: number, yaw: number, make: () => void, w: number, b: number, r: number, soft: number, shift?: number) => void;

/** Was an einem Platz neben dem PC liegt und steht */
export type Decor = (m: MeshBuilder, labels: LabelAtlas, fine: boolean, put: Put, top: number) => void;

/** Platz für einen PC: seine Mitte auf der Bank, die Matte darunter (Mitte, Breite, Tiefe) und Kleinkram, beides vom Platz aus gemessen */
export interface Place {
  x: number;
  mat: { x: number; z: number; w: number; d: number };
  decor: Decor;
}

/** Eine lange Werkbank für alle PCs: Leimholzplatte, je Platz eine Arbeitsmatte und Kleinkram. y = 0 ist die Oberseite der Matten. */
export function workbench(labels: LabelAtlas, places: readonly Place[], fine: boolean): { geo: THREE.BufferGeometry; contacts: Contact[] } {
  const m = new MeshBuilder(), rng = makeRng(77), y = 0, top = y - MAT;
  const from = Math.min(...places.map((p) => p.x)) - 104, to = Math.max(...places.map((p) => p.x)) + 104;
  m.veil = BENCH_VEIL;
  // Lamellen mit wechselndem Ton und versetzten Stößen
  const W = 4.4, H = 3.4;
  for (let z = -38; z < 48; z += W) {
    let x = from - rng.range(0, 34);
    while (x < to) {
      const L = rng.range(36, 66), t = rng.range(0.82, 1.12), warm = rng.range(-5, 5);
      const tone = [116 * t + warm, 85 * t, 60 * t - warm].map((c) => Math.round(Math.max(0, Math.min(255, c))));
      m.at(x + L / 2, top - H, z + W / 2, () => m.use(oak((tone[0] << 16) | (tone[1] << 8) | tone[2])).box(L - 0.02, H, W - 0.02, { bevel: 0.035 }));
      x += L;
    }
  }
  const line = { ...plain(0x5f7f86, 0.7), dust: CLEAN }, contacts: Contact[] = [];
  for (const p of places) {
    // Arbeitsmatte mit Zentimeterraster
    const { w, d } = p.mat;
    m.at(p.x + p.mat.x, top, p.mat.z, () => {
      m.use({ color: 0x1c2e33, rough: 0.74, metal: 0, bump: 0.45, pattern: 'rubber', dust: CLEAN }).extrude(roundRect(w, d, 1.4, 8), MAT, { bevel: 0.05 });
      const x1 = w / 2 - 2, z1 = d / 2 - 2, nx = Math.round(x1 / 2.6), nz = Math.round(z1 / 2.7), h = MAT - 0.004;
      m.use(line);
      for (let i = 0; i <= nx; i++) m.at((i / nx - 0.5) * x1 * 2, h, 0, () => m.box(0.07, 0.01, z1 * 2, { bevel: 0 }));
      for (let i = 0; i <= nz; i++) m.at(0, h, (i / nz - 0.5) * z1 * 2, () => m.box(x1 * 2, 0.01, 0.07, { bevel: 0 }));
      for (let i = 1; i < x1 * 2; i++) for (const s of [-1, 1]) m.at(-x1 + i, h, s * (z1 + (i % 5 ? 0.25 : 0.4)), () => m.box(0.05, 0.01, i % 5 ? 0.5 : 0.8, { bevel: 0 }));
    });
    // Was so herumliegt
    m.at(p.x, 0, 0, () => p.decor(m, labels, fine, (x, h, z, yaw, make, a, b, r, soft, shift = 0) => {
      m.at(x, h, z, make, yaw);
      contacts.push({ x: p.x + x + Math.cos(yaw) * shift, y: h + 0.02, z: z - Math.sin(yaw) * shift, w: a, d: b, r, soft, k: 0.62, yaw });
    }, top));
  }
  return { geo: m.build(), contacts };
}

/** Am Glas-Tower: Schraubendreher, Rändelschrauben, Druckluft und ein Kaffee */
export const towerDecor: Decor = (m, labels, fine, put, top) => {
  put(-15, 0, 21.5, 0.32, () => screwdriver(m, fine), 17.4, 0.7, 0.3, 0.8, 9);
  put(-10.5, 0, 24.4, 0.12, () => screwdriver(m, fine, 0.72), 12.6, 0.5, 0.2, 0.6, 6.5);
  for (const [x, z, a] of [[12.6, 19.4, 0.3], [14.7, 20.6, 2.1], [13.1, 22.2, 4.4], [16.9, 18.9, 1.2]] as const) put(x, 0, z, a, () => thumbScrew(m), 1.24, 1.24, 0.62, 0.5);
  put(37, top, -7, 0.05, () => airCan(m, labels, fine), 6.4, 6.4, 3.2, 3.4);
  put(-38, top, 1, 3.95, () => mug(m, fine), 7.4, 7.4, 3.7, 3.4);
};

/** Feinmechanik-Schraubendreher, liegt entlang x */
export function screwdriver(m: MeshBuilder, fine: boolean, size = 1) {
  const seg = fine ? 28 : 16, r = 0.62 * size;
  m.at(0, r, 0, () => {
    m.use(INK).lathe([[0, 0], [r * 0.8, 0.05], [r, 0.4], [r * 0.94, 2.2], [r * 0.78, 3.4], [r, 5], [r * 0.98, 7.4], [r * 0.6, 8.2], [0, 8.24]].map(([a, b]): P2 => [a, b * size]), seg);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      m.at(Math.cos(a) * r * 0.97, 5.1 * size, Math.sin(a) * r * 0.97, () => m.use(YELLOW).box(0.16 * size, 2.2 * size, 0.16 * size, { bevel: 0.05 }), -a);
    }
    m.use(S.steel).cyl(0.17 * size, 9.6 * size, { y: 8.1 * size, seg: 14, bevel: 0.03 });
    m.use(INK).cyl(0.12 * size, 0.5 * size, { y: 17.6 * size, seg: 6, bevel: 0.05, rTop: 0.07 * size });
  }, 0, 0, -Math.PI / 2);
}

function thumbScrew(m: MeshBuilder) {
  m.use(S.anodBlack).cyl(0.62, 0.42, { seg: 26, bevel: 0.06 });
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * TAU;
    m.at(Math.cos(a) * 0.62, 0.05, Math.sin(a) * 0.62, () => m.use(S.anodBlack).box(0.05, 0.3, 0.09, { bevel: 0.012 }), -a);
  }
  m.use(S.zinc).cyl(0.19, 0.85, { y: 0.4, seg: 16, bevel: 0.03 });
}

/** Druckluftdose mit Sprühröhrchen */
function airCan(m: MeshBuilder, labels: LabelAtlas, fine: boolean) {
  const seg = fine ? 48 : 28;
  const wrap = labels.add(640, 460, (g, w, h) => {
    g.fillStyle = '#e9e5da';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#12343c';
    g.fillRect(0, h * 0.62, w, h * 0.38);
    g.fillStyle = '#f0b414';
    g.fillRect(0, h * 0.585, w, h * 0.035);
    for (const x of [0.25, 0.75]) {
      g.fillStyle = '#12343c';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      // nicht breiter als das Stück Rundung, das man von vorn sieht
      g.font = `900 ${h * 0.125}px "Helvetica Neue", Arial, sans-serif`;
      g.fillText('PUSTE', w * x, h * 0.24, w * 0.24);
      g.fillText('KUCHEN', w * x, h * 0.385, w * 0.28);
      g.fillStyle = '#e9e5da';
      g.font = `600 ${h * 0.05}px "Helvetica Neue", Arial, sans-serif`;
      g.fillText('Druckluft 400 ml', w * x, h * 0.74, w * 0.23);
      g.fillText('ohne Kuchen', w * x, h * 0.83, w * 0.23);
    }
  });
  m.use(S.aluCan).lathe([[3.1, 0], [3.25, 0.12], [3.25, 0.4], [3.12, 0.55]], seg);
  m.use(plain(0xffffff, 0.34)).cyl(3.12, 13.4, { y: 0.55, seg, bevel: 0.05, wrap });
  m.use(S.aluCan).lathe([[3.12, 13.95], [3.24, 14.05], [3.2, 14.25], [2.3, 15.4], [1.3, 15.9], [1.25, 16.2], [0, 16.2]], seg, { crease: 30 });
  m.use(plain(0xd8432c, 0.4)).cyl(1.05, 1.5, { y: 16.2, seg: 28, bevel: 0.15 });
  m.at(0.5, 17.5, 0, () => m.use(plain(0xd8432c, 0.4)).box(2.2, 0.55, 1.1, { bevel: 0.2 }));
  m.use(plain(0xe23b22, 0.3)).tube([v3(1.5, 17.8, 0), v3(6, 17.7, 0.1), v3(10.8, 17.2, 0.2)], 0.11, 8);
}

/** Kaffeebecher */
function mug(m: MeshBuilder, fine: boolean) {
  const seg = fine ? 48 : 28, glaze = plain(0xc9c2b2, 0.22);
  m.use(glaze).lathe([[0, 0.05], [3.3, 0.05], [3.6, 0.0], [3.95, 0.35], [4.1, 1.2], [4.12, 8.9], [4.05, 9.15], [3.9, 9.15], [3.82, 8.9], [3.8, 6.8]], seg, { crease: 40 });
  m.use(plain(0x24120a, 0.08)).cyl(3.82, 0.1, { y: 6.7, seg, bevel: 0 });
  m.use(YELLOW).lathe([[4.13, 2.4], [4.135, 2.45], [4.135, 3.3], [4.13, 3.35]], seg);
  m.use(glaze).tube(Array.from({ length: 19 }, (_, i) => {
    const a = -1.35 + (i / 18) * 2.7;
    return v3(3.95 + Math.cos(a) * 2.5, 4.9 + Math.sin(a) * 2.9, 0);
  }), 0.52, 14, { caps: false });
}
