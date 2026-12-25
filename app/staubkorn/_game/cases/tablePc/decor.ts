import { v3 } from '../../build/kit';
import { drawGlyph, type LabelAtlas } from '../../build/labelAtlas';
import { type MeshBuilder, type P2, smoothPath, type Surface } from '../../build/meshBuilder';
import { lerp, makeRng, smoothstep, TAU } from '../../core/math';
import { type Decor, plain, screwdriver } from '../workshop';
import { fitting } from './tower';

const CREAM: Surface = { ...plain(0xddd6c4, 0.44), bump: 0.4, pattern: 'grain' }, DARK: Surface = { ...plain(0x24282d, 0.52), bump: 0.4, pattern: 'grain' };
const SEA = plain(0x2aa69b, 0.3), CLAY: Surface = { ...plain(0xb0603c, 0.82), bump: 0.5, pattern: 'blasted' };

/** Gamepad mit Kabel, Griffe nach +z. Ein flachgedrückter Bogen: Rücken in der Mitte, zwei Griffe. */
function gamepad(m: MeshBuilder, fine: boolean) {
  const spine = smoothPath([v3(-6.5, 1.15, 4.5), v3(-6.3, 1.35, 2.2), v3(-4.9, 1.85, -0.7), v3(-2.2, 2, -1.1), v3(2.2, 2, -1.1), v3(4.9, 1.85, -0.7), v3(6.3, 1.35, 2.2), v3(6.5, 1.15, 4.5)], fine ? 56 : 34);
  const n = spine.length - 1;
  const half = (t: number): P2 => {
    const e = Math.abs(t * 2 - 1), end = Math.sqrt(Math.max(0, 1 - Math.max(0, (e - 0.84) / 0.16) ** 2));
    return [lerp(2.35, 1.6, smoothstep(0.42, 0.86, e)) * Math.max(end, 0.02), lerp(1.42, 1.15, smoothstep(0.3, 0.85, e)) * Math.max(end, 0.02)];
  };
  m.use(CREAM).grid(fine ? 36 : 22, n, (u, v) => {
    const k = Math.round(v * n), p = spine[k], a = spine[Math.max(0, k - 1)], b = spine[Math.min(n, k + 1)];
    const l = Math.hypot(b.x - a.x, b.z - a.z), sx = -(b.z - a.z) / l, sz = (b.x - a.x) / l, [w, h] = half(v);
    // Superellipse: oben und unten flach, an den Seiten rund
    const c = Math.cos(u * TAU), s = Math.sin(u * TAU), f = (Math.abs(c) ** 2.9 + Math.abs(s) ** 2.9) ** (-1 / 2.9);
    return [p.x + sx * c * f * w, p.y + s * f * h, p.z + sz * c * f * w];
  }, { wrapU: true });
  const top = 3.34;
  // Steuerkreuz und vier Tasten
  m.at(-4.95, top - 0.1, -1.0, () => {
    m.use(DARK).cyl(1.12, 0.12, { seg: 30, bevel: 0.05 });
    for (const a of [0, Math.PI / 2]) m.at(0, 0.1, 0, () => m.use(DARK).box(1.86, 0.24, 0.62, { bevel: 0.09 }), a);
  });
  for (const [x, z, c] of [[0, -0.82, 0xf0b414], [0.82, 0, 0xd2553c], [0, 0.82, 0x2aa69b], [-0.82, 0, 0x3f6fb5]] as const) m.at(4.95 + x, top - 0.08, -1.0 + z, () => {
    m.use(DARK).cyl(0.44, 0.08, { seg: 22, bevel: 0.03 });
    m.use(plain(c, 0.25)).lathe([[0.36, 0.04], [0.36, 0.24], [0.31, 0.3], [0.16, 0.33], [0, 0.335]], 22);
  });
  // Sticks
  for (const x of [-2.35, 2.35]) m.at(x, top - 0.08, 0.05, () => {
    m.use(SEA).lathe([[1.08, 0], [1.08, 0.1], [1.0, 0.14], [0.86, 0.1]], fine ? 36 : 22);
    m.use(DARK).lathe([[0.84, 0.02], [0.8, 0.22], [0.42, 0.36], [0.32, 0.62], [0.7, 0.76], [0.8, 0.86], [0.8, 1.0], [0.72, 1.07], [0.55, 1.0], [0, 0.95]], fine ? 32 : 20);
  });
  // Mitte: Leuchtstreifen und Knopf
  m.at(0, top + 0.02, -2.3, () => m.use(plain(0x8ff2e4, 0.25)).box(1.9, 0.05, 0.16, { bevel: 0.02 }));
  m.at(0, top + 0.03, -1.35, () => m.use(DARK).cyl(0.42, 0.06, { seg: 24, bevel: 0.03 }));
  for (const x of [-1, 1]) m.at(x * 1.1, top + 0.02, -1.35, () => m.use(DARK).box(0.5, 0.08, 0.2, { bevel: 0.04 }));
  // Schultertasten
  for (const s of [-1, 1]) m.at(s * 4.7, 1.7, -2.7, () => m.use(DARK).pillow(3.3, 1.35, 1.5, { rc: 0.6, rt: 0.45, rb: 0.4, seg: 5, steps: 4 }), s * -0.24);
  m.use(DARK).tube(smoothPath([v3(0, 2, -3.1), v3(0.1, 1.95, -4.6), v3(0.9, 0.7, -7.2), v3(2.6, 0.2, -9.6), v3(2.4, 0.2, -13), v3(-1.4, 0.2, -16), v3(-4.4, 0.2, -20), v3(-4, 0.2, -26)], fine ? 60 : 34), 0.2, 8, { caps: false });
}

/** Nachfüllflasche für die Wasserkühlung */
function bottle(m: MeshBuilder, labels: LabelAtlas, fine: boolean) {
  const seg = fine ? 52 : 30, R = 3.6;
  const wrap = labels.add(720, 330, (g, w, h) => {
    g.fillStyle = '#ece5d3';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#1d5f68';
    for (let r = 0; r < 4; r++) {
      g.globalAlpha = 0.35 + r * 0.2;
      g.beginPath();
      g.moveTo(0, h);
      for (let x = 0; x <= w; x += w / 90) g.lineTo(x, h * (0.7 + r * 0.075) + Math.sin((x / w) * TAU * 6 + r * 1.7) * h * 0.028);
      g.lineTo(w, h);
      g.fill();
    }
    g.globalAlpha = 1;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (const x of [0.25, 0.75]) {
      g.fillStyle = g.strokeStyle = '#1d5f68';
      drawGlyph(g, w * x, h * 0.15, h * 0.075, 1);
      g.font = `900 ${h * 0.135}px "Helvetica Neue", Arial, sans-serif`;
      g.fillText('GEZEITEN', w * x, h * 0.34, w * 0.25);
      g.font = `700 ${h * 0.072}px "Helvetica Neue", Arial, sans-serif`;
      g.fillText('Kühlwasser Türkis', w * x, h * 0.48, w * 0.23);
      g.font = `500 ${h * 0.056}px "Helvetica Neue", Arial, sans-serif`;
      g.fillText('1 Liter, bitte nicht trinken', w * x, h * 0.585, w * 0.23);
    }
  });
  m.use(SEA).lathe([[2.7, 0.12], [3.0, 0], [3.35, 0.06], [R, 0.4], [R + 0.02, 2.0], [R - 0.05, 2.1], [R - 0.05, 12.5], [R + 0.02, 12.6], [R, 13.4], [3.3, 14.5], [2.3, 15.6], [1.55, 16.2], [1.4, 16.6], [1.4, 17.1]], seg, { crease: 34 });
  m.use(plain(0xffffff, 0.5)).cyl(R - 0.02, 10.3, { y: 2.15, seg, bevel: 0.02, wrap });
  m.at(0, 17, 0, () => {
    m.use(CREAM).cyl(1.72, 1.9, { seg: 36, bevel: 0.14 });
    for (let i = 0; i < 24; i++) m.at(Math.cos((i / 24) * TAU) * 1.72, 0.15, Math.sin((i / 24) * TAU) * 1.72, () => m.use(CREAM).box(0.09, 1.45, 0.14, { bevel: 0.03 }), -(i / 24) * TAU);
  });
}

/** Kaktus im Tontopf, hat gerade eine Blüte */
function cactus(m: MeshBuilder, fine: boolean) {
  const seg = fine ? 44 : 26, rng = makeRng(31), RIBS = 13, H = 6.6, Y = 5.2;
  m.use(CLAY).lathe([[3.4, 0], [3.9, 0.06], [4.15, 0.5], [4.15, 0.85], [4.0, 0.9], [3.8, 0.5], [2.4, 0.35]], seg, { crease: 30 });
  m.use(CLAY).lathe([[2.5, 0.36], [2.7, 0.42], [3.3, 4.7], [3.62, 4.74], [3.72, 4.86], [3.78, 6.0], [3.66, 6.12], [3.44, 6.1], [3.36, 5.3]], seg, { crease: 30 });
  m.use({ ...plain(0x3a2b20, 0.95), bump: 1, pattern: 'blasted' }).cyl(3.38, 0.1, { y: 5.2, seg, bevel: 0 });
  for (let i = 0; i < (fine ? 46 : 20); i++) {
    const a = rng.range(0, TAU), r = rng.range(2.1, 3.2), s = rng.range(0.16, 0.36);
    m.at(Math.cos(a) * r, 5.26, Math.sin(a) * r, () => m.use(plain(rng() < 0.4 ? 0x8d8375 : 0x5d5146, 0.85)).pillow(s * 1.4, s * 0.8, s, { rc: s * 0.4, rt: s * 0.35, rb: s * 0.2, seg: 2, steps: 2 }), a * 3);
  }
  const at = (ang: number, v: number): readonly [number, number, number] => {
    // Steht mit breitem Fuß in der Erde, oben eine kleine Mulde
    const a = Math.PI * (0.32 + v * 0.67), rib = Math.abs(Math.cos((ang * RIBS) / 2)) ** 0.75, dip = smoothstep(0.86, 1, v);
    const r = 2.75 * Math.sin(a) ** 0.85 * (0.8 + 0.2 * rib) + 0.05;
    return [Math.cos(ang) * r, Y - 0.15 + (H * (0.536 - Math.cos(a))) / 1.536 - dip * 0.35, Math.sin(ang) * r];
  };
  m.use({ ...plain(0x47714a, 0.62), bump: 0.5, pattern: 'grain' }).grid(RIBS * (fine ? 8 : 6), fine ? 20 : 12, (u, v) => at(u * TAU, v), { wrapU: true });
  // Dornenpolster auf jeder Rippe
  const rows = fine ? 7 : 4;
  for (let i = 0; i < RIBS; i++)
    for (let j = 0; j < rows; j++) {
      const ang = (i / RIBS) * TAU, v = 0.09 + (j / rows) * 0.86, p = v3(...at(ang, v)), up = v3(...at(ang, v + 0.03)).sub(v3(...at(ang, v - 0.03))).normalize();
      const side = v3(-Math.sin(ang), 0, Math.cos(ang)), out = v3(0, 0, 0).crossVectors(up, side).normalize();
      if (out.x * Math.cos(ang) + out.z * Math.sin(ang) + out.y * 0.4 < 0) out.negate();
      m.use(plain(0xd9cfae, 0.8)).tube([p, p.clone().addScaledVector(out, 0.05)], 0.09, 6);
      for (let k = 0; k < (fine ? 6 : 3); k++) {
        const w = (k / 6) * TAU + rng.range(0, 0.6), d = out.clone().addScaledVector(side, Math.cos(w) * 0.9).addScaledVector(up, Math.sin(w) * 0.9).normalize();
        m.use(plain(0xe6d9b0, 0.5)).tube([p, p.clone().addScaledVector(d, rng.range(0.45, 0.8))], (t) => 0.024 * (1 - t) + 0.003, 3, { caps: false });
      }
    }
  // Blüte
  m.at(0.2, Y + H - 0.7, 0.25, () => {
    m.use(plain(0x5c8a4a, 0.6)).lathe([[0.2, 0], [0.34, 0.3], [0.42, 0.6]], 14);
    for (let ring = 0; ring < 3; ring++)
      for (let i = 0; i < 10; i++) m.at(0, 0.5, 0, () => {
        const len = 1.7 - ring * 0.3, tilt = 0.55 + ring * 0.36, petal = (u: number, v: number): readonly [number, number, number] => {
          const w = Math.sin(Math.min(1, 0.12 + v * 0.88) * Math.PI) ** 0.7 * 0.27 + 0.015, a = tilt + 0.5 * (1 - v);
          return [(u - 0.5) * 2 * w, Math.sin(a) * v * len + (u - 0.5) ** 2 * 0.3, 0.2 + Math.cos(a) * v * len];
        };
        // Vorder- und Rückseite
        m.use(plain([0xc93f74, 0xe4658f, 0xf59ab8][ring], 0.55)).grid(4, 6, petal, { flip: true }).grid(4, 6, petal);
      }, ((i + ring * 0.5) / 10) * TAU);
    m.use(plain(0xf3c33a, 0.7)).lathe([[0.26, 0.5], [0.3, 0.8], [0.18, 1.0], [0, 1.04]], 14);
  }, 0, 0.16, -0.14);
}

/** Am Table-PC: Gamepad, Kühlwasser, ein Kaktus und was von der letzten Schraubaktion übrig ist */
export const tableDecor: Decor = (m, labels, fine, put, top) => {
  put(-24, 0, 27.6, 0.12, () => screwdriver(m, fine, 0.8), 14, 0.6, 0.25, 0.7, 7.2);
  put(25.5, 0, 28.6, -0.34, () => gamepad(m, fine), 14, 8, 3.6, 1.6);
  put(-46.5, top, 2, 0.3, () => bottle(m, labels, fine), 7, 7, 3.5, 3.4);
  put(49.5, top, 4, 0, () => cactus(m, fine), 7.6, 7.6, 3.8, 3);
  put(-33, 0, 26.4, 0.5, () => fitting(m, fine), 2, 2, 1, 0.8);
  put(-30.6, 0, 28.9, 1.2, () => m.at(0, 1.0, 0, () => fitting(m, fine), 0, Math.PI / 2, 0), 2, 1, 0.3, 0.8);
};
