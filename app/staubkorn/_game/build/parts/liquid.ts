import * as THREE from 'three';
import { v3 } from '../kit';
import { drawGlyph, type LabelAtlas } from '../labelAtlas';
import { circle, roundRect, smoothPath, type MeshBuilder } from '../meshBuilder';
import { rgb, S } from '../surfaces';

/** Pumpenblock einer Komplettwasserkühlung. Steht auf y = 0 (Sockel), Achse +y. */
export function pumpBlock(m: MeshBuilder, labels: LabelAtlas, lamp: number, fine: boolean) {
  const seg = fine ? 72 : 44, R = 3.5;
  // Kupferplatte, Halterahmen mit vier Federschrauben
  m.use(S.copper).box(5, 0.35, 5, { bevel: 0.06 });
  m.use(S.steel).extrude(roundRect(9.6, 9.6, 1.6, 5), 0.18, { y: 0.35, bevel: 0.04, holes: [circle(3.2, seg)] });
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
    m.at(x * 3.95, 0.5, z * 3.95, () => {
      m.use(S.steel).cyl(0.16, 1.1, { seg: 12 });
      for (let i = 0; i < 5; i++) m.use(S.aluCan).lathe([[0.2, 0.1 + i * 0.16], [0.27, 0.14 + i * 0.16], [0.2, 0.18 + i * 0.16]], 16);
      m.use(S.anodBlack).cyl(0.42, 0.5, { y: 0.95, seg: 22, bevel: 0.08 });
    });
  }
  m.use(S.anodBlack).lathe([[3.2, 0.35], [R, 0.6], [R, 4.1], [R - 0.05, 4.18]], seg, { crease: 34 });
  // umlaufende Rillen
  for (let i = 0; i < 5; i++) m.use(S.aluCut).lathe([[R + 0.002, 1.2 + i * 0.26], [R + 0.02, 1.22 + i * 0.26], [R + 0.02, 1.25 + i * 0.26], [R + 0.002, 1.27 + i * 0.26]], seg);
  // zwei Leuchtringe mit dunklem Spiegel dazwischen
  m.use(rgb(lamp, 1.1)).lathe([[R - 0.02, 4.16], [R + 0.04, 4.22], [R + 0.04, 4.46], [R - 0.02, 4.54]], seg, { crease: 50 });
  m.use(S.anodBlack).lathe([[R - 0.02, 4.54], [R, 4.6], [R, 4.92], [R - 0.12, 5.04], [R - 0.3, 5.06]], seg, { crease: 34 });
  m.use(rgb(lamp, 0.9)).lathe([[R - 0.3, 5.05], [R - 0.34, 5.075], [R - 0.52, 5.075], [R - 0.56, 5.05]], seg, { crease: 50 });
  const cap = labels.add(420, 420, (g, w) => {
    const c = w / 2;
    g.fillStyle = g.strokeStyle = 'rgba(232,235,238,0.96)';
    drawGlyph(g, c, c * 0.82, w * 0.13, 1);
    g.textAlign = 'center';
    g.font = `800 ${w * 0.1}px "Helvetica Neue", Arial, sans-serif`;
    g.fillText('GEZEITEN', c, c * 1.38);
    g.font = `600 ${w * 0.046}px "Helvetica Neue", Arial, sans-serif`;
    g.fillText('360', c, c * 1.54);
  });
  m.use({ color: 0x0b0c0e, rough: 0.08, metal: 0, bump: 0, dust: 1 }).reliefDisc(R - 0.54, 5.06, seg, 1, () => 0, cap);
}

/** Zwei umflochtene Schläuche nebeneinander, `gap` in Richtung `side` */
export function hoses(m: MeshBuilder, points: readonly THREE.Vector3[], side: THREE.Vector3, gap: number, fine: boolean, r = 0.62) {
  for (const s of [-1, 1]) {
    const p = smoothPath(points.map((q, i) => q.clone().addScaledVector(side, (s * gap) / 2 * (1 + 0.25 * Math.sin((i / (points.length - 1)) * Math.PI)))), fine ? 44 : 24);
    m.use({ color: 0x1b1c1f, rough: 0.72, metal: 0, bump: 0.95, pattern: 'braid' }).tube(p, r, fine ? 18 : 11, { caps: false, detailUv: true });
    for (const [a, b] of [[p[0], p[1]], [p[p.length - 1], p[p.length - 2]]]) {
      const dir = b.clone().sub(a).normalize();
      const q = new THREE.Quaternion().setFromUnitVectors(v3(0, 1, 0), dir);
      m.with(new THREE.Matrix4().makeRotationFromQuaternion(q).setPosition(a), () => {
        m.use(S.anodBlack).lathe([[r + 0.14, -0.1], [r + 0.16, 0], [r + 0.16, 1.05], [r + 0.1, 1.15], [r - 0.05, 1.18]], fine ? 28 : 18, { crease: 40 });
        m.use(S.aluCut).lathe([[r + 0.16, 0.42], [r + 0.175, 0.44], [r + 0.175, 0.56], [r + 0.16, 0.58]], fine ? 28 : 18);
      });
    }
  }
}

/** Radiator in der x/z-Ebene, Mitte im Ursprung, Unterkante y = 0 */
export function radiator(m: MeshBuilder, w: number, d: number, h: number, fine: boolean) {
  for (const s of [-1, 1]) m.at(0, 0, s * (d / 2 - 0.2), () => m.use(S.anodBlack).box(w, h, 0.4, { bevel: 0.05 }));
  for (const s of [-1, 1]) m.at(s * (w / 2 - 0.9), 0, 0, () => m.use(S.anodBlack).box(1.8, h, d - 0.4, { bevel: 0.12 }));
  // flache Rohre, dazwischen Lamellen
  const n = 11, inner = w - 3.6;
  for (let i = 0; i < n; i++) m.at(0, 0, (i / (n - 1) - 0.5) * (d - 1.1), () => m.use(S.anodBlack).box(inner, h - 0.2, 0.18, { y: 0.1, bevel: 0.04 }));
  const fins = fine ? 110 : 56;
  for (let i = 0; i < fins; i++) m.at(((i + 0.5) / fins - 0.5) * inner, 0, 0, () => m.use({ ...S.anodBlack, color: 0x3a3d42 }).box(0.03, h - 0.36, d - 0.9, { y: 0.18, bevel: 0.004 }), (i % 2 ? 1 : -1) * 0.012);
}
