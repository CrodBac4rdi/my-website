import * as THREE from 'three';
import { TAU } from '../../core/math';
import type { Kit } from '../kit';
import { v3 } from '../kit';
import { circle, type MeshBuilder, roundRect, smoothPath, type Surface } from '../meshBuilder';
import { glow, S, segment, wire } from '../surfaces';

/** Knopfzelle im Halter */
export function coinCell(k: Kit) {
  const seg = k.fine ? 56 : 32;
  k.art.ring(0, 0, 1.24, 0.018);
  k.art.text('+', 0.95, 0.98, 0.24, { weight: 700 });
  k.art.text('BAT1', -1.05, 1.05, 0.13);
  k.art.padRound(-1.28, 0, 0.09, { hole: 0.04 });
  k.art.padRound(1.28, 0, 0.09, { hole: 0.04 });
  const m = k.mesh;
  m.use(S.plasticBlack).cyl(1.13, 0.1, { seg, bevel: 0.015 });
  // offener Kragen mit drei Aussparungen
  for (let i = 0; i < 3; i++) {
    const a = 0.35 + (i * TAU) / 3;
    m.use(S.plasticBlack).lathe([[1.03, 0.1], [1.13, 0.1], [1.13, 0.3], [1.115, 0.315], [1.045, 0.315], [1.03, 0.3], [1.03, 0.1]], 14, { a0: a, a1: a + 1.5 });
    for (const e of [a, a + 1.5]) m.at(Math.cos(e) * 1.08, 0, Math.sin(e) * 1.08, () => m.box(0.1, 0.215, 0.012, { y: 0.1, bevel: 0.003 }), -e);
  }
  const top = k.labels.add(420, 420, (g, w) => {
    const c = w / 2;
    g.strokeStyle = g.fillStyle = 'rgba(40,42,44,0.55)';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `600 ${w * 0.17}px "Arial Narrow", Arial, sans-serif`;
    g.fillText('CR2032', c, c - w * 0.03);
    g.font = `600 ${w * 0.09}px "Arial Narrow", Arial, sans-serif`;
    g.fillText('3V · LITHIUM', c, c + w * 0.12);
    g.font = `500 ${w * 0.055}px "Arial Narrow", Arial, sans-serif`;
    g.fillText('KIESELWERK ZELLE', c, c + w * 0.23);
    g.lineWidth = w * 0.022;
    g.beginPath();
    g.moveTo(c - w * 0.06, c - w * 0.24);
    g.lineTo(c + w * 0.06, c - w * 0.24);
    g.moveTo(c, c - w * 0.3);
    g.lineTo(c, c - w * 0.18);
    g.stroke();
  });
  m.use(S.steel).lathe([[0.99, 0.1], [1.0, 0.12], [1.0, 0.36], [0.985, 0.392], [0.955, 0.405], [0.9, 0.402]], seg, { crease: 50 });
  m.use({ ...S.steel, pattern: 'brushed', bump: 0.35 }).reliefDisc(0.905, 0.402, seg, 1, () => 0, top);
  // Federkontakt
  m.use(S.tin).at(1.12, 0, 0, () => m.strip([[0.06, 0.02], [0.06, 0.46], [-0.02, 0.5], [-0.3, 0.44], [-0.42, 0.425]], 0.34, 0.022));
  m.use(S.tin).at(1.24, 0, 0, () => m.box(0.14, 0.03, 0.3, { bevel: 0.008 }));
  k.disc(1.14, 0.41);
}

/** PCIe-x16-Steckplatz, läuft vom Ursprung (Verriegelung) nach −x */
export function pcieSlot(k: Kit, len: number, name: string) {
  const m = k.mesh, H = 1.1;
  const body = S.plasticBlack;
  const L = len;
  m.at(-L / 2 - 0.3, 0, 0, () => {
    m.use(body).box(L, 0.34, 0.74, { bevel: 0.012 });
    for (const s of [-1, 1]) {
      m.at(0, 0, s * 0.285, () => m.use(body).box(L, H - 0.34, 0.17, { y: 0.34, bevel: 0.016 }));
      // Fase zur Kartenführung
      m.at(0, H - 0.11, s * 0.17, () => m.use(body).box(L, 0.09, 0.07, { bevel: 0.03 }));
      // Stahlmantel: umgefalzter Rand, Stege, Lötlaschen
      m.at(0, H - 0.17, s * 0.383, () => m.use(S.steel).box(L - 0.06, 0.19, 0.022, { bevel: 0.006 }));
      m.at(0, H + 0.012, s * 0.325, () => m.use(S.steel).box(L - 0.06, 0.02, 0.13, { bevel: 0.007 }));
      m.at(0, 0.06, s * 0.383, () => m.use(S.steel).box(L - 0.06, 0.12, 0.022, { bevel: 0.006 }));
      const n = Math.floor(L / 1.25);
      for (let i = 0; i <= n; i++) m.at((i / n - 0.5) * (L - 0.3), 0, s * 0.383, () => m.use(S.steel).box(0.16, H - 0.05, 0.02, { bevel: 0.006 }));
    }
    const n = Math.floor((L - 0.3) / 0.1);
    for (let i = 0; i < n; i++) {
      const x = L / 2 - 0.2 - i * 0.1;
      for (const s of [-1, 1]) m.at(x, 0, s * 0.105, () => m.use(S.gold).box(0.052, 0.62, 0.03, { y: 0.34, bevel: 0.008, openBottom: true }), 0, s * 0.05);
    }
  });
  // Endstück mit Verriegelung
  m.at(-0.17, 0, 0, () => {
    m.use(body).box(0.28, H, 0.74, { bevel: 0.02 });
    m.at(0.17, 0, 0, () => m.use(S.plasticGrey).box(0.16, 1.28, 0.42, { bevel: 0.03 }));
    m.at(0.27, 1.17, 0, () => m.use(S.plasticGrey).box(0.42, 0.1, 0.5, { bevel: 0.035 }), 0, 0, 0.16);
    for (let i = 0; i < 3; i++) m.at(0.32 + i * 0.06, 1.265 + i * 0.01, 0, () => m.use(S.plasticGrey).box(0.022, 0.02, 0.4, { bevel: 0.006 }), 0, 0, 0.16);
  });
  for (let i = 0; i < Math.floor(L / 0.1); i++) {
    const x = -0.5 - i * 0.1;
    k.art.via(x, i % 2 ? 0.46 : 0.53, { r: 0.028, hole: 0.013, open: true });
    k.art.via(x - 0.05, i % 2 ? -0.46 : -0.53, { r: 0.028, hole: 0.013, open: true });
  }
  k.art.rectLine(-L / 2, 0, L + 0.36, 0.86, 0.018);
  k.art.text(name, 0.02, 0.64, 0.15, { align: 'right', weight: 700 });
  k.solid(L + 0.3, 0.76, H + 0.02, { x: -L / 2 - 0.15 });
  k.solid(0.5, 0.5, 1.26, { x: 0.18, cap: false });
}

/** SATA-Anschluss, stehend. Öffnung oben mit L-Kontakt */
export function sataPort(k: Kit, name: string) {
  const m = k.mesh, W = 1.62, D = 0.64, H = 0.84, t = 0.075;
  const c = S.icDark;
  const rim = { bevel: 0.016 };
  m.use(c).box(W, 0.2, D, rim);
  for (const s of [-1, 1]) {
    m.at(0, 0, s * (D / 2 - t / 2), () => m.use(c).box(W, H, t, rim));
    m.at(s * (W / 2 - 0.11), 0, 0, () => m.use(c).box(0.22, H, D, rim));
  }
  m.at(0, 0, -0.02, () => m.use(c).box(1.02, 0.72, 0.11, { bevel: 0.02 }));
  m.at(0.46, 0, 0.09, () => m.use(c).box(0.1, 0.72, 0.18, { bevel: 0.02 }));
  for (let i = 0; i < 7; i++) m.at(-0.38 + i * 0.127, 0, 0.042, () => m.use(S.gold).box(0.055, i % 3 === 0 ? 0.68 : 0.6, 0.016, { bevel: 0.004 }));
  for (let i = 0; i < 7; i++) k.art.padRound(-0.38 + i * 0.127, i % 2 ? 0.12 : -0.12, 0.036, { hole: 0.02 });
  k.art.rectLine(0, 0, W + 0.1, D + 0.1);
  k.art.text(name, 0, D / 2 + 0.15, 0.12);
  k.solid(W, D, H);
}

/** Stiftleiste 2,54 mm. `skip`: fehlende Stifte (Kodierung) */
export function pinHeader(k: Kit, cols: number, rows: number, o: { skip?: readonly number[]; pin?: Surface; name?: string; h?: number } = {}) {
  const p = 0.254, m = k.mesh;
  const h = o.h ?? 0.86;
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      const x = (i - (cols - 1) / 2) * p, z = (j - (rows - 1) / 2) * p;
      m.at(x, 0, z, () => {
        m.use(S.plasticBlack).extrude([[-0.125, -0.07], [-0.07, -0.125], [0.07, -0.125], [0.125, -0.07], [0.125, 0.07], [0.07, 0.125], [-0.07, 0.125], [-0.125, 0.07]], 0.25, { bevel: 0.016, crease: 20 });
        if (o.skip?.includes(j * cols + i)) return;
        m.use(o.pin ?? S.gold).box(0.064, h - 0.25, 0.064, { y: 0.24, bevel: 0.016 });
      });
      k.art.padRound(x, z, 0.07, { hole: 0.035, gold: true });
    }
  k.art.rectLine(0, 0, cols * p + 0.09, rows * p + 0.09, 0.018);
  if (o.name) k.art.text(o.name, 0, -rows * p * 0.5 - 0.14, 0.12);
  k.solid(cols * p, rows * p, 0.25);
}

/** Lüfteranschluss, 4-polig mit Führung hinten */
export function fanHeader(k: Kit, name: string, plug: boolean) {
  const m = k.mesh;
  m.use(S.plasticWhite).box(1.02, 0.3, 0.44, { bevel: 0.018 });
  m.at(-0.13, 0, -0.27, () => m.use(S.plasticWhite).box(0.56, 1.0, 0.11, { bevel: 0.02 }));
  for (let i = 0; i < 4; i++) {
    const x = (i - 1.5) * 0.254;
    m.at(x, 0, 0, () => m.use(S.tin).box(0.064, 0.82, 0.064, { y: 0.29, bevel: 0.016 }));
    k.art.padRound(x, 0, 0.07, { hole: 0.035 });
  }
  k.art.rectLine(0, -0.06, 1.12, 0.62, 0.016);
  k.art.text(name, 0, -0.5, 0.13, { weight: 700 });
  k.solid(1.02, 0.6, 0.3, { z: -0.04 });
  if (!plug) return;
  m.use(S.plasticBlack).box(1.0, 0.78, 0.36, { y: 0.31, bevel: 0.03 });
  for (const s of [-1, 1]) m.at(s * 0.18, 0, 0.19, () => m.use(S.plasticBlack).box(0.07, 0.6, 0.05, { y: 0.4, bevel: 0.012 }));
  for (let i = 0; i < 4; i++) {
    const x = (i - 1.5) * 0.235;
    const c = [0x151515, 0x1b1b1c, 0x161617, 0x1a1a1a][i];
    m.use(wire(c)).tube(smoothPath([v3(x, 1.02, 0), v3(x, 1.3, 0.05), v3(x * 0.9 + 0.05, 1.32, 0.45), v3(x * 0.7 + 0.15, 0.7, 0.85), v3(x * 0.6 + 0.3, -0.3, 1.02), v3(x * 0.6 + 0.9, -0.6, 1.2), v3(x * 0.6 + 3, -0.62, 1.5)], k.fine ? 36 : 20), 0.055, k.fine ? 8 : 6, { caps: false });
  }
  k.solid(1.02, 0.42, 1.09);
}

/** Zweiadriger Frontpanel-Stecker samt Litzen, sitzt auf einer Stiftleiste */
export function dupont(k: Kit, colors: readonly [number, number], text: string, out: THREE.Vector3) {
  const m = k.mesh, p = 0.254;
  const lab = k.labels.add(110, 200, (g, w, h) => {
    g.translate(w / 2, h / 2);
    g.rotate(-Math.PI / 2);
    g.fillStyle = 'rgba(232,232,228,0.92)';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `700 ${w * 0.32}px "Arial Narrow", Arial, sans-serif`;
    const [a, b] = text.split(' ');
    g.fillText(a, 0, b ? -w * 0.2 : 0);
    if (b) g.fillText(b, 0, w * 0.2);
  });
  m.use(S.plasticBlack).box(p * 2 - 0.01, 1.38, p - 0.012, { y: 0.27, bevel: 0.02, front: lab });
  colors.forEach((c, i) => {
    const x = (i - 0.5) * p;
    const n = k.fine ? 34 : 18;
    const pts = [v3(x, 1.6, 0), v3(x, 1.9, 0.03), v3(x + out.x * 0.12, 1.98, 0.28), v3(x + out.x * 0.35, 1.35, 0.72), v3(x + out.x * 0.7, 0.2, 0.95), v3(x + out.x, -0.55, 1.1), v3(x + out.x * 2.2, -0.6, 1.25 + i * 0.1)];
    m.use(wire(c)).tube(smoothPath(pts, n), 0.05, k.fine ? 8 : 6, { caps: false });
  });
  k.solid(p * 2, p, 1.65);
}

/** Beleuchteter Taster (START / RESET) */
export function button(k: Kit, label: string, slot: number, color: number, icon: 'power' | 'reset') {
  const m = k.mesh;
  m.use(S.plasticBlack).extrude(roundRect(0.94, 0.94, 0.09, 4), 0.3, { bevel: 0.03 });
  m.use(glow(0xd8dde0, slot, 1.1)).extrude(roundRect(0.7, 0.7, 0.1, 5), 0.018, { y: 0.3, bevel: 0.006, holes: [roundRect(0.6, 0.6, 0.07, 5)] });
  const face = k.labels.add(200, 200, (g, w) => {
    const c = w / 2;
    g.strokeStyle = 'rgba(226,230,232,0.9)';
    g.lineWidth = w * 0.055;
    g.lineCap = 'round';
    g.beginPath();
    if (icon === 'power') {
      g.arc(c, c, w * 0.2, -Math.PI / 2 + 0.6, Math.PI * 1.5 - 0.6);
      g.moveTo(c, c - w * 0.27);
      g.lineTo(c, c - w * 0.06);
    } else {
      g.arc(c, c, w * 0.2, -0.4, Math.PI * 1.55);
      g.moveTo(c - w * 0.02, c - w * 0.3);
      g.lineTo(c + w * 0.05, c - w * 0.2);
      g.lineTo(c - w * 0.06, c - w * 0.13);
    }
    g.stroke();
  });
  m.use(S.icDark).extrude(roundRect(0.58, 0.58, 0.07, 5), 0.1, { y: 0.3, bevel: 0.025, top: { rect: face, w: 0.58, d: 0.58 } });
  for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
    m.at(x * 0.36, 0, z * 0.52, () => m.use(S.tin).box(0.12, 0.05, 0.12, { bevel: 0.012 }));
    k.art.pad(x * 0.36, z * 0.55, 0.16, 0.16);
  }
  k.art.rectLine(0, 0, 1.06, 1.06, 0.016);
  k.art.text(label, 0, -0.66, 0.13, { weight: 700 });
  k.solid(0.94, 0.94, 0.38, { round: 0.09 });
  k.spot({ id: label, y: 0.45, r: 0.36, slots: [slot], power: 1, color });
}

const SEG: readonly (readonly [number, number, number, number])[] = [
  // x, z, Breite, Tiefe (a oben, dann im Uhrzeigersinn, g Mitte)
  [0, -0.235, 0.19, 0.042], [0.115, -0.12, 0.042, 0.18], [0.115, 0.12, 0.042, 0.18], [0, 0.235, 0.19, 0.042],
  [-0.115, 0.12, 0.042, 0.18], [-0.115, -0.12, 0.042, 0.18], [0, 0, 0.19, 0.042],
];

/** Zwei Ziffern aus je sieben Leuchtsegmenten, `k` = Vergrößerung (1 = 0,5 cm hoch) */
export function digits(m: MeshBuilder, slot: number, k = 1) {
  for (let d = 0; d < 2; d++)
    SEG.forEach(([x, z, w, h], s) => m.at(((d - 0.5) * 0.56 + x - z * 0.12) * k, 0, z * k, () => m.use(segment(slot + d * 7 + s)).box(w * k, 0.006, h * k, { bevel: 0.002 })));
}

/** Zweistellige Fehlercode-Anzeige: zeigt im Spiel den Reinigungsgrad. 14 Slots ab `slot`. */
export function debugDisplay(k: Kit, slot: number) {
  const m = k.mesh;
  m.use(S.plasticGrey).box(1.28, 0.34, 0.86, { bevel: 0.02 });
  m.use({ color: 0x0c0c0e, rough: 0.22, metal: 0, bump: 0.1, pattern: 'scratched' }).box(1.2, 0.012, 0.78, { y: 0.338, bevel: 0.004 });
  m.at(0, 0.347, 0, () => digits(m, slot));
  k.art.rectLine(0, 0, 1.38, 0.96, 0.016);
  k.art.text('SAUBER %', 0, -0.57, 0.11, { weight: 700 });
  k.solid(1.28, 0.86, 0.35);
}

/** M3-Kreuzschlitzschraube auf dem Massering der Platine */
export function screw(k: Kit, turn: number, r = 0.29) {
  const m = k.mesh;
  const ring = 0.44;
  k.art.draw('clear', (g) => {
    g.beginPath();
    g.arc(0, 0, ring + 0.05, 0, 7);
    g.fill();
  });
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU;
    k.art.padRound(Math.cos(a) * (ring - 0.07), Math.sin(a) * (ring - 0.07), 0.05, { hole: 0.022, ground: true });
  }
  k.art.draw('copper', (g) => {
    g.beginPath();
    g.arc(0, 0, ring, 0, 7);
    g.fill();
  });
  k.art.draw('pad', (g) => {
    g.beginPath();
    g.arc(0, 0, ring - 0.13, 0, 7);
    g.fill();
  });
  const c = Math.cos(turn), s = Math.sin(turn);
  const slot = (x: number, z: number) => {
    const a = Math.abs(x * c + z * s), b = Math.abs(-x * s + z * c);
    const d = Math.min(a + Math.max(0, b - 0.05) * 0.06, b + Math.max(0, a - 0.05) * 0.06);
    const e = Math.max(a, b);
    const wall = 1 - THREE.MathUtils.smoothstep(d, 0.022, 0.034);
    return -0.13 * wall * (1 - THREE.MathUtils.smoothstep(e, 0.12, 0.165));
  };
  m.use(S.zinc).lathe([[r * 0.98, 0.0], [r, 0.02], [r, 0.1], [r * 0.93, 0.16], [r * 0.74, 0.205], [r * 0.64, 0.213]], k.fine ? 32 : 20, { crease: 60 });
  m.use(S.zinc).reliefDisc(r * 0.65, 0.213, k.fine ? 48 : 28, k.fine ? 14 : 8, slot);
  k.disc(r, 0.2);
}

/** SATA-Kabel: Stecker und flaches Band nach rechts */
export function sataCable(k: Kit, color: number, reach: number, drop: number) {
  const m = k.mesh;
  m.use(S.plasticBlack).box(1.36, 1.05, 0.46, { y: 0.5, bevel: 0.05 });
  m.at(0, 0, 0.25, () => m.use(S.steel).box(0.5, 0.75, 0.02, { y: 0.7, bevel: 0.006 }));
  const path = smoothPath([v3(0, 1.5, 0), v3(0, 2.0, -0.02), v3(0.02, 2.35, -reach * 0.25), v3(0.08, 2.1, -reach * 0.6), v3(0.2, 0.9, -reach), v3(0.5, drop, -reach * 1.45)], k.fine ? 34 : 18);
  for (const s of [-1, 1]) {
    m.use(wire(color)).tube(path.map((p) => p.clone().add(v3(s * 0.19, 0, 0))), 0.115, k.fine ? 10 : 7, { caps: false });
    m.use(wire(color)).tube(path.map((p) => p.clone().add(v3(s * 0.4, 0, 0))), 0.07, k.fine ? 8 : 6, { caps: false });
  }
  k.solid(1.4, 0.5, 1.55);
}

/** Abschirmblech über einem Chip, gelasert */
export function shieldCan(k: Kit, w: number, d: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void) {
  const top = k.labels.add(Math.round(w * 220), Math.round(d * 220), draw);
  const m = k.mesh;
  m.use(S.steel).extrude(roundRect(w, d, 0.05, 3), h, { bevel: 0.022, top: { rect: top, w, d } });
  for (const s of [-1, 1]) {
    for (let i = -1; i <= 1; i++) {
      m.at(i * w * 0.32, 0, s * (d / 2 + 0.02), () => m.use(S.solder).box(0.12, 0.05, 0.05, { bevel: 0.014, taper: 0.012 }));
      k.art.pad(i * w * 0.32, s * (d / 2 + 0.03), 0.16, 0.09);
    }
  }
  k.art.rectLine(0, 0, w + 0.16, d + 0.16);
  k.solid(w, d, h);
}

/** Barcode-Aufkleber, liegt flach auf */
export function sticker(k: Kit, w: number, d: number, y: number, title: string, code: string) {
  const top = k.labels.add(Math.round(w * 150), Math.round(d * 150), (g, W, H) => {
    g.fillStyle = 'rgba(28,29,31,0.92)';
    g.textAlign = 'left';
    g.font = `700 ${H * 0.19}px "Arial Narrow", Arial, sans-serif`;
    g.fillText(title, W * 0.06, H * 0.24);
    let x = W * 0.06;
    let s = 7;
    while (x < W * 0.66) {
      s = (s * 1103515245 + 12345) % 2147483648;
      const b = W * (0.006 + 0.012 * ((s >> 8) % 3) * 0.5);
      g.fillRect(x, H * 0.34, b, H * 0.36);
      x += b + W * (0.006 + 0.007 * ((s >> 12) % 3));
    }
    g.font = `500 ${H * 0.14}px "Arial Narrow", Arial, sans-serif`;
    g.fillText(code, W * 0.06, H * 0.88);
    const q = H * 0.5 / 11;
    for (let j = 0; j < 11; j++)
      for (let i = 0; i < 11; i++) {
        s = (s * 1103515245 + 12345) % 2147483648;
        const corner = (i < 3 && j < 3) || (i > 7 && j < 3) || (i < 3 && j > 7);
        if (corner ? !(i % 8 === 1 && j % 8 === 1) : (s >> 9) % 2) g.fillRect(W * 0.72 + i * q, H * 0.3 + j * q, q, q);
      }
  });
  k.mesh.use(S.sticker).box(w, 0.008, d, { y, bevel: 0.002, top });
}

/** Offene Bohrung (z. B. für Kühlerhalter) */
export function hole(k: Kit, r: number) {
  k.art.drill(0, 0, r);
  k.mesh.use(S.copper).extrude(circle(r + 0.05, 24), 0.006, { bevel: 0.002, holes: [circle(r, 24)] });
}
