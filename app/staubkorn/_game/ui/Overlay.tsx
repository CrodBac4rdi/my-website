'use client';

import { useEffect, useRef, useState, type RefObject } from 'react';
import { clamp01 } from '../core/math';
import type { Game } from '../game/game';
import type { Stick } from '../game/input';
import css from './game.module.css';

function place(el: HTMLElement | null, s: Stick, show: boolean, x: number, y: number) {
  if (!el) return;
  el.style.opacity = s.active ? '1' : show ? '.45' : '0';
  el.style.transform = `translate(${s.active ? s.ox : x}px, ${s.active ? s.oy : y}px)`;
  (el.firstElementChild as HTMLElement).style.transform = `translate(${s.x * 40}px, ${s.y * 40}px)`;
}

/** Alles, was pro Bild wandert, geht am React-Zustand vorbei direkt ins DOM. */
export function Overlay({ game, touch, teach, ring }: { game: Game; touch: boolean; teach: boolean; ring: RefObject<SVGCircleElement | null> }) {
  const left = useRef<HTMLDivElement>(null), right = useRef<HTMLDivElement>(null), signs = useRef<HTMLDivElement>(null), pops = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let raf = 0, last = performance.now();
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const w = game.canvas.clientWidth, h = game.canvas.clientHeight, y = h - Math.min(150, h * 0.3);
      place(left.current, game.input.left, touch && teach, w * 0.2, y);
      place(right.current, game.input.right, touch && teach, w * 0.8, y);

      const marks = game.markers(), box = signs.current;
      if (box)
        [...box.children].forEach((c, i) => {
          const el = c as HTMLElement, m = marks[i];
          el.style.visibility = m ? 'visible' : 'hidden';
          if (!m) return;
          const sign = el.firstElementChild as HTMLElement, arrow = el.lastElementChild as HTMLElement;
          if (sign.textContent !== m.text) sign.textContent = m.text;
          el.dataset.tone = m.tone;
          const edge = sign.offsetWidth / 2 + 12;
          el.style.transform = `translate(${Math.min(w - edge, Math.max(edge, m.x))}px, ${m.y}px)`;
          // Pfeil sitzt außen am Schild, egal in welche Richtung er zeigt
          const a = m.angle === null ? 0 : m.angle - Math.PI / 2;
          const r = Math.min(sign.offsetWidth / 2 / Math.max(1e-3, Math.abs(Math.sin(a))), sign.offsetHeight / 2 / Math.max(1e-3, Math.abs(Math.cos(a)))) + 4;
          arrow.style.transform = `rotate(${a}rad) translate(0, ${r}px)`;
        });

      const list = game.hud.pops;
      for (const p of list) p.t += dt;
      while (list.length && list[0].t > 1.2) list.shift();
      if (pops.current)
        [...pops.current.children].forEach((c, i) => {
          const el = c as HTMLElement, p = list[i], at = p && game.rig.wide < 0.4 && game.screen(p.x, p.y, p.z);
          el.style.opacity = at ? String(clamp01((1.2 - p.t) * 3)) : '0';
          if (!at) return;
          if (el.textContent !== p.text) el.textContent = p.text;
          el.style.transform = `translate(${at.x}px, ${at.y - 46 * (1 - Math.exp(-p.t * 3))}px) translate(-50%, -50%) scale(${0.7 + 0.3 * Math.min(1, p.t * 7)})`;
        });
      if (ring.current) ring.current.style.strokeDashoffset = String(1 - game.play.air.ready);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [game, touch, teach, ring]);
  return (
    <div className={css.fill} aria-hidden>
      <div ref={left} className={css.stick}><i /></div>
      <div ref={right} className={css.stick}><i /></div>
      <div ref={pops}>{[0, 1, 2, 3, 4, 5].map((i) => <span key={i} className={`${css.pop} ${css.big}`} />)}</div>
      <div ref={signs}>
        {[0, 1, 2].map((i) => (
          <div key={i} className={css.marker}><b /><i /></div>
        ))}
      </div>
    </div>
  );
}

/** `?fps` in der Adresse: Messwerte zum Vergleichen echter Geräte. */
export function Meter({ game }: { game: Game }) {
  const [text, setText] = useState('');
  useEffect(() => {
    const id = setInterval(() => {
      const { fps, quality, size, eased, calls, tris } = game.stats;
      setText(`${Math.round(fps)} fps, ${quality}, ${size.join(' × ')}, ${calls} Aufrufe, ${(tris / 1e6).toFixed(1)} Mio.${eased ? `, Sparstufe ${eased}` : ''}`);
    }, 500);
    return () => clearInterval(id);
  }, [game]);
  return <p className={css.meter}>{text}</p>;
}
