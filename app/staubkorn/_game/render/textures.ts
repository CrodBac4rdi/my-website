import * as THREE from 'three';
import { clamp, clamp01, makeRng, Noise2, smoothstep } from '../core/math';

/**
 * Mikrostrukturen als Texture-Array: R/G = Gefälle, B = Höhe, A = Hohlraum.
 * Reihenfolge wie PATTERN in build/meshBuilder.ts.
 */
export function makeDetailTexture(size: number): THREE.DataArrayTexture {
  const layers = 9;
  const n = new Noise2(41);
  const n2 = new Noise2(97);
  const S = size;
  const wood = (x: number, y: number) => {
    const ring = Math.sin(Math.PI * 2 * (7 * y + 0.9 * n.get(x * 1.3, y * 4, 4) + 0.35 * n2.get(x * 3, y * 8, 8)));
    const pore = smoothstep(0.34, 0.7, n2.get(x * 20 + 7, y * 128, 128));
    return 0.13 * ring * (0.75 + 0.5 * n2.get(x * 2, y * 5, 5)) + 0.24 * n.get(x * 2.2, y * 40, 40) + 0.2 * n2.get(x * 5, y * 110, 110) - 0.34 * pore;
  };
  const fields: ((x: number, y: number) => number)[] = [
    // 0 glatt: nur ein Hauch Unruhe
    (x, y) => 0.5 + 0.12 * n.fbm(x * 6, y * 6, 3, 6),
    // 1 Spritzguss-Narbung
    (x, y) => 0.55 + 0.5 * n.fbm(x * 34, y * 34, 3, 34) + 0.12 * (n.worley(x * 26, y * 26, 26) - 0.45),
    // 2 gebürstet: Riefen entlang x
    (x, y) => 0.5 + 0.42 * n.get(x * 3, y * 90, 90) * 0.7 + 0.35 * n2.get(x * 5, y * 160, 160),
    // 3 gestrahlt / Ferrit / Vergussmasse: körnig
    (x, y) => 0.35 + 0.75 * n.worley(x * 42, y * 42, 42) + 0.16 * n2.get(x * 80, y * 80, 80),
    // 4 glatt mit Kratzern (unten ergänzt)
    (x, y) => 0.6 + 0.07 * n.fbm(x * 5, y * 5, 4, 5),
    // 5 Geflechtschlauch
    (x, y) => {
      const u = x * 10, v = y * 10;
      const a = (((u + v) % 1) + 1) % 1, b = (((u - v) % 1) + 1) % 1;
      const over = (Math.floor(u + v) + Math.floor(u - v)) & 1;
      const ha = Math.sin(a * Math.PI), hb = Math.sin(b * Math.PI);
      const thread = 0.12 * Math.sin((over ? a : b) * Math.PI * 8);
      return clamp01(0.18 + 0.62 * (over ? ha * 0.95 : hb * 0.95) + thread * (over ? ha : hb));
    },
    // 6 Gummi
    (x, y) => 0.5 + 0.28 * n.fbm(x * 24, y * 24, 4, 24),
    // 7 Pulverlack / Orangenhaut
    (x, y) => 0.5 + 0.5 * n.fbm(x * 14, y * 14, 2, 14),
    // 8 Holz entlang x: Jahresringe, Fasern, Poren. Zwei Muster überblenden, damit sich die Kachel schließt
    (x, y) => (wood(x, y) * (1 - x) + wood(x - 1, y) * x) / Math.hypot(1 - x, x) + 0.56,
  ];
  const data = new Uint8Array(S * S * 4 * layers);
  const h = new Float32Array(S * S);
  const rng = makeRng(5);
  for (let l = 0; l < layers; l++) {
    const f = fields[l];
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) h[y * S + x] = f(x / S, y / S);
    if (l === 4) {
      for (let k = 0; k < 90; k++) {
        const a = rng() * Math.PI;
        const len = rng.range(0.05, 0.7) * S;
        let px = rng() * S, py = rng() * S;
        const depth = rng.range(0.05, 0.3);
        const bend = rng.range(-0.004, 0.004);
        for (let i = 0; i < len; i++) {
          const q = a + bend * i;
          px += Math.cos(q);
          py += Math.sin(q);
          const ix = ((Math.round(px) % S) + S) % S, iy = ((Math.round(py) % S) + S) % S;
          h[iy * S + ix] -= depth * Math.sin((i / len) * Math.PI);
        }
      }
    }
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const i = y * S + x;
        const xp = y * S + ((x + 1) % S), xm = y * S + ((x + S - 1) % S);
        const yp = ((y + 1) % S) * S + x, ym = ((y + S - 1) % S) * S + x;
        const gx = (h[xp] - h[xm]) * 2.2, gy = (h[yp] - h[ym]) * 2.2;
        const cav = h[i] - 0.25 * (h[xp] + h[xm] + h[yp] + h[ym]);
        const o = (l * S * S + i) * 4;
        data[o] = clamp(128 + gx * 127, 0, 255);
        data[o + 1] = clamp(128 + gy * 127, 0, 255);
        data[o + 2] = clamp(h[i] * 255, 0, 255);
        data[o + 3] = clamp(128 + cav * 420, 0, 255);
      }
    }
  }
  const t = new THREE.DataArrayTexture(data, S, S, layers);
  t.format = THREE.RGBAFormat;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

/**
 * Der Staubfilz als kachelbare Textur, aus tausenden gezeichneten Fasern:
 * R = Höhe der obersten Faser, G = Helligkeit der Faser, B = Krümel, A = grobe Klumpen.
 * Zweite Textur: RG = Normale, B = Tiefe zwischen den Fasern.
 */
export function makeFeltTextures(size: number): { felt: THREE.DataTexture; normal: THREE.DataTexture } {
  const rng = makeRng(1234);
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.fillStyle = 'rgb(18,110,0)';
  g.fillRect(0, 0, size, size);
  g.lineCap = 'round';
  const k = size / 1024;
  const count = 7600;
  const wrapDraw = (minX: number, minY: number, maxX: number, maxY: number, draw: () => void) => {
    for (let oy = -1; oy <= 1; oy++) {
      for (let ox = -1; ox <= 1; ox++) {
        if (maxX + ox * size < 0 || minX + ox * size > size || maxY + oy * size < 0 || minY + oy * size > size) continue;
        g.save();
        g.translate(ox * size, oy * size);
        draw();
        g.restore();
      }
    }
  };
  for (let i = 0; i < count; i++) {
    const t = i / count;
    // Fasern sammeln sich in Nestern statt gleichmäßig zu liegen
    const x = rng() * size, y = rng() * size;
    const a = rng() * Math.PI * 2;
    const len = rng.range(40, 230) * k * (t > 0.9 ? 1.5 : 1);
    const bend = rng.range(-1.5, 1.5);
    const x1 = x + Math.cos(a) * len * 0.35, y1 = y + Math.sin(a) * len * 0.35;
    const x2 = x1 + Math.cos(a + bend) * len * 0.35, y2 = y1 + Math.sin(a + bend) * len * 0.35;
    const x3 = x2 + Math.cos(a + bend * 2.1) * len * 0.3, y3 = y2 + Math.sin(a + bend * 2.1) * len * 0.3;
    const hgt = Math.round(24 + 222 * Math.pow(t, 0.9) + rng.range(-8, 8));
    let shade = 118 + rng.range(-46, 46);
    if (rng.chance(0.06)) shade = 230;
    if (rng.chance(0.05)) shade = 28;
    const w = rng.range(1.1, 2.7) * k * (rng.chance(0.08) ? 1.7 : 1);
    wrapDraw(Math.min(x, x1, x2, x3), Math.min(y, y1, y2, y3), Math.max(x, x1, x2, x3), Math.max(y, y1, y2, y3), () => {
      g.beginPath();
      g.moveTo(x, y);
      g.bezierCurveTo(x1, y1, x2, y2, x3, y3);
      // dunkler Saum darunter trennt die Fasern voneinander
      g.lineWidth = w + 1.6 * k;
      g.strokeStyle = `rgba(${Math.max(0, hgt - 34)},${Math.round(shade * 0.72)},0,0.55)`;
      g.stroke();
      g.lineWidth = w;
      g.strokeStyle = `rgb(${hgt},${Math.round(shade)},0)`;
      g.stroke();
    });
  }
  // Krümel und Hautschuppen
  for (let i = 0; i < 520; i++) {
    const x = rng() * size, y = rng() * size, r = rng.range(0.8, 3.4) * k * (rng.chance(0.07) ? 2 : 1);
    const v = rng.chance(0.6) ? rng.range(170, 255) : rng.range(60, 110);
    wrapDraw(x - r, y - r, x + r, y + r, () => {
      g.globalCompositeOperation = 'lighter';
      g.fillStyle = `rgb(0,0,${Math.round(v)})`;
      g.beginPath();
      g.ellipse(x, y, r, r * rng.range(0.55, 1), rng() * 3, 0, 7);
      g.fill();
    });
  }
  const src = g.getImageData(0, 0, size, size).data;
  const noise = new Noise2(77);
  const felt = new Uint8Array(size * size * 4);
  const norm = new Uint8Array(size * size * 4);
  const H = (x: number, y: number) => src[(((y + size) % size) * size + ((x + size) % size)) * 4];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const u = x / size, v = y / size;
      const lump = clamp01(0.5 + 0.62 * noise.fbm(u * 6, v * 6, 4, 6) + 0.3 * (0.52 - noise.worley(u * 8, v * 8, 8)));
      felt[i] = src[i];
      felt[i + 1] = src[i + 1];
      felt[i + 2] = src[i + 2];
      felt[i + 3] = Math.round(lump * 255);
      const gx = (H(x + 1, y) - H(x - 1, y)) / 255, gy = (H(x, y + 1) - H(x, y - 1)) / 255;
      norm[i] = clamp(128 - gx * 210, 0, 255);
      norm[i + 1] = clamp(128 - gy * 210, 0, 255);
      const r = 3;
      const avg = (H(x + r, y) + H(x - r, y) + H(x, y + r) + H(x, y - r)) / 4;
      norm[i + 2] = Math.round(255 * smoothstep(-70, 50, src[i] - avg));
      norm[i + 3] = 255;
    }
  }
  const make = (d: Uint8Array) => {
    const t = new THREE.DataTexture(d, size, size, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 4;
    t.needsUpdate = true;
    return t;
  };
  c.width = c.height = 0;
  return { felt: make(felt), normal: make(norm) };
}
