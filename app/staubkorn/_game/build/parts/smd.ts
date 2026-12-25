import type { Kit } from '../kit';
import type { P2, Surface, UvRect } from '../meshBuilder';
import { roundRect } from '../meshBuilder';
import { glow, S } from '../surfaces';

/** Hohlkehle aus Lötzinn: läuft an der Stirnseite hoch, Mitte bei x = 0, steigt nach −x. */
export function fillet(k: Kit, w: number, h: number, d: number) {
  const n = k.fine ? 4 : 2;
  k.mesh.use(S.solder).grid(n, 4, (u, v) => {
    const e = 1 - Math.pow(Math.abs(u * 2 - 1), 4);
    const t = 1 - v;
    return [d * v, 0.002 + h * Math.pow(t, 2.1) * (0.35 + 0.65 * e), (u - 0.5) * w * (1 - 0.12 * v)];
  });
}

type Size = '0402' | '0603' | '0805' | '1206';
const SIZE: Record<Size, readonly [number, number, number, number]> = {
  // Länge, Breite, Höhe Widerstand, Höhe Kondensator
  '0402': [0.1, 0.05, 0.035, 0.05],
  '0603': [0.16, 0.08, 0.045, 0.08],
  '0805': [0.2, 0.125, 0.05, 0.12],
  '1206': [0.32, 0.16, 0.055, 0.13],
};

function twoPad(k: Kit, L: number, W: number, H: number, body: Surface, end: number, top?: UvRect) {
  for (const s of [-1, 1]) {
    k.art.pad(s * (L / 2 + end * 0.15), 0, end * 1.9, W * 1.12, { round: 0.008 });
    k.mesh.at(s * (L / 2 - end / 2), 0, 0, () => k.mesh.use(S.tin).box(end, H, W, { y: 0.003, bevel: Math.min(0.012, H * 0.25), openBottom: true }));
    k.mesh.at(s * (L / 2), 0, 0, () => fillet(k, W * 1.02, H * 0.72, end * 0.75), s > 0 ? 0 : Math.PI);
  }
  k.mesh.use(body).box(L - end * 2 + 0.004, H * 0.96, W * 0.97, { y: 0.003, bevel: Math.min(0.006, H * 0.2), top, openBottom: true });
  k.solid(L + end, W, H, { cap: false });
}

const CODES = ['103', '472', '101', '000', '220', '331', '104', '1002', '511', '4701'];

export function resistor(k: Kit, size: Size = '0402') {
  const [L, W, H] = SIZE[size];
  const code = k.rng.pick(CODES);
  const top = size === '0402' ? undefined : k.labels.add(60, 34, (g, w, h) => {
    g.fillStyle = 'rgba(226,228,226,0.85)';
    g.font = `600 ${h * 0.78}px Arial, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(code, w / 2, h / 2 + 1, w * 0.86);
  }, `r|${code}`);
  twoPad(k, L, W, H, S.resistor, L * 0.2, top);
}

export function ceramic(k: Kit, size: Size = '0402') {
  const [L, W, , H] = SIZE[size];
  twoPad(k, L, W, H, k.rng.pick([S.ceramicTan, S.ceramicTan, S.ceramicBrown, S.ceramicGrey]), L * 0.22);
}

export function tantalum(k: Kit) {
  const top = k.labels.add(120, 70, (g, w, h) => {
    g.fillStyle = 'rgba(120,58,8,0.9)';
    g.fillRect(0, 0, w * 0.2, h);
    g.font = `700 ${h * 0.4}px Arial, sans-serif`;
    g.textAlign = 'center';
    g.fillText('107', w * 0.6, h * 0.45);
    g.fillText('6J K', w * 0.6, h * 0.88);
  }, 'tantal');
  for (const s of [-1, 1]) {
    k.art.pad(s * 0.3, 0, 0.22, 0.26);
    k.mesh.at(s * 0.345, 0, 0, () => k.mesh.use(S.tin).box(0.05, 0.13, 0.22, { bevel: 0.012 }));
    k.mesh.at(s * 0.37, 0, 0, () => fillet(k, 0.22, 0.09, 0.06), s > 0 ? 0 : Math.PI);
  }
  k.mesh.use(S.tantal).box(0.66, 0.25, 0.41, { y: 0.02, bevel: 0.022, taper: 0.02, top });
  k.solid(0.72, 0.43, 0.27);
}

/** SMD-LED; leuchtet über uPower[slot] */
export function led(k: Kit, slot: number, color: number, gain = 2.2) {
  for (const s of [-1, 1]) {
    k.art.pad(s * 0.085, 0, 0.06, 0.09);
    k.mesh.at(s * 0.068, 0, 0, () => k.mesh.use(S.tin).box(0.03, 0.03, 0.085, { bevel: 0.006 }));
    k.mesh.at(s * 0.083, 0, 0, () => fillet(k, 0.08, 0.028, 0.03), s > 0 ? 0 : Math.PI);
  }
  k.mesh.use(S.ceramicWhite).box(0.13, 0.03, 0.08, { y: 0.003, bevel: 0.004 });
  k.mesh.use(glow(color, slot, gain)).box(0.1, 0.03, 0.076, { y: 0.032, bevel: 0.008, taper: 0.004 });
  k.solid(0.18, 0.08, 0.065, { cap: false });
}

/** Knickbeinchen, zeigt nach +x. h = Austrittshöhe */
export function gullLeg(k: Kit, h: number, len: number, width: number) {
  const t = 0.015;
  const p: P2[] = [[-0.01, h], [len * 0.22, h], [len * 0.42, h * 0.55], [len * 0.55, t / 2 + 0.003], [len, t / 2 + 0.002]];
  k.mesh.use(S.tin).strip(p, width, t);
}

export function sot23(k: Kit) {
  for (const [x, z] of [[-0.095, 0.12], [0.095, 0.12], [0, -0.12]] as const) {
    k.art.pad(x, z, 0.05, 0.07);
    k.mesh.at(x, 0, z * 0.55, () => gullLeg(k, 0.055, 0.08, 0.04), z > 0 ? -Math.PI / 2 : Math.PI / 2);
  }
  k.mesh.use(S.icDark).box(0.29, 0.09, 0.13, { y: 0.012, bevel: 0.01, taper: 0.008 });
  k.solid(0.3, 0.22, 0.1, { cap: false });
}

/** Zweireihiger Chip (SOIC/TSSOP), Beine an ±z */
export function soic(k: Kit, pins: number, lines: readonly string[], o: { w?: number; d?: number; h?: number; pitch?: number; logo?: number } = {}) {
  const n = pins / 2, pitch = o.pitch ?? 0.127;
  const w = o.w ?? n * pitch - 0.018, d = o.d ?? 0.39, h = o.h ?? 0.15;
  const legW = pitch * 0.33, leg = 0.105;
  for (let i = 0; i < n; i++) {
    const x = (i - (n - 1) / 2) * pitch;
    for (const s of [-1, 1]) {
      k.art.pad(x, s * (d / 2 + leg * 0.72), pitch * 0.5, leg * 1.35, { round: 0.008 });
      k.mesh.at(x, 0, s * (d / 2), () => gullLeg(k, h * 0.52, leg, legW), s > 0 ? -Math.PI / 2 : Math.PI / 2);
    }
  }
  k.mesh.use(S.icBlack).box(w, h - 0.015, d, { y: 0.015, bevel: 0.014, taper: 0.012, top: k.labels.chip(lines, 200, Math.round((200 * d) / w), { logo: o.logo }) });
  k.art.rectLine(0, 0, w + 0.02, d - 0.04, 0.012);
  k.art.dot(-w / 2 - 0.06, d / 2 + 0.09, 0.022);
  k.solid(w, d + leg * 1.6, Math.min(h, 0.125));
}

/** Quadratischer Chip mit Beinen rundum, samt Leiterbahn-Fächer */
export function lqfp(k: Kit, size: number, perSide: number, lines: readonly string[], o: { h?: number; logo?: number; fan?: number } = {}) {
  const h = o.h ?? 0.14, leg = 0.1;
  const pitch = (size * 0.86) / (perSide - 1);
  for (let side = 0; side < 4; side++) {
    k.mesh.at(0, 0, 0, () => k.art.at(0, 0, (side * Math.PI) / 2, () => {
      for (let i = 0; i < perSide; i++) {
        const z = (i - (perSide - 1) / 2) * pitch;
        const x0 = size / 2 + leg * 0.68;
        k.art.pad(x0, z, leg * 1.3, pitch * 0.56, { round: 0.004, clear: Math.min(0.018, pitch * 0.2) });
        k.mesh.at(size / 2, 0, z, () => gullLeg(k, h * 0.5, leg, pitch * 0.42));
        // Fächer: gerade raus, 45° aufspreizen, Durchkontaktierung
        const f = o.fan ?? 0;
        if (f > 0 && i % 7 !== 3) {
          const spread = z * 0.42;
          const L = f * (0.55 + 0.45 * ((i * 5) % 3) / 2);
          const xa = x0 + leg * 0.6;
          k.art.trace([[xa - 0.04, z], [xa + 0.05, z], [xa + 0.05 + Math.abs(spread), z + spread], [xa + 0.05 + Math.abs(spread) + L, z + spread]], 0.016, 0.014);
          k.art.via(xa + 0.05 + Math.abs(spread) + L, z + spread, { r: 0.022, hole: 0.011 });
        }
      }
    }), (side * Math.PI) / 2);
  }
  k.mesh.use(S.icBlack).box(size, h - 0.012, size, { y: 0.012, bevel: 0.016, taper: 0.012, top: k.labels.chip(lines, 300, 300, { logo: o.logo }) });
  const c = size / 2 + leg + 0.05;
  for (const [sx, sz] of [[-1, 1], [1, 1], [1, -1], [-1, -1]] as const) {
    k.art.line([[sx * c, sz * (c - 0.14)], [sx * c, sz * c], [sx * (c - 0.14), sz * c]], 0.016);
  }
  k.art.fill([[-c - 0.02, c + 0.02], [-c - 0.12, c + 0.02], [-c - 0.02, c + 0.12]]);
  k.solid(size + leg * 1.2, size + leg * 1.2, Math.min(h, 0.125));
}

/** Beinchenloser Chip (QFN/DFN) mit Lötkanten */
export function qfn(k: Kit, w: number, d: number, perX: number, perZ: number, lines: readonly string[], o: { h?: number; logo?: number; shiny?: boolean } = {}) {
  const h = o.h ?? 0.085;
  const row = (n: number, len: number, off: number, along: 'x' | 'z') => {
    for (let i = 0; i < n; i++) {
      const t = n > 1 ? (i / (n - 1) - 0.5) * len * 0.8 : 0;
      for (const s of [-1, 1]) {
        const x = along === 'x' ? t : s * off, z = along === 'x' ? s * off : t;
        const pw = along === 'x' ? 0.028 : 0.06, pd = along === 'x' ? 0.06 : 0.028;
        k.art.pad(x, z, pw, pd, { round: 0.006, clear: 0.014 });
        k.mesh.at(x * 0.985, 0, z * 0.985, () => k.mesh.use(S.solder).box(pw * 0.9, 0.022, pd * 0.8, { bevel: 0.008, taper: 0.006, openBottom: true }));
      }
    }
  };
  row(perX, w, d / 2 + 0.012, 'x');
  row(perZ, d, w / 2 + 0.012, 'z');
  k.mesh.use(o.shiny ? S.icDark : S.icBlack).box(w, h - 0.004, d, { y: 0.004, bevel: 0.008, top: k.labels.chip(lines, 180, Math.round((180 * d) / w), { logo: o.logo }) });
  k.art.rectLine(0, 0, w + 0.14, d + 0.14, 0.012);
  k.solid(w, d, h, { cap: false });
}

/** Leistungstransistor im DFN5×6-Gehäuse */
export function mosfet(k: Kit, code: string) {
  k.art.pad(0, -0.06, 0.44, 0.42, { round: 0.02 });
  for (let i = 0; i < 4; i++) {
    const x = (i - 1.5) * 0.127;
    k.art.pad(x, 0.31, 0.06, 0.09, { round: 0.008 });
    k.mesh.at(x, 0, 0.3, () => k.mesh.use(S.tin).box(0.045, 0.028, 0.08, { bevel: 0.008 }));
    k.mesh.at(x, 0, -0.3, () => k.mesh.use(S.tin).box(0.045, 0.028, 0.06, { bevel: 0.008 }));
  }
  k.mesh.use(S.icDark).box(0.5, 0.1, 0.57, { y: 0.004, bevel: 0.012, taper: 0.008, top: k.labels.chip([code, 'H27'], 150, 170) });
  k.solid(0.52, 0.66, 0.105, { cap: false });
}

/** Speicherdrossel: gepresster Ferritblock mit Zinnlaschen */
export function choke(k: Kit, size = 1, h = 0.82, code = 'R30') {
  for (const s of [-1, 1]) {
    k.art.pad(s * (size / 2 - 0.02), 0, 0.24, size * 0.42);
    k.mesh.at(s * (size / 2 + 0.006), 0, 0, () => k.mesh.use(S.tin).box(0.03, h * 0.34, size * 0.36, { bevel: 0.008 }));
    k.mesh.at(s * (size / 2 + 0.02), 0, 0, () => fillet(k, size * 0.36, 0.09, 0.07), s > 0 ? 0 : Math.PI);
  }
  const top = k.labels.add(170, 170, (g, w) => {
    g.fillStyle = 'rgba(206,208,210,0.8)';
    g.font = '700 74px "Arial Narrow", Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(code, w / 2, w * 0.42);
    g.font = '500 30px "Arial Narrow", Arial, sans-serif';
    g.fillText('KW 2349', w / 2, w * 0.74);
  }, `choke|${code}`);
  k.mesh.use(S.ferrite).extrude(roundRect(size, size, 0.09, 4), h - 0.03, { y: 0.03, bevel: 0.035, top: { rect: top, w: size, d: size } });
  k.solid(size, size, h, { round: 0.09 });
}

/** Schwingquarz im Metallgehäuse */
export function crystal(k: Kit, mhz: string) {
  for (const s of [-1, 1]) {
    k.art.pad(s * 0.5, 0, 0.34, 0.12);
    k.mesh.at(s * 0.57, 0, 0, () => k.mesh.use(S.tin).box(0.16, 0.02, 0.06, { bevel: 0.006 }));
  }
  const top = k.labels.add(220, 90, (g, w, h) => {
    g.fillStyle = 'rgba(38,40,42,0.78)';
    g.font = `600 ${h * 0.46}px "Arial Narrow", Arial, sans-serif`;
    g.textAlign = 'center';
    g.fillText(`${mhz} MHz`, w / 2, h * 0.5);
    g.font = `500 ${h * 0.28}px "Arial Narrow", Arial, sans-serif`;
    g.fillText('KW·Q18', w / 2, h * 0.85);
  });
  k.mesh.use(S.plasticBlack).box(1.12, 0.03, 0.46, { bevel: 0.006 });
  k.mesh.use(S.steel).extrude(roundRect(1.13, 0.46, 0.23, 8), 0.03, { y: 0.03, bevel: 0.008 });
  k.mesh.use(S.steel).extrude(roundRect(1.04, 0.37, 0.185, 8), 0.3, { y: 0.055, bevel: 0.045, top: { rect: top, w: 1.04, d: 0.37 } });
  k.art.rectLine(0, 0, 1.26, 0.56);
  k.solid(1.1, 0.44, 0.355, { round: 0.22 });
}

/** Polymer-Elko: Alubecher mit bedrucktem Kreisabschnitt */
export function solidCap(k: Kit, r: number, h: number, lines: readonly string[], tint: string, sleeve?: Surface) {
  const top = k.labels.add(170, 170, (g, w) => {
    const c = w / 2;
    g.fillStyle = tint;
    g.beginPath();
    g.arc(c, c, c * 0.93, Math.PI * 0.72, Math.PI * 1.28);
    g.closePath();
    g.fill();
    g.fillStyle = 'rgba(24,26,30,0.9)';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    lines.forEach((t, i) => {
      g.font = `700 ${w * 0.19}px "Arial Narrow", Arial, sans-serif`;
      g.fillText(t, w * 0.6, c + (i - (lines.length - 1) / 2) * w * 0.21);
    });
  }, `cap|${lines.join('|')}|${tint}`);
  const seg = k.fine ? 32 : 20;
  k.art.padRound(-r * 0.5, 0, 0.055, { hole: 0.028 });
  k.art.padRound(r * 0.5, 0, 0.055, { hole: 0.028 });
  k.art.ring(0, 0, r + 0.035);
  k.art.fill([[0, -r * 0.9], [0, r * 0.9], [r * 0.45, r * 0.78], [r * 0.85, r * 0.3], [r * 0.85, -r * 0.3], [r * 0.45, -r * 0.78]]);
  k.mesh.use(S.rubber).cyl(r * 0.93, 0.05, { seg, bevel: 0.01 });
  k.mesh.use(sleeve ?? S.aluCan).lathe(
    [[r * 0.94, 0.03], [r * 0.985, 0.045], [r, 0.09], [r * 0.985, 0.13], [r * 0.93, 0.16], [r * 0.985, 0.19], [r, 0.23], [r, h - 0.045], [r * 0.985, h - 0.015], [r * 0.94, h], [r * 0.9, h - 0.004]],
    seg, { crease: 60 },
  );
  k.mesh.use(S.aluCan).reliefDisc(r * 0.91, h - 0.006, seg, 1, () => 0, top);
  k.disc(r, h);
}
