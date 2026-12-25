'use client';

import { useEffect, useRef, useState, type RefObject } from 'react';
import { clamp, clamp01, damp } from '../core/math';
import type { Game } from '../game/game';
import type { Session } from '../game/session';
import type { Stick } from '../game/input';
import css from './game.module.css';

function place(el: HTMLElement | null, s: Stick, show: boolean, x: number, y: number) {
  if (!el) return;
  el.style.opacity = s.active ? '1' : show ? '.45' : '0';
  el.style.transform = `translate(${s.active ? s.ox : x}px, ${s.active ? s.oy : y}px)`;
  (el.firstElementChild as HTMLElement).style.transform = `translate(${s.x * 40}px, ${s.y * 40}px)`;
}

type Box = Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom'>;

/**
 * Schiebt ein Schild (halbe Breite `hw`, halbe Höhe `hh`) auf dem kürzesten Weg aus Knöpfen, Kästen und anderen Schildern
 * heraus. `was`: Wohin es bisher auswich; dabei bleibt es, solange ein anderer Weg nicht deutlich kürzer ist.
 */
function dodge(x: number, y: number, hw: number, hh: number, boxes: readonly Box[], w: number, h: number, was: { x: number; y: number }): [number, number] {
  const gap = 8;
  for (let n = 0; n < 6; n++) {
    const b = boxes.find((r) => x + hw > r.left - gap && x - hw < r.right + gap && y + hh > r.top - gap && y - hh < r.bottom + gap);
    if (!b) break;
    const ways = ([[b.left - gap - hw - x, 0], [b.right + gap + hw - x, 0], [0, b.top - gap - hh - y], [0, b.bottom + gap + hh - y]] as const)
      .filter(([a, c]) => x + a >= hw && x + a <= w - hw && y + c >= hh && y + c <= h - hh)
      .map(([a, c]) => [a, c, Math.abs(a + c) - (a * was.x + c * was.y > 1 ? 24 : 0)] as const)
      .sort((a, c) => a[2] - c[2]);
    if (!ways.length) break;
    x += ways[0][0];
    y += ways[0][1];
  }
  return [x, y];
}

/** Alles, was pro Bild wandert, geht am React-Zustand vorbei direkt ins DOM. */
export function Overlay({ session, touch, teach, ring }: { session: Session; touch: boolean; teach: boolean; ring: RefObject<SVGCircleElement | null> }) {
  const left = useRef<HTMLDivElement>(null), right = useRef<HTMLDivElement>(null), signs = useRef<HTMLDivElement>(null), pops = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let raf = 0, last = performance.now(), frame = 0, boxes: DOMRect[] = [];
    /** Wie weit die Schilder gerade ausweichen */
    const shifts = new Map<string, { x: number; y: number }>();
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const w = session.canvas.clientWidth, h = session.canvas.clientHeight, y = h - Math.min(150, h * 0.3);
      place(left.current, session.input.left, touch && teach, w * 0.2, y);
      place(right.current, session.input.right, touch && teach, w * 0.8, y);

      const marks = session.markers(), box = signs.current;
      if (box && frame++ % 10 === 0) {
        boxes = [...box.closest(`.${css.hud}`)!.querySelectorAll('[data-solid]')].map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0);
        for (const id of shifts.keys()) if (!marks.some((m) => m.id === id)) shifts.delete(id);
      }
      const taken: Box[] = [];
      if (box)
        [...box.children].forEach((c, i) => {
          const el = c as HTMLElement, m = marks[i];
          el.style.visibility = m ? 'visible' : 'hidden';
          if (!m) return;
          const sign = el.firstElementChild as HTMLElement, arrow = el.lastElementChild as HTMLElement;
          if (sign.textContent !== m.text) sign.textContent = m.text;
          el.dataset.tone = m.tone;
          const hw = sign.offsetWidth / 2, hh = sign.offsetHeight / 2, x = clamp(m.x, hw + 12, w - hw - 12);
          const [tx, ty] = dodge(x, m.y, hw, hh, [...boxes, ...taken], w, h, shifts.get(m.id) ?? { x: 0, y: 0 });
          taken.push({ left: tx - hw, right: tx + hw, top: ty - hh, bottom: ty + hh });
          const s = shifts.get(m.id) ?? { x: tx - x, y: ty - m.y };
          s.x = damp(s.x, tx - x, 14, dt);
          s.y = damp(s.y, ty - m.y, 14, dt);
          shifts.set(m.id, s);
          el.style.transform = `translate(${x + s.x}px, ${m.y + s.y}px)`;
          // Pfeil sitzt außen am Schild, egal in welche Richtung er zeigt. Ist es ausgewichen, zielt er trotzdem auf die Stelle.
          const a = m.angle !== null ? m.angle - Math.PI / 2 : Math.hypot(s.x, s.y) > 12 ? Math.atan2(m.spot.y - m.y - s.y, m.spot.x - x - s.x) - Math.PI / 2 : 0;
          const r = Math.min(hw / Math.max(1e-3, Math.abs(Math.sin(a))), hh / Math.max(1e-3, Math.abs(Math.cos(a)))) + 4;
          arrow.style.transform = `rotate(${a}rad) translate(0, ${r}px)`;
        });

      const list = session.hud.pops;
      for (const p of list) p.t += dt;
      while (list.length && list[0].t > 1.2) list.shift();
      if (pops.current)
        [...pops.current.children].forEach((c, i) => {
          const el = c as HTMLElement, p = list[i], at = p && session.rig.wide < 0.4 && session.screen(p.x, p.y, p.z);
          el.style.opacity = at ? String(clamp01((1.2 - p.t) * 3)) : '0';
          if (!at) return;
          if (el.textContent !== p.text) el.textContent = p.text;
          el.style.transform = `translate(${at.x}px, ${at.y - 46 * (1 - Math.exp(-p.t * 3))}px) translate(-50%, -50%) scale(${0.7 + 0.3 * Math.min(1, p.t * 7)})`;
        });
      if (ring.current) ring.current.style.strokeDashoffset = String(1 - session.play.air.ready);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [session, touch, teach, ring]);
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
