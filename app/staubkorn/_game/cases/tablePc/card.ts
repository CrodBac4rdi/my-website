import * as THREE from 'three';
import { type Channel, channelMap } from '../../build/channel';
import { type Kit, v3 } from '../../build/kit';
import { drawGlyph } from '../../build/labelAtlas';
import { type MeshBuilder, type P2, roundRect, smoothPath, type Surface } from '../../build/meshBuilder';
import { sleeved } from '../../build/parts/chassis';
import { crane, pad } from '../../build/parts/rope';
import { rgb, S } from '../../build/surfaces';
import { BRASS, BRASS_CUT, CARD, LAMP, NICKEL, ROPE, TERMINAL, VEIL } from './plan';

/** Höhen: Platine, Kühlplatte (= Grund der Kanäle), Wasser bis hier, darüber massives Acryl bis `CARD.top` */
export const LAYERS = { pcb: 0.42, plate: 1.22, water: 1.62 } as const;
/** Durchlass, aus dem der Stromstecker sein Kabel bekommt */
export const CARD_LOOM = { x: 1.9, z: 11.6 } as const;
/** Riserband: Mitte, Steckplatz, Buchse an der Karte, Breite. In der Mitte hängt es 3 cm hoch */
const RISER = { x: -18.35, z0: 4.6, z1: 9.12, w: 8.2 } as const;

/** Weg des Wassers durch die Karte: x, z, halbe Breite. Von einem Gewinde durch die Kammer über dem Chip zum anderen */
export const CHANNEL: readonly (readonly [number, number, number])[] = [
  [TERMINAL.x - TERMINAL.port, TERMINAL.z, 0.52], [TERMINAL.x - TERMINAL.port, 12.35, 0.52], [-23.35, 12.35, 0.52], [-23.35, 17.95, 0.52], [-20.7, 17.95, 0.52], [-20.7, 15.1, 0.52],
  [-17.3, 15.1, 0.6], [-16.3, 15.1, 1.72], [-11.3, 15.1, 1.72], [-10.3, 15.1, 0.6],
  [-8.8, 15.1, 0.52], [-8.8, 18.2, 0.52], [-2.75, 18.2, 0.52], [-2.75, 14.1, 0.52], [-6.2, 14.1, 0.52], [-6.2, 12.35, 0.52], [TERMINAL.x + TERMINAL.port, 12.35, 0.52], [TERMINAL.x + TERMINAL.port, TERMINAL.z, 0.52],
];
/** Lamellen über dem Grafikchip */
export const FINS = { x0: -15.9, x1: -11.7, z: 15.1, half: 1.55 } as const;

const W = CARD.x1 - CARD.x0, D = CARD.z1 - CARD.z0, CX = (CARD.x0 + CARD.x1) / 2, CZ = (CARD.z0 + CARD.z1) / 2;
export const CARD_RECT = { x0: CARD.x0, z0: CARD.z0, x1: CARD.x1, z1: CARD.z1 } as const;
/** Umriss der Acrylplatte um die Mitte */
export const CARD_OUTLINE: readonly P2[] = roundRect(W, D, 0.55, 7);
/** Senkschrauben der Platte */
export const CARD_SCREWS: readonly P2[] = [[-24.25, 10.25], [-19.2, 10.25], [-8.4, 10.25], [-1.75, 10.25], [-24.25, 19.05], [-17.0, 19.05], [-10.6, 19.05], [-1.75, 19.05], [-21.95, 14.6], [-4.4, 16.2]];

/** Grafikkarte unter einem Wasserkühler aus klarem Acryl. Hier alles außer der Acrylplatte und dem Wasser. */
export function buildCard(k: Kit) {
  const m = k.mesh;
  k.place(CX, CZ, 0, () => {
    // Platine auf Abstandshaltern, darauf Bauteile, darüber die vernickelte Kühlplatte
    m.use({ ...S.fr4, color: 0x15181c }).extrude(roundRect(W - 0.1, D - 0.3, 0.2, 4), 0.16, { y: LAYERS.pcb - 0.16, bevel: 0.02, crease: 20 });
    for (const x of [-11, -4, 4, 11]) for (const z of [-4.4, 4.4]) m.at(x, 0, z, () => m.use(BRASS).cyl(0.26, LAYERS.pcb - 0.15, { seg: 6 }));
    m.use(NICKEL).extrude(roundRect(W, D, 0.55, 7), LAYERS.plate - 0.72, { y: 0.72, bevel: 0.05, crease: 30 });
    // Spannungswandler und Speicher schauen am Rand hervor
    for (const s of [-1, 1]) for (let i = 0; i < 22; i++) {
      const x = (i - 10.5) * 1.02;
      m.at(x, LAYERS.pcb, s * (D / 2 - 0.62), () => m.use(i % 5 < 3 ? S.ferrite : S.icBlack).box(i % 5 < 3 ? 0.66 : 0.8, 0.27, 0.6, { bevel: 0.03 }));
    }
    // Kante der Acrylplatte, von unten beleuchtet
    m.use({ ...rgb(LAMP.logo, 2.4), color: 0x17403e, rough: 0.12 }).extrude(roundRect(W, D, 0.55, 7), CARD.top - LAYERS.plate - 0.012, { y: LAYERS.plate, bevel: 0.03, crease: 30 });
    k.solid(W, D, CARD.top, { round: 0.55 });
  });
  // Leuchtleiste mit Namen an der Vorderkante
  const name = k.labels.add(560, 60, (g, w, h) => {
    g.fillStyle = g.strokeStyle = 'rgba(16,18,22,0.96)';
    drawGlyph(g, h * 0.6, h * 0.5, h * 0.26, 1);
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.font = `800 ${h * 0.7}px "Helvetica Neue", Arial, sans-serif`;
    g.letterSpacing = `${h * 0.12}px`;
    g.fillText('ORKAN X9 HYDRO', h * 1.3, h * 0.54);
    g.letterSpacing = '0px';
  });
  m.at(-7.2, 0.78, CARD.z1 + 0.01, () => m.use(rgb(LAMP.logo, 0.9)).box(8.4, 0.36, 0.06, { bevel: 0.02, front: name }));

  // Hindernisse, die zur Kulisse gehören (siehe cardScene): Anschlussblock, Stecker mit Kabel, Buchse des Risers
  k.solid(4.9, 2.2, 3.4, { x: TERMINAL.x, z: TERMINAL.z, cap: false, dusty: 0 });
  k.solid(CARD_LOOM.x - CARD.x1 + 0.2, 2.3, 1.5, { x: (CARD_LOOM.x + CARD.x1) / 2 + 0.1, z: CARD_LOOM.z, cap: false, dusty: 0.4 });
  k.solid(RISER.w + 0.7, 0.9, 1.25, { x: RISER.x, z: RISER.z1, cap: false, dusty: 0.4 });

  // Seilstation: Kran steht auf der Acrylplatte
  k.place(ROPE.a.x, ROPE.a.z, 0, () => pad(k));
  k.on({ y: 0, z: 0 }, CARD.top, () => {
    k.place(ROPE.b.x, ROPE.b.z, 0, () => pad(k));
    crane(k, -1.75, ROPE.b.z + 1.3, ROPE.tip[0], ROPE.tip[2], ROPE.tip[1] - CARD.top);
  });
}

/** Die Acrylplatte: Kanal, Gravur und Lamellen rechnet der Shader aus dieser Karte (render/surface.ts, Art „acryl“) */
export function cardPlate(low: boolean): { geo: THREE.BufferGeometry; channel: Channel } {
  const channel = channelMap(CARD_RECT, CHANNEL, low ? 640 : 1280, {
    cut: [LAYERS.plate, LAYERS.water, CARD.top], section: 2,
    fins: { x0: FINS.x0, x1: FINS.x1, z0: FINS.z - FINS.half, z1: FINS.z + FINS.half },
    engrave: (g) => {
      g.textBaseline = 'middle';
      g.textAlign = 'left';
      g.font = '800 1.02px "Helvetica Neue", Arial, sans-serif';
      g.letterSpacing = '0.1px';
      g.fillText('GEZEITEN', -17.6, 18.2);
      g.letterSpacing = '0px';
      drawGlyph(g, -18.5, 18.2, 0.5, 1);
      // Wellenlinien als Zierde rechts
      g.lineWidth = 0.055;
      for (let i = 0; i < 4; i++) {
        g.beginPath();
        for (let k = 0; k <= 48; k++) {
          const x = -7.35 + k * 0.066, z = 15.5 + i * 0.42 + Math.sin(k * 0.42 + i * 0.9) * 0.12;
          if (k) g.lineTo(x, z);
          else g.moveTo(x, z);
        }
        g.stroke();
      }
    },
  });
  const shape = new THREE.Shape(CARD_OUTLINE.map(([x, z]) => new THREE.Vector2(x, z)));
  // Die Form liegt in x/y; gekippt zeigt sie nach unten, deshalb gespiegelt aufbauen
  const geo = new THREE.ShapeGeometry(shape).rotateX(Math.PI / 2).translate(CX, CARD.top, CZ), index = geo.index!;
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i);
    index.setX(i, index.getX(i + 1));
    index.setX(i + 1, a);
  }
  geo.computeVertexNormals();
  return { geo, channel };
}

/** Hohe Teile rund um die Karte: Anschlussblock, Stromkabel und das Riserband, unter dem der Roboter hindurchfährt */
export function cardScene(m: MeshBuilder, fine: boolean) {
  m.veil = VEIL.card;
  m.at(TERMINAL.x, CARD.top - 0.02, TERMINAL.z, () => {
    const h = TERMINAL.top - CARD.top + 0.02;
    m.use(S.anodBlack).extrude(roundRect(4.9, 2.2, 0.35, 5), h, { bevel: 0.09, chamfer: S.aluCut, crease: 24 });
    for (const [x, z] of [[-2.1, -0.78], [2.1, -0.78], [-2.1, 0.78], [2.1, 0.78]] as const) m.at(x, h, z, () => {
      m.use(BRASS_CUT).cyl(0.17, 0.04, { seg: 16, bevel: 0.015 });
      m.use(S.icDark).cyl(0.08, 0.004, { y: 0.04, seg: 6, bevel: 0.001 });
    });
    m.at(0, 0.4, 1.1, () => m.use(BRASS).box(1.5, 0.16, 0.02, { bevel: 0.005 }));
  });

  // Stromstecker rechts, das Kabel taucht im Durchlass ab
  m.at(CARD.x1 + 0.2, LAYERS.pcb + 0.05, CARD_LOOM.z, () => m.use(S.plasticBlack).box(0.9, 0.62, 2.3, { bevel: 0.05 }));
  m.at(CARD.x1 + 0.95, LAYERS.pcb + 0.12, CARD_LOOM.z, () => m.use({ ...S.plasticBlack, color: 0x101114 }).box(0.8, 0.5, 2.1, { bevel: 0.06 }));
  sleeved(m, [v3(CARD.x1 + 1.2, 0.8, CARD_LOOM.z), v3(CARD.x1 + 1.7, 0.86, CARD_LOOM.z), v3(CARD_LOOM.x - 0.7, 1.15, CARD_LOOM.z), v3(CARD_LOOM.x - 0.1, 0.72, CARD_LOOM.z), v3(CARD_LOOM.x, -0.1, CARD_LOOM.z), v3(CARD_LOOM.x, -0.6, CARD_LOOM.z)], fine, { side: [0, 0, 1], cols: 6, rows: 2, colors: [0xe9e4d6, 0x1c6f78, 0xe9e4d6], r: 0.14, steps: fine ? 22 : 12 });

  // Riser: geschirmtes Band vom Steckplatz im Bogen zur Karte
  const { x, z0, z1, w } = RISER, plug: Surface = { ...S.plasticBlack, color: 0x101114 };
  const path = smoothPath([v3(0, 1.7, z0), v3(0, 2.35, z0), v3(0, 2.95, z0 + 0.55), v3(0, 3.05, z0 + 1.6), v3(0, 2.9, z1 - 1.3), v3(0, 2.3, z1 - 0.35), v3(0, 1.2, z1 - 0.1)], fine ? 34 : 18), last = path.length - 1;
  const cloth: Surface = { color: 0x1b1d21, rough: 0.62, metal: 0, bump: 0.8, pattern: 'braid', dust: 1 };
  m.at(x, 0, 0, () => {
    const nor = path.map((_, i) => {
      const t = path[Math.min(last, i + 1)].clone().sub(path[Math.max(0, i - 1)]).normalize();
      return v3(0, t.z, -t.y);
    });
    // Oberseite und Unterseite, dazu die Kanten
    for (const s of [1, -1]) m.use(cloth).grid(fine ? 60 : 30, last, (u, v) => {
      const i = Math.round(v * last), h = s * (0.05 + 0.022 * Math.abs(Math.sin(u * Math.PI * 16)));
      return [(u - 0.5) * w, path[i].y + nor[i].y * h, path[i].z + nor[i].z * h];
    }, { flip: s < 0, detailUv: true });
    for (const s of [1, -1]) m.use(cloth).tube(path.map((p) => v3((s * w) / 2, p.y, p.z)), 0.06, 7, { caps: false });
    m.at(0, 1.2, z0, () => m.use(plug).box(w + 0.45, 0.72, 0.66, { bevel: 0.05 }));
    m.at(0, 0.02, z1, () => m.use(plug).box(w + 0.6, 1.22, 0.86, { bevel: 0.06 }));
    m.at(0, 0.5, z1 - 0.44, () => m.use(BRASS).box(2.2, 0.3, 0.02, { bevel: 0.005 }));
  });
}

/** Schrauben und Gravur auf der Acrylplatte; liegen im selben Netz wie die übrigen befahrbaren Teile */
export function cardTop(k: Kit) {
  const m = k.mesh, y = CARD.top;
  for (const [x, z] of CARD_SCREWS) m.at(x, y - 0.012, z, () => {
    m.use(BRASS).cyl(0.24, 0.036, { seg: k.fine ? 24 : 14, bevel: 0.012 });
    m.use(S.icDark).extrude(Array.from({ length: 6 }, (_, i): P2 => [Math.cos((i / 6) * Math.PI * 2) * 0.1, Math.sin((i / 6) * Math.PI * 2) * 0.1]), 0.003, { y: 0.035, bevel: 0.001 });
  });
}
