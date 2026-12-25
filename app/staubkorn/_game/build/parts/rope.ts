import type { Kit } from '../kit';
import { circle, roundRect, type Surface } from '../meshBuilder';
import { S } from '../surfaces';

/** Landeplatz einer Seilstation: flache Scheibe mit Warnring */
export function pad(k: Kit) {
  const m = k.mesh, ring = k.labels.add(150, 150, (g, w) => {
    g.fillStyle = 'rgba(24,25,28,0.95)';
    for (let i = 0; i < 12; i++) {
      g.beginPath();
      g.arc(w / 2, w / 2, w * 0.48, (i / 12) * Math.PI * 2, ((i + 0.5) / 12) * Math.PI * 2);
      g.arc(w / 2, w / 2, w * 0.36, ((i + 0.62) / 12) * Math.PI * 2, ((i + 0.12) / 12) * Math.PI * 2, true);
      g.fill();
    }
    g.beginPath();
    g.moveTo(w * 0.5, w * 0.24);
    g.lineTo(w * 0.68, w * 0.5);
    g.lineTo(w * 0.57, w * 0.5);
    g.lineTo(w * 0.57, w * 0.74);
    g.lineTo(w * 0.43, w * 0.74);
    g.lineTo(w * 0.43, w * 0.5);
    g.lineTo(w * 0.32, w * 0.5);
    g.fill();
  }, 'landeplatz');
  m.use(S.rubber).extrude(circle(0.72, 40), 0.02, { bevel: 0.008 });
  m.use({ color: 0xf3b512, rough: 0.45, metal: 0, bump: 0.2, pattern: 'powder' }).extrude(circle(0.66, 40), 0.034, { bevel: 0.01, top: { rect: ring, w: 1.32, d: 1.32 } });
}

/** Kleiner Kran: Mast mit Ausleger, an der Spitze läuft das Seil. (tx, tz) Spitze auf der Karte, `h` darüber */
export function crane(k: Kit, x: number, z: number, tx: number, tz: number, h: number) {
  const m = k.mesh, yellow: Surface = { color: 0xf3b512, rough: 0.42, metal: 0, bump: 0.12, pattern: 'powder', coat: 0.8 };
  const L = Math.hypot(tx - x, tz - z), yaw = Math.atan2(-(tz - z), tx - x);
  k.place(x, z, 0, () => {
    m.use(S.anodBlack).extrude(roundRect(0.62, 0.62, 0.1, 4), 0.07, { bevel: 0.02 });
    for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) m.at(a * 0.21, 0.07, b * 0.21, () => m.use(S.steel).cyl(0.055, 0.035, { seg: 6, bevel: 0.008 }));
    m.use(yellow).cyl(0.075, h - 0.1, { y: 0.07, seg: 20, bevel: 0.01 });
    m.use(S.anodBlack).cyl(0.11, 0.15, { y: h - 0.15, seg: 22, bevel: 0.03 });
    m.at(0, 0, 0, () => {
      m.at(L / 2 - 0.14, h - 0.07, 0, () => m.use(yellow).box(L + 0.42, 0.095, 0.095, { bevel: 0.018 }));
      m.at(L * 0.34, h - 0.52, 0, () => m.use(S.aluCut).box(L * 0.82, 0.035, 0.035, { bevel: 0.008 }), 0, 0, 0.62);
      // Umlenkrolle
      m.at(L, h - 0.1, 0.05, () => {
        m.use(S.anodBlack).lathe([[0.02, -0.05], [0.13, -0.045], [0.1, -0.02], [0.1, 0.02], [0.13, 0.045], [0.02, 0.05]], 24, { crease: 40 });
        for (const s of [-1, 1]) m.at(0, s * 0.055, 0, () => m.use(yellow).box(0.12, 0.012, 0.24, { bevel: 0.004 }));
      }, 0, Math.PI / 2);
    }, yaw);
    k.disc(0.32, 0.07, { cap: false });
    k.disc(0.12, 1.3, { cap: false });
  });
}
