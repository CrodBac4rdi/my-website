import type { BoardArt } from '../../build/boardArt';
import type { P2 } from '../../build/meshBuilder';
import { clamp, makeRng, Noise2, TAU } from '../../core/math';
import type { Rect } from '../../world/heightfield';
import { COMPASS, DOCK_AT, HUB_AT, TOWER } from './plan';

/**
 * Seekarte auf der weißen Bodenplatte. Die Bauteile sind Inseln, die Hauptplatine ist das Festland, die Tiefen
 * zählen in Millimetern Staub. Gedruckt in drei Farben: Petrol (Linien, Schrift), Hellblau (flaches Wasser), Sand (Land).
 */
export const CHART: Rect = { x0: -0.3, z0: -12.66, x1: 25.02, z1: 21.1 };
export const INKS = { paper: 0xe9e9e2, petrol: 0x12525c, shallow: 0xa9d8d8, sand: 0xe6cf9c } as const;

const SERIF = '"Georgia", "Times New Roman", serif', SANS = '"Helvetica Neue", Arial, sans-serif';
type Ctx = CanvasRenderingContext2D;

const noise = new Noise2(715);
const box = (x: number, z: number, cx: number, cz: number, w: number, d: number, r: number) => {
  const a = Math.abs(x - cx) - w / 2 + r, b = Math.abs(z - cz) - d / 2 + r;
  return Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0) - r;
};

/** Abstand zur nächsten Küste in cm, an Land negativ */
function sea(x: number, z: number) {
  const wild = 1.5 * noise.fbm(x * 0.2 + 3, z * 0.2, 2) + 0.5 * noise.get(x * 0.8, z * 0.8 + 5);
  const shore = Math.min(
    x - 0.75, z + 11.75, 24.55 - x,
    box(x, z, TOWER.x, TOWER.z, 9.4, 9.2, 2.6),
    box(x, z, HUB_AT.x, HUB_AT.z - 0.3, 7.2, 5.2, 1.6),
    Math.hypot(x - 21.4, z - 17.4) - 1.25, Math.hypot(x - 18.7, z - 18.7) - 0.6, Math.hypot(x - 23.2, z - 14.6) - 0.45,
    // Atoll: ein Ring mit Lagune
    Math.abs(Math.hypot(x - 6.3, z - 14.4) - 0.95) - 0.16,
  );
  return shore + wild * clamp(shore + 1.6, 0.25, 1);
}

/** Linien gleicher Tiefe: je Kästchen ein Strich */
function contour(level: number, step: number): [P2, P2][] {
  const nx = Math.round((CHART.x1 - CHART.x0) / step), nz = Math.round((CHART.z1 - CHART.z0) / step), out: [P2, P2][] = [];
  const h = new Float32Array((nx + 1) * (nz + 1));
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) h[j * (nx + 1) + i] = sea(CHART.x0 + i * step, CHART.z0 + j * step) - level;
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const k = j * (nx + 1) + i, x = CHART.x0 + i * step, z = CHART.z0 + j * step;
      const a = h[k], b = h[k + 1], c = h[k + nx + 2], d = h[k + nx + 1], p: P2[] = [];
      if (a > 0 !== b > 0) p.push([x + (step * a) / (a - b), z]);
      if (b > 0 !== c > 0) p.push([x + step, z + (step * b) / (b - c)]);
      if (d > 0 !== c > 0) p.push([x + (step * d) / (d - c), z + step]);
      if (a > 0 !== d > 0) p.push([x, z + (step * a) / (a - d)]);
      if (p.length >= 2) out.push([p[0], p[1]]);
      if (p.length === 4) out.push([p[2], p[3]]);
    }
  return out;
}

/** Fläche als Verlauf, dessen Mitte die Kante ist: Der Shader macht daraus einen scharfen Rand */
function area(px: number, channel: 1 | 2, inside: (d: number) => number) {
  const w = Math.round((CHART.x1 - CHART.x0) * px), h = Math.round((CHART.z1 - CHART.z0) * px), n = 6;
  const cw = Math.ceil(w / n) + 2, ch = Math.ceil(h / n) + 2, grid = new Float32Array(cw * ch);
  for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) grid[j * cw + i] = sea(CHART.x0 + (i * n) / px, CHART.z0 + (j * n) / px);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext('2d')!, image = g.createImageData(w, h), { data } = image;
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const a = i / n, b = j / n, x = a | 0, y = b | 0, u = a - x, v = b - y, k = y * cw + x;
      const d = (grid[k] * (1 - u) + grid[k + 1] * u) * (1 - v) + (grid[k + cw] * (1 - u) + grid[k + cw + 1] * u) * v;
      const o = (j * w + i) * 4;
      data[o + channel] = Math.round(clamp(0.5 + inside(d) * px * 0.6, 0, 1) * 255);
      data[o + 3] = 255;
    }
  g.putImageData(image, 0, 0);
  return canvas;
}

export function seaChart(art: BoardArt) {
  const { x0, x1, z0, z1 } = CHART, rng = makeRng(88);
  art.noPour([[x0, z0], [x1, z0], [x1, z1], [x0, z1]]);
  const ink = (fn: (g: Ctx) => void) => art.draw('copper', (g) => {
    g.lineCap = 'round';
    g.lineJoin = 'round';
    fn(g);
  });
  const text = (t: string, x: number, z: number, size: number, o: { rot?: number; font?: string; style?: string; spacing?: number; align?: CanvasTextAlign } = {}) => ink((g) => {
    g.translate(x, z);
    if (o.rot) g.rotate(o.rot);
    g.scale(size / 100, size / 100);
    g.font = `${o.style ?? 'italic 500'} 100px ${o.font ?? SERIF}`;
    g.textAlign = o.align ?? 'center';
    g.textBaseline = 'middle';
    g.letterSpacing = `${(o.spacing ?? 0) * 100}px`;
    g.fillText(t, (o.align ?? 'center') === 'center' ? (o.spacing ?? 0) * 50 : 0, 0);
    g.letterSpacing = '0px';
  });

  // ---- Land, flaches Wasser, Tiefenlinien -------------------------------------
  const px = art.scale / 2;
  const sand = area(px, 2, (d) => -d), shallow = area(px, 1, (d) => Math.min(d, 1.0 - d));
  art.draw('silk', (g) => g.drawImage(sand, x0, z0, x1 - x0, z1 - z0));
  art.draw('pad', (g) => g.drawImage(shallow, x0, z0, x1 - x0, z1 - z0));
  for (const [level, w] of [[0, 0.05], [1.0, 0.024], [2.1, 0.018], [3.4, 0.018], [5.0, 0.018]] as const) {
    const lines = contour(level, 0.12);
    ink((g) => {
      g.lineWidth = w;
      g.beginPath();
      for (const [a, b] of lines) {
        g.moveTo(a[0], a[1]);
        g.lineTo(b[0], b[1]);
      }
      g.stroke();
    });
  }

  // ---- Gradnetz und Rahmen mit Maßstab ------------------------------------------
  const fx0 = 0.3, fx1 = x1 - 0.42, fz0 = z0 + 0.42, fz1 = z1 - 0.42, T = 0.16;
  ink((g) => {
    g.lineWidth = 0.011;
    g.beginPath();
    for (let x = 5; x < fx1; x += 5) {
      g.moveTo(x, fz0);
      g.lineTo(x, fz1);
    }
    for (let z = -10; z < fz1; z += 5) {
      g.moveTo(fx0, z);
      g.lineTo(fx1, z);
    }
    g.stroke();
    g.lineWidth = 0.03;
    g.strokeRect(fx0, fz0, fx1 - fx0, fz1 - fz0);
    g.lineWidth = 0.016;
    g.strokeRect(fx0 + T, fz0 + T, fx1 - fx0 - 2 * T, fz1 - fz0 - 2 * T);
    // Abwechselnd gefüllte Felder, je 5 mm
    for (let i = 0; i * 0.5 < fx1 - fx0; i += 2) for (const z of [fz0, fz1 - T]) g.fillRect(fx0 + i * 0.5, z, Math.min(0.5, fx1 - fx0 - i * 0.5), T);
    for (let i = 0; i * 0.5 < fz1 - fz0; i += 2) for (const x of [fx0, fx1 - T]) g.fillRect(x, fz0 + i * 0.5, T, Math.min(0.5, fz1 - fz0 - i * 0.5));
  });
  for (let i = 1; i < 5; i++) for (const z of [fz0 + 0.34, fz1 - 0.34]) text(`${i * 5}°`, i * 5 + 0.08, z, 0.2, { font: SANS, style: '600', align: 'left' });
  for (let i = -2; i < 5; i++) text(`${Math.abs(i * 5)}°${i < 0 ? 'N' : 'S'}`, fx1 - 0.24, i * 5 - 0.16, 0.2, { font: SANS, style: '600', align: 'right' });

  // ---- Lotungen ---------------------------------------------------------------------
  const names: readonly (readonly [string, number, number, number, number?, number?])[] = [
    ['LEISER OZEAN', 7.4, 11.1, 0.66, 0, 0.2], ['GOLF VON LÜFTER', 19.2, -1.9, 0.6, -0.05, 0.12], ['PUMPENINSEL', TOWER.x, TOWER.z + 4.15, 0.3, 0, 0.08],
    ['KAP RADIATOR', 9.8, -11.15, 0.36, 0, 0.1], ['HAFEN STAUBDEPOT', 6.5, 19.3, 0.32, 0, 0.03], ['SSD-INSELN', 20.9, 19.55, 0.32, -0.1, 0.06],
    ['WOLLMAUSBANK', 21.3, 9.6, 0.34, 0.12, 0.06], ['JUMPER-ATOLL', 6.4, 16.2, 0.28, 0.06, 0.03], ['KABELSUND', 3.4, 7.7, 0.3, 1.35, 0.08],
    ['PLATINENKÜSTE', 0.72, 5.0, 0.24, -1.57, 0.1], ['LUFTINSEL', HUB_AT.x, HUB_AT.z + 2.02, 0.26, 0, 0.1],
  ];
  const free = (x: number, z: number) =>
    Math.hypot(x - COMPASS.x, z - COMPASS.z) > COMPASS.r + 0.5 && !(x > 16.2 && x < 23.6 && z > 2.2 && z < 7.2) && !(x > 3.6 && x < 11.4 && z > -9.9 && z < -5.4)
    && names.every(([t, a, b, s, r = 0, p = 0]) => {
      const half = t.length * s * (0.36 + p / 2), u = (x - a) * Math.cos(r) + (z - b) * Math.sin(r), v = (z - b) * Math.cos(r) - (x - a) * Math.sin(r);
      return Math.abs(u) > half + 0.25 || Math.abs(v) > s * 0.7 + 0.1;
    });
  for (let z = fz0 + 0.9; z < fz1 - 0.5; z += 1.25)
    for (let x = fx0 + 0.9; x < fx1 - 0.6; x += 1.55) {
      const a = x + rng.range(-0.42, 0.42), b = z + rng.range(-0.34, 0.34), d = sea(a, b);
      if (d < 0.35 || !free(a, b)) continue;
      const deep = d * 2.6 + rng.range(0, 1.6), whole = Math.floor(deep);
      text(String(whole), a, b, 0.21, { font: SANS, style: 'italic 500' });
      if (whole < 7) text(String(Math.floor((deep - whole) * 10)), a + 0.115, b + 0.055, 0.13, { font: SANS, style: 'italic 500' });
    }
  for (const [t, x, z, s, rot = 0, spacing = 0] of names) text(t, x, z, s, { rot, spacing });

  // ---- Kompassrose ---------------------------------------------------------------------
  compass(ink, text);
  routes(ink);
  monster(ink, text);

  // ---- Titel -------------------------------------------------------------------------------
  ink((g) => {
    g.lineWidth = 0.03;
    g.strokeRect(16.7, 2.7, 6.4, 3.9);
    g.lineWidth = 0.014;
    g.strokeRect(16.82, 2.82, 6.16, 3.66);
    g.fillRect(18.3, 4.72, 3.2, 0.022);
    // Maßstab
    for (let i = 0; i < 4; i++) g.fillRect(17.9 + i, 6.02, 0.5, 0.09);
    g.lineWidth = 0.014;
    g.strokeRect(17.9, 6.02, 4, 0.09);
  });
  text('SEEKARTE Nr. 4', 19.9, 3.3, 0.36, { style: '700', spacing: 0.06 });
  text('Die Tischplatte', 19.9, 4.14, 0.7);
  text('Tiefen in Millimetern Staub', 19.9, 5.02, 0.24);
  text('Vermessen von einem Roboter, 2024', 19.9, 5.42, 0.18);
  text('0', 17.9, 5.86, 0.15, { font: SANS, style: '600' });
  text('4 cm', 21.9, 5.86, 0.15, { font: SANS, style: '600' });
}

type Ink = (fn: (g: Ctx) => void) => void;
type Text = (t: string, x: number, z: number, size: number, o?: { rot?: number; font?: string; style?: string; spacing?: number }) => void;

/** Große Windrose mit Gradring: das Erste, was unter dem Staub zum Vorschein kommt */
function compass(ink: Ink, text: Text) {
  const { x, z, r } = COMPASS;
  ink((g) => {
    g.translate(x, z);
    for (const [k, w] of [[1, 0.035], [0.94, 0.012], [0.8, 0.02], [0.46, 0.012], [0.13, 0.03]] as const) {
      g.lineWidth = w;
      g.beginPath();
      g.arc(0, 0, r * k, 0, TAU);
      g.stroke();
    }
    for (let i = 0; i < 180; i++) {
      const a = (i / 180) * TAU, c = Math.cos(a), s = Math.sin(a), long = i % 15 === 0 ? 0.8 : i % 5 === 0 ? 0.87 : 0.905;
      g.lineWidth = i % 5 ? 0.01 : 0.02;
      g.beginPath();
      g.moveTo(c * r * 0.94, s * r * 0.94);
      g.lineTo(c * r * long, s * r * long);
      g.stroke();
    }
    // Strahlen: lange Haupt-, kürzere Nebenrichtungen, je eine Hälfte gefüllt
    const ray = (a: number, len: number, wide: number) => {
      g.save();
      g.rotate(a);
      g.lineWidth = 0.02;
      for (const s of [-1, 1]) {
        g.beginPath();
        g.moveTo(0, -len);
        g.lineTo(s * wide, -wide);
        g.lineTo(0, 0);
        g.closePath();
        if (s > 0) g.fill();
        g.stroke();
      }
      g.restore();
    };
    for (let i = 0; i < 8; i++) ray((i / 8) * TAU + TAU / 16, r * 0.42, r * 0.045);
    for (let i = 0; i < 4; i++) ray((i / 4) * TAU + TAU / 8, r * 0.58, r * 0.09);
    for (let i = 0; i < 4; i++) ray((i / 4) * TAU, r * 0.79, r * 0.125);
  });
  // Lilie im Norden
  ink((g) => {
    g.translate(x, z - r * 1.13);
    g.scale(0.34, 0.34);
    g.beginPath();
    g.moveTo(0, -1.2);
    g.bezierCurveTo(0.75, -0.4, 0.35, 0.3, 0.16, 0.62);
    g.lineTo(-0.16, 0.62);
    g.bezierCurveTo(-0.35, 0.3, -0.75, -0.4, 0, -1.2);
    g.fill();
    for (const s of [-1, 1]) {
      g.lineWidth = 0.2;
      g.beginPath();
      g.moveTo(s * 0.22, 0.6);
      g.bezierCurveTo(s * 0.5, -0.1, s * 1.15, -0.5, s * 1.08, 0.14);
      g.stroke();
    }
    g.fillRect(-0.62, 0.52, 1.24, 0.16);
  });
  for (const [t, a] of [['O', 0.25], ['S', 0.5], ['W', 0.75]] as const) text(t, x + Math.sin(a * TAU) * r * 1.13, z - Math.cos(a * TAU) * r * 1.13, 0.5, { style: '700' });
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    text(String(i * 30), x + Math.sin(a) * r * 0.725, z - Math.cos(a) * r * 0.725, 0.17, { font: SANS, style: '600', rot: a });
  }
}

/** Gestrichelte Routen, Anker am Hafen und die Lichtkreise des Leuchtturms */
function routes(ink: Ink) {
  ink((g) => {
    g.lineWidth = 0.034;
    g.setLineDash([0.17, 0.15]);
    g.beginPath();
    g.moveTo(DOCK_AT.x, 17.9);
    g.bezierCurveTo(4.6, 12.0, 10.8, 14.6, 11.7, 9.8);
    g.bezierCurveTo(12.4, 7.4, 15.6, 4.6, 15.4, 1.0);
    g.bezierCurveTo(15.2, -2.0, 16.2, -3.6, 17.6, -4.4);
    g.stroke();
    g.beginPath();
    g.moveTo(11.7, 9.8);
    g.bezierCurveTo(13.2, 17.4, 16.2, 16.4, 19.6, 16.6);
    g.stroke();
    g.lineWidth = 0.016;
    g.setLineDash([0.06, 0.07]);
    for (const [r, a, b] of [[6.4, 0.15, 1.25], [6.75, 0.4, 1.5], [6.4, 3.9, 5.3]] as const) {
      g.beginPath();
      g.arc(TOWER.x, TOWER.z, r, a, b);
      g.stroke();
    }
    g.setLineDash([]);
    // Anker
    g.translate(DOCK_AT.x + 1.9, 18.0);
    g.lineWidth = 0.055;
    g.beginPath();
    g.arc(0, -0.34, 0.09, 0, TAU);
    g.moveTo(0, -0.25);
    g.lineTo(0, 0.36);
    g.moveTo(-0.17, -0.12);
    g.lineTo(0.17, -0.12);
    g.moveTo(-0.34, 0.08);
    g.quadraticCurveTo(-0.26, 0.36, 0, 0.38);
    g.quadraticCurveTo(0.26, 0.36, 0.34, 0.08);
    g.stroke();
  });
}

/** Wo auf alten Karten Drachen lauern, wohnen hier die Wollmäuse */
function monster(ink: Ink, text: Text) {
  const rng = makeRng(31);
  ink((g) => {
    g.translate(7.4, -8.0);
    const ball = (x: number, y: number, r: number, n: number) => {
      g.lineWidth = 0.018;
      for (let i = 0; i < n; i++) {
        const a = rng() * TAU, b = a + rng.range(0.9, 2.4), k = r * rng.range(0.55, 1.05);
        g.beginPath();
        g.ellipse(x + rng.range(-0.1, 0.1) * r, y + rng.range(-0.1, 0.1) * r, k, k * rng.range(0.55, 1), rng() * TAU, a, b);
        g.stroke();
      }
    };
    // drei Buckel tauchen aus den Wellen auf
    ball(-1.9, 0.1, 0.62, 34);
    ball(-0.6, 0.0, 0.78, 44);
    ball(0.95, -0.25, 0.98, 60);
    g.beginPath();
    for (const s of [-0.28, 0.28]) {
      g.moveTo(1.08 + s + 0.11, -0.42);
      g.arc(1.08 + s, -0.42, 0.11, 0, TAU);
    }
    g.fill();
    g.lineWidth = 0.05;
    for (const s of [-1, 1]) {
      g.beginPath();
      g.moveTo(1.0 + s * 0.3, -1.12);
      g.quadraticCurveTo(1.0 + s * 0.75, -1.6, 1.0 + s * 0.62, -1.02);
      g.stroke();
    }
    g.lineWidth = 0.03;
    for (let j = 0; j < 3; j++) {
      g.beginPath();
      for (let i = 0; i <= 11 - j * 2; i++) {
        const x = -2.9 + j * 0.35 + i * 0.46;
        if (!i) g.moveTo(x, 0.62 + j * 0.24);
        else g.quadraticCurveTo(x - 0.23, 0.44 + j * 0.24, x, 0.62 + j * 0.24);
      }
      g.stroke();
    }
  });
  text('HIC SUNT WOLLMÄUSE', 7.4, -6.1, 0.34, { spacing: 0.05 });
}
