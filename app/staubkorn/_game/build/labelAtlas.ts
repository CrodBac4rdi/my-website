import * as THREE from 'three';
import type { UvRect } from './meshBuilder';

export type LabelDraw = (g: CanvasRenderingContext2D, w: number, h: number) => void;

/** Alle Beschriftungen (Laser, Siebdruck, Aufkleber) in einer Textur. Alpha = Farbauftrag. */
export class LabelAtlas {
  private readonly canvas = document.createElement('canvas');
  private readonly g: CanvasRenderingContext2D;
  /** Regale: jede Zeile nimmt nur Etiketten ähnlicher Höhe auf */
  private readonly rows: { x: number; y: number; h: number }[] = [];
  private y: number;
  private readonly cache = new Map<string, UvRect>();
  /** 1 = volle Auflösung (2048er Atlas) */
  readonly scale: number;
  /** Kleiner für Aufdrucke, die man nur von Weitem sieht */
  detail = 1;

  private readonly height: number;

  constructor(readonly size: number) {
    this.canvas.width = size;
    this.canvas.height = this.height = size * 1.5;
    this.g = this.canvas.getContext('2d')!;
    this.scale = size / 2048;
    // Ecke (0,0) bleibt leer: Vertices ohne Etikett zeigen dorthin.
    this.y = 16;
  }

  /** Größe in Pixeln bei voller Auflösung. Gleicher `key` → gleiches Etikett. */
  add(w: number, h: number, draw: LabelDraw, key?: string): UvRect {
    const hit = key ? this.cache.get(key) : undefined;
    if (hit) return hit;
    const r = this.draw(w, h, draw);
    if (key) this.cache.set(key, r);
    return r;
  }

  private draw(w: number, h: number, draw: LabelDraw): UvRect {
    const pw = Math.max(4, Math.round(w * this.scale * this.detail));
    const ph = Math.max(4, Math.round(h * this.scale * this.detail));
    const pad = Math.max(3, Math.round(8 * this.scale));
    // niedrigstes Regal, in das es ohne viel Verschnitt passt, sonst ein neues, sonst irgendeins
    const fits = this.rows.filter((r) => r.h >= ph && r.x + pw + pad <= this.size).sort((a, b) => a.h - b.h);
    let row = fits.find((r) => r.h <= ph * 1.25 + 6);
    if (!row && this.y + ph + pad <= this.height) {
      this.rows.push((row = { x: pad, y: this.y, h: ph }));
      this.y += ph + pad;
    }
    row ??= fits[0];
    if (!row) throw new Error('Staubkorn: Etiketten-Atlas ist voll.');
    const { x, y } = row;
    row.x += pw + pad;
    const g = this.g;
    g.save();
    g.beginPath();
    g.rect(x, y, pw, ph);
    g.clip();
    g.translate(x, y);
    g.scale(pw / w, ph / h);
    draw(g, w, h);
    g.restore();
    const e = 0.5;
    return [(x + e) / this.size, (y + e) / this.height, (x + pw - e) / this.size, (y + ph - e) / this.height];
  }

  /** Mehrzeilige Laserbeschriftung für Chips. */
  chip(lines: readonly string[], w: number, h: number, o: { color?: string; size?: number; dot?: boolean; logo?: number } = {}): UvRect {
    return this.add(w, h, (g, W, H) => {
      const color = o.color ?? 'rgba(196,200,204,0.72)';
      g.fillStyle = color;
      g.strokeStyle = color;
      if (o.dot !== false) {
        g.beginPath();
        g.arc(W * 0.1, H * 0.88, Math.min(W, H) * 0.045, 0, 7);
        g.fill();
      }
      const top = o.logo ? H * 0.4 : H * 0.16;
      if (o.logo) drawGlyph(g, W * 0.5, H * 0.24, H * 0.13, o.logo);
      const lh = (H * 0.92 - top) / lines.length;
      lines.forEach((t, i) => {
        const size = Math.min(lh * 0.86, o.size ?? 999);
        g.font = `${i === 0 ? 700 : 500} ${size}px "Arial Narrow", "Helvetica Neue", Arial, sans-serif`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(t, W / 2, top + lh * (i + 0.5), W * 0.84);
      });
    }, `chip|${lines.join('|')}|${w}|${h}|${o.color ?? ''}|${o.logo ?? 0}`);
  }

  texture(maxAnisotropy: number): THREE.Texture {
    const t = new THREE.CanvasTexture(this.canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    t.flipY = false;
    t.premultiplyAlpha = true;
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.anisotropy = Math.min(8, maxAnisotropy);
    return t;
  }

  /** Fürs Debuggen: aktueller Füllstand */
  get usage() {
    return this.y / this.height;
  }
}

/** Erfundene Zeichen statt echter Marken. */
export function drawGlyph(g: CanvasRenderingContext2D, x: number, y: number, r: number, kind: number) {
  g.save();
  g.translate(x, y);
  g.lineWidth = r * 0.26;
  g.beginPath();
  switch (kind) {
    case 1: // drei Wellen
      for (let i = -1; i <= 1; i++) {
        g.moveTo(-r * 1.2, i * r * 0.5);
        g.quadraticCurveTo(-r * 0.5, i * r * 0.5 - r * 0.45, 0, i * r * 0.5);
        g.quadraticCurveTo(r * 0.5, i * r * 0.5 + r * 0.45, r * 1.2, i * r * 0.5);
      }
      g.stroke();
      break;
    case 2: // Sechseck mit Kern
      for (let i = 0; i <= 6; i++) {
        const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
        if (i === 0) g.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      g.stroke();
      g.beginPath();
      g.arc(0, 0, r * 0.32, 0, 7);
      g.fill();
      break;
    case 3: // doppelter Winkel
      for (const o of [-0.45, 0.35]) {
        g.moveTo((o - 0.4) * r, -r * 0.8);
        g.lineTo((o + 0.4) * r, 0);
        g.lineTo((o - 0.4) * r, r * 0.8);
      }
      g.stroke();
      break;
    default: // Kreis mit Schnitt
      g.arc(0, 0, r * 0.8, 0.5, Math.PI * 2 - 0.5);
      g.moveTo(0, 0);
      g.lineTo(r, 0);
      g.stroke();
  }
  g.restore();
}
