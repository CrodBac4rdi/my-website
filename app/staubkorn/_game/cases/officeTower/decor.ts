import type { LabelAtlas } from '../../build/labelAtlas';
import { type MeshBuilder, roundRect, type Surface } from '../../build/meshBuilder';
import { S } from '../../build/surfaces';
import { type Decor, plain, screwdriver } from '../workshop';

const KEYS: Surface = { ...plain(0xd8cba6, 0.55), bump: 0.4, pattern: 'grain' }, DARK: Surface = { ...KEYS, color: 0xa99b78 };

/** Breite je Taste in Tastenmaß; Zahl allein = Lücke */
const ROWS: readonly (readonly (string | number)[])[] = [
  ['Esc', 1, 'F1', 'F2', 'F3', 'F4', 0.5, 'F5', 'F6', 'F7', 'F8', 0.5, 'F9', 'F10', 'F11', 'F12'],
  ['^', '1', '2', '3', '4', '5', '6', '7', '8', '9', '0', 'ß', '´', '←*2'],
  ['↹*1.5', 'Q', 'W', 'E', 'R', 'T', 'Z', 'U', 'I', 'O', 'P', 'Ü', '+', '↵*1.5'],
  ['⇩*1.75', 'A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L', 'Ö', 'Ä', '#', '*1.25'],
  ['⇧*1.25', '<', 'Y', 'X', 'C', 'V', 'B', 'N', 'M', ',', '.', '-', '⇧*2.75'],
  ['Strg*1.5', 1, 'Alt*1.5', '*7', 'AltGr*1.5', 1, 'Strg*1.5'],
];

/** Beige Tastatur, Mitte im Ursprung, Schrift zum Betrachter */
function keyboard(m: MeshBuilder, labels: LabelAtlas, fine: boolean) {
  const P = 1.9, W = 45, D = 15.4;
  m.use(KEYS).extrude(roundRect(W, D, 0.9, 6), 1.9, { bevel: 0.3 });
  m.at(0, 1.86, 0.6, () => m.use(DARK).extrude(roundRect(W - 2.2, D - 3.0, 0.3, 4), 0.08, { bevel: 0.02 }));
  const cap = (x: number, z: number, w: number, d: number, text: string, dark: boolean) => m.at(x, 1.9, z, () => {
    const top = fine && text ? labels.add(Math.round(40 * Math.max(1, w * 0.7)), 40, (g, a, b) => {
      g.fillStyle = 'rgba(48,42,30,0.95)';
      g.font = `600 ${b * (text.length > 1 ? 0.34 : 0.5)}px "Helvetica Neue", Arial, sans-serif`;
      g.textAlign = 'left';
      g.fillText(text, b * 0.12, b * 0.5, a * 0.86);
    }, `taste ${text} ${w.toFixed(1)}`) : undefined;
    m.use(dark ? DARK : KEYS).box(w * P - 0.12, 0.95, d * P - 0.12, { bevel: 0.1, taper: 0.2, top });
  });
  const z0 = -D / 2 + 3.0;
  ROWS.forEach((row, r) => {
    let x = -W / 2 + 1.5;
    for (const key of row) {
      if (typeof key === 'number') {
        x += key * P;
        continue;
      }
      const [text, size] = key.split('*'), w = Number(size ?? 1) || 1;
      cap(x + (w * P) / 2, z0 + r * P + (r ? 0.4 : 0), w, 1, text, w > 1 && w < 5);
      x += w * P;
    }
  });
  // Pfeile und Ziffernblock
  const nx = W / 2 - 1.5 - 4 * P;
  [['Num', '/', '*', '-'], ['7', '8', '9', '+'], ['4', '5', '6', ''], ['1', '2', '3', '↵'], ['0', '', ',', '']].forEach((row, r) => row.forEach((t, c) => cap(nx + (c + 0.5) * P, z0 + (r + 1) * P + 0.4, 1, 1, t === '*' ? '×' : t, c === 3 || r === 0)));
  const ax = nx - 0.5 - 3 * P;
  for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) cap(ax + (c + 0.5) * P, z0 + (r + 1) * P + 0.4, 1, 1, ['Einf', 'Pos1', '⇞', 'Entf', 'Ende', '⇟'][r * 3 + c], true);
  for (const [c, r, t] of [[1, 4, '↑'], [0, 5, '←'], [1, 5, '↓'], [2, 5, '→']] as const) cap(ax + (c + 0.5) * P, z0 + r * P + 0.4, 1, 1, t, true);
  for (let i = 0; i < 3; i++) m.at(nx + 1.4 + i * 2, 1.92, z0 + 0.1, () => m.use(plain(i ? 0x24502c : 0x7dff6a, 0.3)).box(0.5, 0.06, 0.22, { bevel: 0.02 }));
}

/** Kugelmaus mit zwei Tasten */
function mouse(m: MeshBuilder) {
  m.use(KEYS).pillow(6.2, 3.2, 10.4, { rc: 2.4, rt: 1.4, rb: 0.4, seg: 6, steps: 6 });
  m.at(0, 2.86, -2.9, () => m.use(DARK).box(0.08, 0.3, 4.2, { bevel: 0.02 }));
  m.at(0, 2.6, -0.8, () => m.use(DARK).box(5.7, 0.3, 0.08, { bevel: 0.02 }));
}

/** Diskette, 9 × 9,4 cm, liegt flach */
function floppyDisk(m: MeshBuilder, labels: LabelAtlas, color: number, title: string) {
  m.use({ ...plain(color, 0.42), bump: 0.4, pattern: 'grain' }).extrude([[-4.4, -4.7], [4.5, -4.7], [4.5, 4.2], [4.0, 4.7], [-4.4, 4.7]], 0.33, { bevel: 0.04 });
  m.at(0.3, 0.32, 3.2, () => m.use({ ...S.aluCan, dust: 0.1 }).box(4.6, 0.03, 2.9, { bevel: 0.01 }));
  m.at(1.3, 0.35, 3.2, () => m.use(plain(0x151310, 0.3)).box(1.0, 0.006, 2.2, { bevel: 0.002 }));
  const top = labels.add(330, 250, (g, w, h) => {
    g.fillStyle = 'rgba(238,234,220,1)';
    g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(190,60,44,1)';
    g.fillRect(0, 0, w, h * 0.16);
    g.fillStyle = 'rgba(60,70,110,0.5)';
    for (let i = 1; i < 5; i++) g.fillRect(w * 0.04, h * (0.16 + i * 0.165), w * 0.92, 2);
    g.fillStyle = 'rgba(30,44,120,0.95)';
    g.font = `700 ${h * 0.2}px "Bradley Hand", "Segoe Print", "Marker Felt", "Comic Sans MS", cursive`;
    title.split('|').forEach((t, i) => g.fillText(t, w * 0.07, h * (0.45 + i * 0.25), w * 0.86));
  });
  m.at(0, 0.325, -1.5, () => m.use(plain(0xffffff, 0.7)).box(7.0, 0.012, 5.3, { bevel: 0.003, top }));
}

/** Neben dem Bürotower: Tastatur, Maus, ein Stapel Disketten und der Schraubendreher */
export const officeDecor: Decor = (m, labels, fine, put, top) => {
  put(-54, top, 21, 0.16, () => keyboard(m, labels, fine), 45, 15.4, 0.9, 1.8);
  put(-25.5, 0, 21.6, 0.3, () => mouse(m), 6.0, 10.2, 2.4, 1.6);
  put(33.6, top, 6.4, 0.24, () => floppyDisk(m, labels, 0x24262b, 'TREIBER|Klang 16'), 9, 9.4, 0.4, 0.9);
  put(33.2, top + 0.35, 6.0, -0.12, () => floppyDisk(m, labels, 0x8e2f2a, 'BRIEFE|1994–96'), 9, 9.4, 0.4, 0.8);
  put(33.9, top + 0.7, 6.5, 0.42, () => floppyDisk(m, labels, 0x2c5d8f, 'SPIELE 3|Papa!'), 9, 9.4, 0.4, 0.8);
  put(-7, 0, 21.6, 0.1, () => screwdriver(m, fine), 17.4, 0.7, 0.3, 0.8, 9);
};
