import * as THREE from 'three';
import { type MeshBuilder, smoothPath, type Surface } from '../meshBuilder';
import { S } from '../surfaces';

/** Abstand der Adern */
export const PITCH = 0.127;
const HALF = 0.046;
const GREY = 0xa9adb4, RED = 0xb8392b;
const skin = (color: number): Surface => ({ color, rough: 0.44, metal: 0, bump: 0.1, pattern: 'smooth' });

/** Lage eines Flachbands im Raum: Mittellinie, Querrichtung und Oberseite an jeder Stützstelle */
export interface Band {
  points: readonly THREE.Vector3[];
  side: readonly THREE.Vector3[];
  up: readonly THREE.Vector3[];
}

/** `side(t, Ort)`: quer zum Kabel, darf sich unterwegs drehen. Die Oberseite liegt bei side × Laufrichtung. */
export function bandAlong(points: readonly THREE.Vector3[], side: (t: number, at: THREE.Vector3) => THREE.Vector3, steps: number): Band {
  const p = smoothPath(points, steps), n = p.length, sides: THREE.Vector3[] = [], up: THREE.Vector3[] = [];
  p.forEach((_, i) => {
    const t = p[Math.min(n - 1, i + 1)].clone().sub(p[Math.max(0, i - 1)]).normalize(), s = side(i / (n - 1), p[i]).clone();
    s.addScaledVector(t, -s.dot(t)).normalize();
    sides.push(s);
    up.push(new THREE.Vector3().crossVectors(s, t).normalize());
  });
  return { points: p, side: sides, up };
}

/** Flachbandkabel: verschweißte Adern nebeneinander, die erste ist rot. */
export function ribbon(m: MeshBuilder, band: Band, wires: number, fine: boolean, color = GREY) {
  const { points: p, side, up } = band, nv = p.length - 1, W = wires * PITCH;
  const at = (x: number, y: number, v: number): readonly [number, number, number] => {
    const i = Math.round(v * nv), q = p[i], s = side[i], u = up[i];
    return [q.x + s.x * x + u.x * y, q.y + s.y * x + u.y * y, q.z + s.z * x + u.z * y];
  };
  const round = (u: number) => HALF * Math.sqrt(1 - (1.9 * (u - 0.5)) ** 2);
  if (fine)
    for (let w = 0; w < wires; w++) {
      m.use(skin(w === 0 ? RED : color)).grid(4, nv, (u, v) => at(-W / 2 + (w + u) * PITCH, round(u), v), { flip: true });
    }
  else {
    m.use(skin(RED)).grid(1, nv, (u, v) => at(-W / 2 + u * PITCH, HALF, v), { flip: true });
    m.use(skin(color)).grid(1, nv, (u, v) => at(-W / 2 + PITCH + u * (W - PITCH), HALF, v), { flip: true });
  }
  m.use(skin(color)).grid(1, nv, (u, v) => at((u - 0.5) * W, -HALF * 0.4, v));
}

/** So hoch liegt das Kabel im Pfostenstecker */
export const IDC_CABLE = 0.66;

/** Pfostenstecker: Das Kabel läuft quer hindurch. Lokal: x entlang der Stifte, die Stifte kommen von unten. */
export function idc(m: MeshBuilder, cols: number, tab = 0) {
  const L = cols * 0.254 + 0.72, body: Surface = { ...S.plasticBlack, color: 0x1b1c1e };
  m.use(body).box(L, 0.6, 0.58, { bevel: 0.03 });
  m.at(0, 0, 0.3, () => m.box(0.55, 0.42, 0.1, { y: 0.06, bevel: 0.02 }));
  m.box(L, 0.24, 0.54, { y: 0.72, bevel: 0.04 });
  for (const s of [-1, 1]) m.at(s * (L / 2 - 0.13), 0, 0, () => m.box(0.24, 0.5, 0.6, { y: 0.42, bevel: 0.03 }));
  // Zuglasche aus Papier: so zog man die Stecker heraus
  if (tab) m.at(0, 0.95, 0, () => m.use({ ...S.sticker, color: 0xe7e2cf }).strip([[0, 0], [0.02, tab * 0.5], [0.12, tab]], L * 0.4, 0.02), Math.PI / 2);
}
