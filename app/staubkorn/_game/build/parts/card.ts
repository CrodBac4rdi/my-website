import { TAU } from '../../core/math';
import type { Kit } from '../kit';
import { v3 } from '../kit';
import { drawGlyph, type LabelAtlas } from '../labelAtlas';
import { circle, roundRect, smoothPath, type MeshBuilder, type P2, type Surface } from '../meshBuilder';
import { rgb, S } from '../surfaces';

/** Maße der Karte: x wie in der Welt, y ab Platinenoberseite, z = 0 in der Mitte der Unterlage */
export const CARD_SIZE = { x0: -19.9, x1: 10.7, z0: -7.3, z1: 5.1, top: 0.42 } as const;
/** Fenster in der Rückplatte: Mitte, halbe Weite unten und oben (dazwischen eine blanke Schräge) */
export const CARD_WINDOW = { x: -4.4, z: -1.1, low: 3.05, high: 3.95 } as const;
/** Gitter, durch das der dritte Lüfter bläst */
export const CARD_GRILLE = { x0: 2.6, x1: 9.0, z0: -5.4, z1: 3.2 } as const;

const SHELL: Surface = { color: 0x1c1d21, rough: 0.46, metal: 0.05, bump: 0.35, pattern: 'grain' };
const PANEL: Surface = { color: 0x3b3e44, rough: 0.34, metal: 0.85, bump: 0.4, pattern: 'brushed' };
/** Rückplatte: helles, längs gebürstetes Aluminium */
const PLATE: Surface = { color: 0x9aa0a7, rough: 0.34, metal: 1, bump: 0.5, pattern: 'brushed' };

/** Kühler und Verkleidung unter der Platine (Kulisse, man sieht sie von unten und von vorn) */
export function cardBody(m: MeshBuilder, labels: LabelAtlas, fine: boolean, o: { fans: readonly number[]; fanZ: number; fanR: number; lamp: number }) {
  const { x0, x1, z0, z1 } = CARD_SIZE, seg = fine ? 64 : 36;
  const cx = (x0 + x1) / 2, len = x1 - x0;
  m.at((x0 + 9.4) / 2, 0, (z0 + 4.4) / 2 - 0.1, () => m.use(S.fr4).box(9.4 - x0, 0.15, 4.4 - z0 + 0.2, { y: -0.162, bevel: 0.01 }));
  // Lamellen und Heizrohre
  const fins = fine ? 150 : 74;
  for (let i = 0; i < fins; i++) {
    const x = x0 + 0.8 + ((i + 0.5) / fins) * (len - 1.4);
    m.at(x, 0, -0.7, () => m.use(S.aluCan).box(0.035, 3.5, 10.9, { y: -4.1, bevel: 0.006 }));
  }
  for (const [z, y] of [[4.0, -1.3], [2.9, -3.2], [4.1, -2.7]] as const)
    m.use(S.copper).tube(smoothPath([v3(-8.5, y - 0.2, 0.5), v3(-6, y, z - 0.5), v3(-2, y, z), v3(5, y, z), v3(9.7, y, z - 0.2)], fine ? 30 : 16), 0.32, fine ? 12 : 8);
  // Verkleidung unten, mit drei Lüfterschächten (kopfüber gebaut, die Fase zeigt nach unten)
  m.at(0, -4.35, 0, () => {
    const outline: P2[] = [
      [x0 + 0.3, -z1 + 0.2], [-9.6, -z1 + 0.2], [-8.8, -z1 + 0.8], [0.4, -z1 + 0.8], [1.2, -z1 + 0.2], [x1 - 1.3, -z1 + 0.2], [x1, -z1 + 1.5],
      [x1, 5.2], [x1 - 0.9, 6.1], [x0 + 0.3, 6.1],
    ];
    const holes = o.fans.map((x) => circle(o.fanR + 0.18, seg, x, -o.fanZ));
    m.use(SHELL).extrude(outline, 0.95, { bevel: 0.14, holes, crease: 24, bottom: true });
    for (const x of o.fans)
      m.at(x, 0, -o.fanZ, () => {
        m.use(S.aluCut).lathe([[o.fanR + 0.2, 0.93], [o.fanR + 0.3, 0.965], [o.fanR + 0.5, 0.965], [o.fanR + 0.56, 0.935]], seg, { crease: 50 });
        m.use(SHELL).grid(seg, 1, (u, v) => [Math.cos(u * TAU) * (o.fanR + 0.17), v * 0.9, Math.sin(u * TAU) * (o.fanR + 0.17)], { wrapU: true, flip: true });
      });
    // Blenden zwischen den Lüftern
    for (let i = 0; i < o.fans.length - 1; i++) {
      const x = (o.fans[i] + o.fans[i + 1]) / 2;
      for (const s of [-1, 1]) m.at(x, 0.94, -o.fanZ + s * 4.45, () => m.use(PANEL).extrude([[-1.5, s * 0.75], [1.5, s * 0.75], [0.35, -s * 0.95], [-0.35, -s * 0.95]], 0.07, { bevel: 0.02 }));
    }
  }, 0, Math.PI);
  for (const x of o.fans) {
    m.at(x, -3.9, o.fanZ, () => {
      m.use(S.fanBlack).cyl(1.75, 0.35, { seg: 28, bevel: 0.05 });
      for (let i = 0; i < 3; i++) m.at(0, 0.05, 0, () => m.at(3.2, 0, 0, () => m.use(S.fanBlack).box(3.4, 0.2, 0.3, { bevel: 0.03 })), (i / 3) * TAU + 0.3);
    });
  }
  // Vorderkante: Metallblenden, Leuchtleiste, Name
  const name = labels.add(520, 150, (g, w, h) => {
    g.fillStyle = g.strokeStyle = 'rgba(236,239,242,0.97)';
    drawGlyph(g, h * 0.42, h * 0.5, h * 0.22, 1);
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.font = `800 ${h * 0.5}px "Helvetica Neue", Arial, sans-serif`;
    g.fillText('ORKAN', h * 0.85, h * 0.52);
    g.font = `400 ${h * 0.5}px "Helvetica Neue", Arial, sans-serif`;
    g.fillText('X9', h * 2.75, h * 0.52);
  });
  m.at((x0 - 8.9) / 2, 0, z1 - 0.12, () => {
    m.use(SHELL).box(-8.9 - x0, 4.2, 0.5, { y: -4.5, bevel: 0.08 });
    m.at(0.2, 0, 0.24, () => m.use(PANEL).box(-9.9 - x0, 2.6, 0.12, { y: -3.7, bevel: 0.04, front: name }));
  });
  m.at((1.3 + x1) / 2, 0, z1 - 0.12, () => {
    m.use(SHELL).box(x1 - 1.3, 2.3, 0.5, { y: -4.5, bevel: 0.08 });
    m.at(-0.3, 0, 0.24, () => m.use(PANEL).box(x1 - 3, 1.3, 0.12, { y: -4.1, bevel: 0.04 }));
  });
  m.at((x0 + x1) / 2 - 0.2, 0, z1 + 0.02, () => {
    m.use(SHELL).box(len - 1.2, 0.52, 0.34, { y: -0.86, bevel: 0.05 });
    m.use(rgb(o.lamp, 1)).box(len - 1.8, 0.2, 0.3, { y: -0.7, bevel: 0.05 });
  });
  // Schräge Leuchtstreben im offenen Mittelteil
  for (let i = 0; i < 4; i++) m.at(-7.4 + i * 2.5, -2.65, z1 - 0.3, () => m.use(rgb(o.lamp, 0.8)).box(0.16, 3.0, 0.16, { y: -1.5, bevel: 0.03 }), 0, 0, -0.5);
  m.at(cx, 0, z0 + 0.7, () => m.use(SHELL).box(len - 0.6, 3.6, 0.3, { y: -4.5, bevel: 0.06 }));
  m.at(x1 - 0.15, 0, -0.9, () => m.use(SHELL).box(0.3, 1.6, 10.6, { y: -4.5, bevel: 0.08 }));
  // Slotblech mit Buchsen
  m.at(x0 - 0.28, 0, -0.9, () => {
    m.use(S.steel).box(0.1, 5.7, 12.4, { y: -5.4, bevel: 0.02 });
    for (let i = 0; i < 4; i++) m.at(-0.12, -1.3, -4.4 + i * 2.5, () => m.use(S.icDark).box(0.3, 0.55, 1.7, { bevel: 0.06 }));
  });
}

/** Stromstecker an der Vorderkante, `z` zeigt nach außen */
export function cardPlug(m: MeshBuilder) {
  m.use(S.plasticBlack).box(2.5, 1.0, 0.9, { y: -0.5, bevel: 0.05 });
  m.at(0, 0, 0.95, () => {
    m.use({ ...S.plasticBlack, color: 0x101114 }).box(2.35, 0.86, 1.3, { y: -0.43, bevel: 0.06 });
    m.at(0, 0.44, 0, () => m.use(S.plasticBlack).box(0.6, 0.16, 1.0, { bevel: 0.05 }));
  });
}

/** Oberseite der Karte: befahrbare Rückplatte mit Fenster auf die Platine und Durchströmgitter */
export function cardBackplate(k: Kit, zOff: number, lamp: number) {
  const m = k.mesh, H = CARD_SIZE.top, { x0, x1, z0, z1 } = CARD_SIZE, W = CARD_WINDOW, G = CARD_GRILLE;
  const f = (x: number, z: number): P2 => [x, z + zOff];
  const outline: P2[] = [
    f(x0, z0 + 0.35), f(x0 + 0.35, z0), f(-9.4, z0), f(-9.0, z0 + 0.4), f(-1.0, z0 + 0.4), f(-0.6, z0), f(x1 - 0.8, z0), f(x1, z0 + 0.8),
    f(x1, z1 - 2.4), f(x1 - 1.3, z1 - 1.1), f(1.2, z1 - 1.1), f(0.1, z1), f(x0 + 0.35, z1), f(x0, z1 - 0.35),
  ];
  // Schraubenlöcher, versenkt
  const screws = [[-19.1, -6.4], [-19.1, 4.2], [-10.4, -6.3], [-10.6, 4.3], [0.9, -6.3], [0.2, 4.0], [9.8, -6.2], [9.6, 2.4]] as const;
  // Zierschlitze: schräge Kiemen links
  const gills: P2[][] = [];
  for (let i = 0; i < 9; i++) {
    const x = -17.7 + i * 0.62, a = 2.1 - Math.abs(i - 4) * 0.22;
    gills.push([f(x - 0.13 + 0.45, -3.6 - a), f(x + 0.13 + 0.45, -3.6 - a), f(x + 0.13 - 0.45, -3.6 + a), f(x - 0.13 - 0.45, -3.6 + a)]);
  }
  const slats: P2[][] = [];
  const n = 15, pitch = (G.x1 - G.x0) / n;
  for (let i = 0; i < n; i++) {
    const x = G.x0 + (i + 0.5) * pitch;
    for (const [a, b] of [[G.z0, -1.35], [-0.85, G.z1]] as const) slats.push([f(x - 0.105 + 0.35, a), f(x + 0.105 + 0.35, a), f(x + 0.105 - 0.35, b), f(x - 0.105 - 0.35, b)]);
  }
  const win = roundRect(W.high * 2, W.high * 2, 0.62, 7, W.x, W.z + zOff);
  m.use(PLATE).extrude(outline, 0.2, { y: H - 0.2, bevel: 0.05, chamfer: S.aluCut, crease: 12, holes: [win, ...gills, ...slats], bottom: true });
  for (const list of [gills, slats]) for (const s of list) {
    // dunkler Schacht unter den Schlitzen, damit man nicht in die Platine schaut
    if (list === gills) m.use(S.icDark).extrude(s, 0.02, { y: 0.1, bevel: 0.002 });
  }
  // blanke Schräge rund ums Fenster
  const nu = k.fine ? 64 : 40, low = roundRect(W.low * 2, W.low * 2, 0.42, 7, W.x, W.z + zOff);
  const ring = (p: readonly P2[], u: number) => {
    // gleichmäßig nach Winkel, damit beide Umrisse zusammenpassen
    const i = Math.round(u * p.length) % p.length;
    return p[i];
  };
  void nu;
  m.use(S.aluCut).grid(win.length, 1, (u, v) => {
    const a = ring(low, u), b = ring(win, u);
    return [a[0] + (b[0] - a[0]) * v, 0.012 + (H - 0.052 - 0.012) * v, a[1] + (b[1] - a[1]) * v];
  }, { wrapU: true });
  const spec = k.labels.add(860, 224, (g, w, h) => {
    g.fillStyle = 'rgba(24,26,29,0.92)';
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.font = `800 ${h * 0.62}px "Helvetica Neue", Arial, sans-serif`;
    g.fillText('ORKAN', 0, h * 0.42);
    g.font = `300 ${h * 0.62}px "Helvetica Neue", Arial, sans-serif`;
    g.fillText('X9', w * 0.585, h * 0.42);
    g.font = `600 ${h * 0.11}px "Helvetica Neue", Arial, sans-serif`;
    g.fillText('DREIFACH-LÜFTER  ·  VAPOR CHAMBER  ·  KIESELWERK GRAPHICS', w * 0.006, h * 0.88);
  });
  m.at(-14.6, H, 2.45 + zOff, () => m.use(PLATE).box(8.2, 0.004, 2.13, { y: -0.002, bevel: 0.001, top: spec }));
  // Leuchtzeichen: drei Wellen, bündig eingelassen
  for (let i = 0; i < 3; i++) {
    const p = Array.from({ length: 22 }, (_, j) => {
      const t = j / 21;
      return [-13.5 + t * 3.1, H, zOff - 2.55 + i * 0.62 + 0.24 * Math.sin(t * TAU)] as const;
    });
    m.use(S.icDark).tube(p.map(([x, y, z]) => v3(x, y - 0.09, z)), 0.16, 6);
    m.use(rgb(lamp, 1)).tube(p.map(([x, y, z]) => v3(x, y - 0.075, z)), 0.105, 8);
  }
  // Zierfugen
  const line = (x: number, z: number, len: number, rot: number) => m.at(x, H, z + zOff, () => m.use(S.icDark).box(len, 0.004, 0.035, { y: -0.002, bevel: 0.001 }), rot);
  line(-14.7, 0.95, 9.4, 0);
  line(-9.55, 0.35, 1.7, 0.785);
  line(5.7, 3.62, 6.8, 0);
  line(5.9, -5.85, 7.2, 0);
  for (const [x, z] of screws) {
    m.at(x, H, z + zOff, () => {
      m.use(S.icDark).lathe([[0.32, 0.002], [0.27, 0.004]], 22);
      m.use(S.steel).cyl(0.25, 0.035, { y: -0.01, seg: 22, bevel: 0.012 });
      m.use(S.icDark).extrude(Array.from({ length: 6 }, (_, i) => [Math.cos((i / 6) * TAU) * 0.11, Math.sin((i / 6) * TAU) * 0.11] as const), 0.003, { y: 0.0245, bevel: 0.001 });
    });
  }
  return { outline, gills, slats };
}

/** Federkreuz hinter dem Grafikchip, in der Mitte seine Stützkondensatoren */
export function cardBracket(k: Kit) {
  const m = k.mesh, R = 1.78, w = 0.58;
  m.use(S.steel).extrude(roundRect(R * 2, R * 2, 0.4, 5), 0.13, { y: 0.17, bevel: 0.035, holes: [roundRect((R - w) * 2, (R - w) * 2, 0.24, 5)], bottom: true });
  k.solid(R * 2, w, 0.3, { z: -R + w / 2, round: 0.1, cap: true });
  k.solid(R * 2, w, 0.3, { z: R - w / 2, round: 0.1, cap: true });
  for (const s of [-1, 1]) k.solid(w, (R - w) * 2, 0.3, { x: s * (R - w / 2), cap: true });
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i / 4) * TAU, c = Math.cos(a), s = Math.sin(a), r = 3.18;
    m.at(c * (r - 0.42), 0, s * (r - 0.42), () => m.use(S.steel).box(1.35, 0.13, 0.62, { y: 0.17, bevel: 0.035 }), -a);
    m.at(c * r, 0, s * r, () => {
      m.use(S.aluCan).cyl(0.22, 0.2, { seg: 18 });
      m.use(S.steel).cyl(0.34, 0.16, { y: 0.29, seg: 26, bevel: 0.05 });
      m.at(0, 0.452, 0, () => m.use(S.icDark).box(0.4, 0.004, 0.06, { bevel: 0.001 }).box(0.06, 0.004, 0.4, { bevel: 0.001 }), i * 0.7);
    });
    k.solid(1.5, 0.62, 0.3, { x: c * (r - 0.45), z: s * (r - 0.45), rot: -a, cap: true, round: 0.06 });
    k.disc(0.34, 0.45, { x: c * r, z: s * r, cap: true });
  }
  // Kondensatorfeld im Ring
  const n = k.fine ? 9 : 6, p = 1.96 / n;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      if ((i * 7 + j * 3) % 11 === 0) continue;
      const x = (i - (n - 1) / 2) * p, z = (j - (n - 1) / 2) * p;
      m.at(x, 0, z, () => {
        m.use((i + j) % 3 ? S.ceramicTan : S.ceramicBrown).box(p * 0.6, 0.075, p * 0.42, { y: 0.004, bevel: 0.012 });
        for (const s of [-1, 1]) m.at(s * p * 0.32, 0, 0, () => m.use(S.tin).box(p * 0.16, 0.08, p * 0.44, { bevel: 0.012 }));
      });
      k.art.pad(x - p * 0.34, z, p * 0.22, p * 0.46);
      k.art.pad(x + p * 0.34, z, p * 0.22, p * 0.46);
    }
  k.solid(2.0, 2.0, 0.075, { cap: false });
  k.art.rectLine(0, 0, R * 2 + 0.24, R * 2 + 0.24, 0.02);
}
