import * as THREE from 'three';
import { smoothstep, TAU } from '../../core/math';
import type { Kit } from '../kit';
import { drawGlyph, type LabelAtlas } from '../labelAtlas';
import { circle, MeshBuilder, roundRect, type P2 } from '../meshBuilder';
import { glow, S } from '../surfaces';

export interface FanSpec {
  x: number;
  z: number;
  /** Höhe der Rotorebene */
  y: number;
  radius: number;
  region: number;
  /** Höhe, auf der der Staub liegt */
  dustY: number;
}

/** Rotor als eigenes Modell (dreht sich). Ursprung = Nabe, y = 0 ist die Rotorebene. */
export function fanRotor(labels: LabelAtlas, radius: number, blades: number, fine: boolean): THREE.BufferGeometry {
  const m = new MeshBuilder();
  const hub = radius * 0.42;
  const seg = fine ? 48 : 28;
  const nu = fine ? 9 : 5, nv = fine ? 7 : 4;
  const span = (TAU / blades) * 0.98;
  for (let b = 0; b < blades; b++) {
    const a0 = (b / blades) * TAU;
    const f = (side: number) => (u: number, v: number): readonly [number, number, number] => {
      const r = hub * 0.97 + (radius * 0.975 - hub * 0.97) * u;
      // Sichelform: Blatt eilt außen voraus, Anstellwinkel nimmt nach außen ab
      const sweep = 0.34 * Math.pow(u, 1.6);
      const a = a0 + sweep + (v - 0.5) * span * (0.92 - 0.16 * u);
      const pitch = 0.2 * (1 - 0.35 * u);
      const camber = 0.05 * Math.sin(v * Math.PI);
      const thick = 0.022 * Math.sin(Math.min(1, v * 1.4 + 0.08) * Math.PI * 0.8) * (1 - 0.3 * u);
      return [Math.cos(a) * r, (0.5 - v) * pitch * 2 * 0.62 + camber + side * thick, Math.sin(a) * r];
    };
    m.use(S.fanBlack).grid(nu, nv, f(1));
    m.use(S.fanBlack).grid(nu, nv, f(-1), { flip: true });
  }
  m.use(S.fanBlack).lathe([[hub, -0.16], [hub, 0.1], [hub * 0.985, 0.125], [hub * 0.95, 0.14], [hub * 0.9, 0.142]], seg, { crease: 60 });
  const top = labels.add(300, 300, (g, w) => {
    const c = w / 2;
    g.fillStyle = 'rgba(196,199,203,0.96)';
    g.beginPath();
    g.arc(c, c, c * 0.97, 0, 7);
    g.fill();
    g.fillStyle = g.strokeStyle = 'rgba(24,26,29,0.95)';
    drawGlyph(g, c, c * 0.62, w * 0.1, 2);
    g.textAlign = 'center';
    g.font = `700 ${w * 0.115}px "Arial Narrow", Arial, sans-serif`;
    g.fillText('LEISELUFT 40', c, c * 1.16);
    g.font = `500 ${w * 0.075}px "Arial Narrow", Arial, sans-serif`;
    g.fillText('DC 12V  0.08A', c, c * 1.38);
    g.fillText('KW-F4010', c, c * 1.56);
    g.lineWidth = w * 0.012;
    g.beginPath();
    g.arc(c, c, c * 0.88, 0, 7);
    g.stroke();
  });
  m.use({ ...S.sticker, rough: 0.4 }).reliefDisc(hub * 0.905, 0.142, seg, 1, () => 0, top);
  return m.build();
}

/** Kippt ein Profil aus (Höhe, z) so, dass es sich quer dazu nach −x erstreckt */
const WEDGE = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0, 1));

/**
 * Chipsatz-Kühler: Platte mit versenktem 40-mm-Lüfter, blanken Fasen, Rillen und
 * geripptem Südhang, über den der Roboter hinauffährt. Ursprung = Lüfterachse.
 */
export function chipsetCooler(k: Kit, region: number, ringSlot: number): FanSpec {
  const m = k.mesh;
  const H = 0.9, R = 1.82;
  const west = -2.5, east = 2.5, north = -2.05, south = 1.98, foot = 3.08;
  const seg = k.fine ? 72 : 44;
  // Grundplatte: abgeschrägte Ecke im Nordosten, Rücksprung im Westen
  const plate: P2[] = [
    [west + 0.16, north], [east - 0.75, north], [east, north + 0.75], [east, south], [west, south], [west, south - 0.9], [west + 0.16, south - 1.06],
  ];
  m.use(S.anodBlack).extrude(plate, H - 0.1, { y: 0.1, bevel: 0.055, holes: [circle(R, seg)], crease: 20, chamfer: S.aluCut });
  // Dekorrillen, schräg gefräst, blank
  const groove = (x: number, z: number, len: number, rot: number) =>
    m.at(x, H, z, () => m.use(S.aluCut).box(len, 0.006, 0.02, { y: -0.004, bevel: 0.002 }), rot);
  for (let i = 0; i < 4; i++) {
    groove(-2.08 + i * 0.13, -1.62 + i * 0.13 * 0.4, 0.62 - i * 0.07, 0.72);
    groove(2.02 - i * 0.02, 1.36 + i * 0.13, 0.7 - i * 0.12, 0);
  }
  // Emblem
  const badge = k.labels.add(330, 110, (g, w, h) => {
    g.fillStyle = g.strokeStyle = 'rgba(214,218,222,0.95)';
    drawGlyph(g, h * 0.45, h * 0.5, h * 0.3, 3);
    g.font = `800 ${h * 0.42}px "Helvetica Neue", Arial, sans-serif`;
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.fillText('ATLAS', h * 0.95, h * 0.5);
  });
  m.at(-1.72, H, 1.6, () => m.use({ ...S.anodBlack, dust: 1 }).box(1.32, 0.004, 0.44, { y: -0.001, bevel: 0.001, top: badge }));
  // Lüfterschacht: Wand, Leuchtring, Streben, Motorplatte
  m.use(S.fanBlack).grid(seg, 1, (u, v) => [Math.cos(u * TAU) * (R - 0.004), 0.1 + v * (H - 0.15), Math.sin(u * TAU) * (R - 0.004)], { wrapU: true, flip: true });
  m.use(glow(0xd8e2ea, ringSlot, 1.3)).lathe([[R + 0.022, H - 0.012], [R + 0.022, H + 0.012], [R + 0.04, H + 0.02], [R + 0.075, H + 0.02], [R + 0.093, H + 0.012], [R + 0.093, H - 0.012]], seg, { crease: 50 });
  m.use(S.aluCut).lathe([[R - 0.03, H - 0.07], [R + 0.02, H - 0.012], [R + 0.022, H - 0.01]], seg);
  for (let i = 0; i < 4; i++) {
    m.at(0, 0.14, 0, () => m.at(R * 0.7, 0, 0, () => m.use(S.fanBlack).box(R * 0.66, 0.09, 0.14, { bevel: 0.02 })), (i / 4) * TAU + 0.4);
  }
  m.use(S.fanBlack).cyl(R * 0.46, 0.14, { y: 0.1, seg: 32 });
  m.use(S.icDark).cyl(R, 0.02, { y: 0.09, seg });
  // Südhang
  const L = foot - south, rise = H - 0.1;
  const W = east - west;
  m.at(east, 0, 0, () => m.with(WEDGE, () => {
    m.use(S.anodBlack).extrude([[0.05, south - 0.02], [H - 0.02, south - 0.02], [H - 0.02, south + 0.04], [0.09, foot], [0.05, foot]], W, { bevel: 0.02, bottom: true, crease: 12, chamfer: S.aluCut });
  }));
  const ang = Math.atan2(rise + 0.01, L - 0.06);
  const n = 11;
  for (let i = 0; i < n; i++) {
    const t = (i + 0.7) / (n + 0.4);
    m.at(0, H - 0.02 - (H - 0.11) * t, south + 0.04 + (L - 0.04) * t, () => m.use(S.anodBlack).box(W - 0.3, 0.035, 0.036, { bevel: 0.012 }), 0, ang);
  }
  // Schrauben in den Ecken
  for (const [x, z] of [[-2.14, 1.72], [2.2, 1.72], [2.2, -1.05]] as const) {
    m.at(x, H - 0.03, z, () => {
      m.use(S.steel).cyl(0.11, 0.055, { seg: 20, bevel: 0.015 });
      m.use(S.icDark).extrude(Array.from({ length: 6 }, (_, i) => [Math.cos((i / 6) * TAU) * 0.055, Math.sin((i / 6) * TAU) * 0.055] as const), 0.003, { y: 0.054, bevel: 0.001 });
    });
  }
  k.solid(W, south - north, H, { z: (north + south) / 2, round: 0.06, dusty: 0.92 });
  k.solid(W, L, H, { kind: 'ramp', z: (south + foot) / 2, y0: 0.08, y1: H, round: 0.02, dusty: 0.8, cap: true });
  const [x, z] = k.toWorld(0, 0);
  const dustY = 0.66;
  k.disc(R - 0.02, dustY, { region, cut: true, dusty: 1.15 });
  k.art.rectLine(0, (north + foot) / 2, W + 0.1, foot - north + 0.1, 0.018);
  return { x, z, y: 0.5, radius: R - 0.05, region, dustY };
}

/** Flacher SSD-Kühler mit Längsrillen. Vorne (+x) läuft er als Rampe aus, darüber kommt der Roboter hinauf. */
export function ssdCooler(k: Kit, total: number, name: string) {
  const m = k.mesh, W = 2.3, H = 0.42, ramp = 0.66, len = total - ramp;
  m.at(-ramp - len / 2, 0, 0, () => {
    m.use(S.plasticBlack).box(len - 0.1, 0.12, 2.16, { bevel: 0.02 });
    const o = roundRect(len, W, 0.05, 2);
    m.use(S.anodGrey).extrude(o, H - 0.12, { y: 0.12, bevel: 0.03, chamfer: S.aluCut });
    for (let i = 0; i < 9; i++) m.at(-0.55, H, (i - 4) * 0.2, () => m.use(S.anodBlack).box(len - 2.1, 0.006, 0.07, { y: -0.003, bevel: 0.002 }));
    const lab = k.labels.add(200, 360, (g, w, h) => {
      g.translate(w / 2, h / 2);
      g.rotate(-Math.PI / 2);
      g.fillStyle = 'rgba(26,28,31,0.9)';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = `800 ${w * 0.3}px "Helvetica Neue", Arial, sans-serif`;
      g.fillText('M.2', 0, -w * 0.12);
      g.font = `600 ${w * 0.13}px "Helvetica Neue", Arial, sans-serif`;
      g.fillText(name, 0, w * 0.18);
    });
    m.at(len / 2 - 0.95, H, 0, () => m.use(S.anodGrey).box(0.9, 0.004, 1.62, { y: -0.001, bevel: 0.001, top: lab }));
    for (const s of [-1, 1]) {
      m.at(len / 2 - 0.25, H - 0.03, s * 0.86, () => {
        m.use(S.steel).cyl(0.14, 0.05, { seg: 20, bevel: 0.015 });
        m.use(S.icDark).box(0.2, 0.004, 0.035, { y: 0.048, bevel: 0.001 });
      }, s);
    }
  });
  // Rampe mit Querrippen
  m.at(0, 0, 0, () => {
    m.at(W / 2, 0, 0, () => m.with(WEDGE, () => {
      m.use(S.anodGrey).extrude([[0.02, -ramp - 0.02], [H - 0.015, -ramp - 0.02], [H - 0.015, -ramp + 0.03], [0.06, 0], [0.02, 0]], W, { bevel: 0.015, bottom: true, crease: 12, chamfer: S.aluCut });
    }));
    const ang = Math.atan2(H - 0.075, ramp - 0.03);
    for (let i = 0; i < 6; i++) {
      const t = (i + 0.7) / 6.4;
      m.at(0, H - 0.015 - (H - 0.075) * t, -ramp + 0.03 + (ramp - 0.03) * t, () => m.use(S.anodBlack).box(W - 0.3, 0.024, 0.03, { bevel: 0.009 }), 0, ang);
    }
  }, Math.PI / 2);
  k.art.rectLine(-total / 2, 0, total + 0.12, W + 0.12, 0.018);
  k.solid(len, W, H, { x: -ramp - len / 2, round: 0.05, dusty: 1 });
  k.solid(W, ramp, H, { kind: 'ramp', x: -ramp / 2, rot: Math.PI / 2, y0: 0.05, y1: H, dusty: 0.9, cap: true });
}

/** Turmkühler mit Lamellen im Hintergrund */
export function towerCooler(m: MeshBuilder, x: number, z: number) {
  m.at(x, 0, z, () => {
    m.use(S.anodBlack).box(5, 1.2, 5, { bevel: 0.1 });
    for (let i = 0; i < 24; i++) m.use(i % 2 ? S.anodGrey : S.aluCan).box(10.6, 0.06, 4.6, { y: 3 + i * 0.42, bevel: 0.01 });
    m.use(S.anodBlack).box(10.8, 0.3, 4.8, { y: 13.1, bevel: 0.08 });
    for (let i = 0; i < 6; i++) m.at((i - 2.5) * 1.5, 0, 0.6 * (i % 2 ? 1 : -1), () => m.use(S.copper).cyl(0.3, 13.6, { seg: 12 }));
    m.at(0, 2.7, 3.6, () => {
      m.use(S.fanBlack).box(12, 0.6, 2.4, { bevel: 0.1 });
      m.use(S.fanBlack).box(12, 0.6, 2.4, { y: 11.2, bevel: 0.1 });
      for (const s of [-1, 1]) m.at(s * 5.75, 0, 0, () => m.use(S.fanBlack).box(0.5, 11.8, 2.4, { bevel: 0.1 }));
    });
  });
}

const RAM_LENGTH = 13.6;

/** Speicherriegel mit Kühlblech und Lichtleiste, Stirnseite nach Süden; reicht nach hinten aus dem Bereich hinaus */
export function ramStick(m: MeshBuilder, x: number, z: number, slot: number) {
  m.at(x, 0, z, () => {
    const L = RAM_LENGTH;
    m.at(0, 0, -L / 2, () => {
      m.use(S.plasticBlack).box(0.72, 0.95, L + 0.6, { bevel: 0.03 });
      m.use(S.fr4).box(0.14, 2.9, L, { y: 0.6, bevel: 0.01 });
      for (const s of [-1, 1]) m.at(s * 0.2, 0, 0, () => m.use(S.anodGrey).box(0.2, 2.75, L - 0.1, { y: 1.05, bevel: 0.05 }));
      m.use(S.anodBlack).box(0.66, 0.5, L - 0.05, { y: 3.6, bevel: 0.08 });
      m.use(glow(0xe4e8ec, slot, 1)).box(0.4, 0.34, L - 0.3, { y: 4.08, bevel: 0.1 });
    });
    // Haltehebel
    m.at(0, 0, 0.42, () => {
      m.use(S.plasticGrey).box(0.5, 1.5, 0.4, { bevel: 0.05 });
      m.at(0, 1.45, 0.05, () => m.use(S.plasticGrey).box(0.56, 0.3, 0.62, { bevel: 0.08 }), 0, 0.35);
    });
  });
}

/** Kollisionsform zu `ramStick`: Riegel und Haltehebel */
export function ramSolid(k: Kit) {
  k.solid(0.72, RAM_LENGTH + 0.6, 4.4, { z: -RAM_LENGTH / 2, cap: false, dusty: 0 });
  k.solid(0.72, 0.75, 1.78, { z: 0.4, cap: false, dusty: 0 });
}

/** Ein paar Lamellen als Spannungswandler-Kühler (Hintergrund) */
export function finBlock(m: MeshBuilder, x: number, z: number, w: number, d: number, h: number, n: number) {
  m.at(x, 0, z, () => {
    m.use(S.anodBlack).box(w, h * 0.35, d, { bevel: 0.05 });
    for (let i = 0; i < n; i++) {
      const t = n > 1 ? i / (n - 1) - 0.5 : 0;
      const hh = h * (0.75 + 0.25 * smoothstep(0.5, 0.1, Math.abs(t)));
      m.at(t * (w - 0.14), 0, 0, () => m.use(S.anodBlack).box(0.13, hh, d, { bevel: 0.03 }));
    }
  });
}
