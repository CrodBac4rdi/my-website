import * as THREE from 'three';
import { makeRng } from '../core/math';
import type { PcbArt } from '../render/surface';
import type { Rect } from '../world/heightfield';
import type { P2 } from './meshBuilder';

type Op = (g: CanvasRenderingContext2D) => void;
type Phase = 'pour' | 'clear' | 'copper' | 'pad' | 'silk' | 'cut' | 'hole' | 'gold';
type M = readonly [number, number, number, number, number, number];

export interface BoardArtOptions {
  maskOverCopper: number;
  maskOverGlass: number;
  /** Papieretikett statt Platine: matt, glatt bedruckt, ohne Glasgewebe */
  paper?: boolean;
  /** Mehrfarbiger Druck auf lackierter Platte: Farbe für „pad“ (unter den Linien) und für „silk“ */
  inks?: readonly [pad: number, silk: number];
}

const CLEAR = 0.024;

/**
 * Zeichnet die Platine wie ein Layoutprogramm: Massefläche, Freistellungen,
 * Leiterbahnen, Pads, Durchkontaktierungen, Siebdruck. Alle Maße in cm.
 * Rot = Kupfer, Grün = blankes Metall, Blau = Siebdruck.
 */
export class BoardArt {
  readonly scale: number;
  private readonly ops: Record<Phase, Op[]> = { pour: [], clear: [], copper: [], pad: [], silk: [], cut: [], hole: [], gold: [] };
  private m: M = [1, 0, 0, 1, 0, 0];
  private readonly stack: M[] = [];
  /** Mittelpunkte aller Durchkontaktierungen (Weltkoordinaten), verhindert Überlappung */
  private readonly vias: P2[] = [];

  constructor(readonly rect: Rect, readonly width: number, private readonly opt: BoardArtOptions) {
    this.scale = width / (rect.x1 - rect.x0);
  }

  /** Lokales System, Drehung wie rotation.y in three.js. */
  at(x: number, z: number, rot: number, fn: () => void) {
    const [a, b, c, d, e, f] = this.m;
    const co = Math.cos(-rot), si = Math.sin(-rot);
    this.stack.push(this.m);
    this.m = [a * co + c * si, b * co + d * si, -a * si + c * co, -b * si + d * co, a * x + c * z + e, b * x + d * z + f];
    fn();
    this.m = this.stack.pop()!;
  }

  private world(x: number, z: number): P2 {
    const [a, b, c, d, e, f] = this.m;
    return [a * x + c * z + e, b * x + d * z + f];
  }

  private add(phase: Phase, draw: Op) {
    const m = this.m;
    this.ops[phase].push((g) => {
      g.transform(m[0], m[1], m[2], m[3], m[4], m[5]);
      draw(g);
    });
  }

  // ---- Kupfer ---------------------------------------------------------------

  /** Leiterbahn mit runden Ecken */
  trace(pts: readonly P2[], w = 0.018, clear = CLEAR) {
    const path = (g: CanvasRenderingContext2D) => {
      g.beginPath();
      pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
      g.lineJoin = 'round';
      g.lineCap = 'round';
    };
    this.add('clear', (g) => {
      path(g);
      g.lineWidth = w + clear * 2;
      g.stroke();
    });
    this.add('copper', (g) => {
      path(g);
      g.lineWidth = w;
      g.stroke();
    });
  }

  /**
   * Bündel paralleler Leiterbahnen entlang eines Pfads. `ends`: Durchkontaktierungen
   * am Anfang (a) und/oder Ende (b), versetzt wie im echten Layout.
   */
  bus(pts: readonly P2[], n: number, o: { w?: number; gap?: number; pair?: number; ends?: '' | 'a' | 'b' | 'ab'; stagger?: number; via?: { r: number; hole: number; open?: boolean } } = {}) {
    const w = o.w ?? 0.018, pitch = w + (o.gap ?? 0.02);
    const dirs = pts.slice(1).map((p, i) => {
      const dx = p[0] - pts[i][0], dz = p[1] - pts[i][1];
      const l = Math.hypot(dx, dz) || 1;
      return [dx / l, dz / l] as const;
    });
    for (let k = 0; k < n; k++) {
      // `pair`: Abstand zwischen Leitungspaaren (Hochgeschwindigkeitssignale)
      const off = (k - (n - 1) / 2) * pitch + (o.pair ? (Math.floor(k / 2) - (n / 2 - 1) / 2) * o.pair : 0);
      const lane: P2[] = pts.map((p, i) => {
        const a = dirs[Math.max(0, i - 1)], b = dirs[Math.min(dirs.length - 1, i)];
        const nx = -(a[1] + b[1]), nz = a[0] + b[0];
        const l = Math.hypot(nx, nz) || 1;
        const c = Math.max(0.35, (nx * -a[1] + nz * a[0]) / l);
        return [p[0] + (nx / l) * (off / c), p[1] + (nz / l) * (off / c)];
      });
      const st = o.stagger ?? 0.07;
      const ends = o.ends ?? '';
      if (ends.includes('a')) {
        const s = ((k % 3) + 1) * st;
        lane[0] = [lane[0][0] - dirs[0][0] * s, lane[0][1] - dirs[0][1] * s];
        this.via(lane[0][0], lane[0][1], o.via);
      }
      if (ends.includes('b')) {
        const s = (((k + 1) % 3) + 1) * st;
        const d = dirs[dirs.length - 1], e = lane[lane.length - 1];
        lane[lane.length - 1] = [e[0] + d[0] * s, e[1] + d[1] * s];
        this.via(lane[lane.length - 1][0], lane[lane.length - 1][1], o.via);
      }
      this.trace(lane, w);
    }
  }

  /** Laufzeitausgleich: Schlangenlinie von a nach b */
  meander(a: P2, b: P2, amp: number, pitch = 0.055, w = 0.014) {
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const len = Math.hypot(dx, dz);
    const ux = dx / len, uz = dz / len;
    const n = Math.max(1, Math.floor(len / (pitch * 2)));
    const s0 = (len - n * pitch * 2) / 2;
    const P = (s: number, t: number): P2 => [a[0] + ux * s - uz * t, a[1] + uz * s + ux * t];
    const pts: P2[] = [a, P(s0, 0)];
    const c = Math.min(pitch * 0.35, 0.014);
    for (let i = 0; i < n; i++) {
      const s = s0 + i * pitch * 2;
      pts.push(P(s, amp - c), P(s + c, amp), P(s + pitch - c, amp), P(s + pitch, amp - c));
      pts.push(P(s + pitch, -amp + c), P(s + pitch + c, -amp), P(s + pitch * 2 - c, -amp), P(s + pitch * 2, -amp + c));
    }
    pts.push(P(len - s0, 0), b);
    this.trace(pts, w, 0.015);
  }

  /** Durchkontaktierung, vom Lack überdeckt */
  via(x: number, z: number, o: { r?: number; hole?: number; ground?: boolean; open?: boolean } = {}) {
    const r = o.r ?? 0.026, h = o.hole ?? 0.013;
    const [wx, wz] = this.world(x, z);
    for (const v of this.vias) if (Math.abs(v[0] - wx) < r * 2 && Math.abs(v[1] - wz) < r * 2) return;
    this.vias.push([wx, wz]);
    const dot = (rr: number): Op => (g) => {
      g.beginPath();
      g.arc(x, z, rr, 0, 7);
      g.fill();
    };
    if (!o.ground) this.add('clear', dot(r + CLEAR * 0.8));
    this.add('copper', dot(r));
    if (o.open) this.add('pad', dot(r));
    this.add('hole', dot(h));
  }

  /** Lötpad. `relief`: über Stege mit der Massefläche verbunden */
  pad(x: number, z: number, w: number, d: number, o: { round?: number; gold?: boolean; relief?: boolean; clear?: number } = {}) {
    const rr = Math.min(o.round ?? Math.min(w, d) * 0.18, w / 2, d / 2);
    const box = (e: number): Op => (g) => {
      g.beginPath();
      g.roundRect(x - w / 2 - e, z - d / 2 - e, w + 2 * e, d + 2 * e, rr + e * 0.7);
      g.fill();
    };
    const c = o.clear ?? CLEAR;
    this.add('clear', box(c));
    this.add('copper', box(0));
    this.add('pad', box(0));
    this.add('cut', box(0.012));
    if (o.gold) this.add('gold', box(0.006));
    if (o.relief) {
      this.add('copper', (g) => {
        const t = Math.max(0.014, Math.min(w, d) * 0.22);
        g.fillRect(x - w / 2 - c * 1.4, z - t / 2, w + c * 2.8, t);
        g.fillRect(x - t / 2, z - d / 2 - c * 1.4, t, d + c * 2.8);
      });
    }
  }

  padRound(x: number, z: number, r: number, o: { hole?: number; gold?: boolean; ground?: boolean } = {}) {
    const dot = (rr: number): Op => (g) => {
      g.beginPath();
      g.arc(x, z, rr, 0, 7);
      g.fill();
    };
    if (!o.ground) this.add('clear', dot(r + CLEAR));
    this.add('copper', dot(r));
    this.add('pad', dot(r));
    this.add('cut', dot(r + 0.012));
    if (o.gold) this.add('gold', dot(r + 0.006));
    if (o.hole) this.add('hole', dot(o.hole));
  }

  /** Bohrung ohne Kupfer */
  drill(x: number, z: number, r: number) {
    const dot = (rr: number): Op => (g) => {
      g.beginPath();
      g.arc(x, z, rr, 0, 7);
      g.fill();
    };
    this.add('clear', dot(r + 0.04));
    this.add('hole', dot(r));
  }

  /** Bereich ohne Massefläche */
  noPour(poly: readonly P2[]) {
    this.add('clear', (g) => {
      g.beginPath();
      poly.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
      g.fill();
    });
  }

  /** Trennfuge zwischen zwei Kupferflächen */
  split(pts: readonly P2[], w = 0.035) {
    this.add('clear', (g) => {
      g.beginPath();
      pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
      g.lineWidth = w;
      g.lineJoin = 'round';
      g.stroke();
    });
  }

  // ---- Siebdruck --------------------------------------------------------------

  line(pts: readonly P2[], w = 0.014, close = false) {
    this.add('silk', (g) => {
      g.beginPath();
      pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
      if (close) g.closePath();
      g.lineWidth = w;
      g.lineJoin = 'round';
      g.lineCap = 'round';
      g.stroke();
    });
  }

  rectLine(x: number, z: number, w: number, d: number, lw = 0.014) {
    this.line([[x - w / 2, z - d / 2], [x + w / 2, z - d / 2], [x + w / 2, z + d / 2], [x - w / 2, z + d / 2]], lw, true);
  }

  ring(x: number, z: number, r: number, lw = 0.014, a0 = 0, a1 = Math.PI * 2) {
    this.add('silk', (g) => {
      g.beginPath();
      g.arc(x, z, r, a0, a1);
      g.lineWidth = lw;
      g.stroke();
    });
  }

  fill(poly: readonly P2[]) {
    this.add('silk', (g) => {
      g.beginPath();
      poly.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
      g.fill();
    });
  }

  dot(x: number, z: number, r = 0.02) {
    this.add('silk', (g) => {
      g.beginPath();
      g.arc(x, z, r, 0, 7);
      g.fill();
    });
  }

  text(t: string, x: number, z: number, size: number, o: { align?: CanvasTextAlign; weight?: number; rot?: number; font?: string; spacing?: number } = {}) {
    this.add('silk', (g) => {
      g.translate(x, z);
      if (o.rot) g.rotate(-o.rot);
      // Canvas mag keine winzigen Schriftgrößen → groß setzen und verkleinern
      const k = size / 100;
      g.scale(k, k);
      g.font = `${o.weight ?? 600} 100px ${o.font ?? '"Helvetica Neue", Arial, sans-serif'}`;
      g.textAlign = o.align ?? 'center';
      g.textBaseline = 'middle';
      if (o.spacing) g.letterSpacing = `${o.spacing * 100}px`;
      g.fillText(t, 0, 0);
      if (o.spacing) g.letterSpacing = '0px';
    });
  }

  draw(phase: Phase, fn: Op) {
    this.add(phase, fn);
  }

  // ---- Ausgabe ------------------------------------------------------------------

  build(maxAnisotropy: number, seed: number): PcbArt {
    const { rect, scale } = this;
    const W = this.width, H = Math.round((rect.z1 - rect.z0) * scale);
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const g = canvas.getContext('2d')!;
    const run = (cv: CanvasRenderingContext2D, s: number, phase: Phase, color: string, op: GlobalCompositeOperation) => {
      cv.globalCompositeOperation = op;
      cv.fillStyle = cv.strokeStyle = color;
      for (const d of this.ops[phase]) {
        cv.save();
        cv.setTransform(s, 0, 0, s, -rect.x0 * s, -rect.z0 * s);
        d(cv);
        cv.restore();
      }
    };
    g.fillStyle = '#ff0000';
    g.fillRect(0, 0, W, H);
    run(g, scale, 'pour', '#ff0000', 'lighter');
    run(g, scale, 'clear', '#00ffff', 'multiply');
    run(g, scale, 'copper', '#ff0000', 'lighter');
    run(g, scale, 'pad', '#ffff00', 'lighter');
    run(g, scale, 'silk', '#0000ff', 'lighter');
    run(g, scale, 'cut', '#ffff00', 'multiply');
    this.stitch(canvas, seed);
    // nachträglich gesetzte Massevias
    const A = Math.round(W / 2), B = Math.round(H / 2);
    const aux = document.createElement('canvas');
    aux.width = A;
    aux.height = B;
    const a = aux.getContext('2d')!;
    a.fillStyle = '#000';
    a.fillRect(0, 0, A, B);
    run(a, scale / 2, 'hole', '#ff0000', 'lighter');
    run(a, scale / 2, 'gold', '#00ff00', 'lighter');
    const make = (c: HTMLCanvasElement) => {
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.NoColorSpace;
      t.flipY = false;
      t.generateMipmaps = true;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping;
      t.anisotropy = Math.min(8, maxAnisotropy);
      t.onUpdate = () => {
        // Bild liegt jetzt auf der Grafikkarte, Arbeitsspeicher freigeben
        c.width = c.height = 1;
        t.onUpdate = null;
      };
      return t;
    };
    return {
      art: make(canvas), aux: make(aux),
      rect: new THREE.Vector4(rect.x0, rect.z0, 1 / (rect.x1 - rect.x0), 1 / (rect.z1 - rect.z0)),
      size: new THREE.Vector2(W, H),
      maskOverCopper: new THREE.Color(this.opt.maskOverCopper),
      maskOverGlass: new THREE.Color(this.opt.maskOverGlass),
      paper: this.opt.paper || this.opt.inks ? 1 : 0,
      inks: this.opt.inks?.map((c) => new THREE.Color(c)),
    };
  }

  /** Massevias überall dort, wo die Kupferfläche noch frei ist. */
  private stitch(canvas: HTMLCanvasElement, seed: number) {
    const f = 10;
    const s = document.createElement('canvas');
    const w = Math.round((this.rect.x1 - this.rect.x0) * 100 / f * 2.5), h = Math.round((this.rect.z1 - this.rect.z0) * 100 / f * 2.5);
    s.width = w;
    s.height = h;
    const g = s.getContext('2d', { willReadFrequently: true })!;
    g.imageSmoothingQuality = 'high';
    g.drawImage(canvas, 0, 0, w, h);
    const d = g.getImageData(0, 0, w, h).data;
    const rng = makeRng(seed);
    const px = w / (this.rect.x1 - this.rect.x0);
    const free = (x: number, z: number) => {
      const i = Math.round((x - this.rect.x0) * px), j = Math.round((z - this.rect.z0) * px);
      for (let b = -1; b <= 1; b++)
        for (let a = -1; a <= 1; a++) {
          const k = (Math.max(0, Math.min(h - 1, j + b)) * w + Math.max(0, Math.min(w - 1, i + a))) * 4;
          if (d[k] < 250 || d[k + 1] > 4 || d[k + 2] > 4) return false;
        }
      return true;
    };
    for (let z = this.rect.z0 + 0.12; z < this.rect.z1; z += 0.27)
      for (let x = this.rect.x0 + 0.12; x < this.rect.x1; x += 0.27) {
        const a = x + rng.range(-0.05, 0.05), b = z + rng.range(-0.05, 0.05);
        if (rng.chance(0.8) && free(a, b)) this.via(a, b, { ground: true, r: 0.024 });
      }
  }
}
