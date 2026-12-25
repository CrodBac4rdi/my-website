'use client';

import { useEffect, useRef } from 'react';
import { makeRng, Noise2, smoothstep } from '../core/math';
import type { ViewState } from '../game/game';
import css from './game.module.css';
import { cx } from './parts';

const SIZE = 320;

/** Staubschwaden als Kachel, einmal gemalt. Bewegt werden sie nur mit transform und opacity: Das läuft weiter, während der PC dahinter gebaut wird. */
function paint(canvas: HTMLCanvasElement, seed: number, cover: number) {
  canvas.width = canvas.height = SIZE;
  const g = canvas.getContext('2d')!, img = g.createImageData(SIZE, SIZE), noise = new Noise2(seed), rng = makeRng(seed);
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++) {
      const u = (x / SIZE) * 5, v = (y / SIZE) * 5;
      const warp = noise.fbm(u * 0.8 + 4, v * 0.8, 2) * 1.4;
      const d = 0.5 + 0.62 * noise.fbm(u + warp, v - warp, 4), e = 0.5 + 0.5 * noise.fbm(u * 2.4 + 9, v * 2.4 + warp, 3);
      // Am Rand der Kachel dünner, damit keine Kante zu sehen ist
      const r = Math.hypot(x / SIZE - 0.5, y / SIZE - 0.5) * 2, k = (y * SIZE + x) * 4, l = 0.62 + 0.5 * e + rng.range(-0.03, 0.03);
      img.data[k] = 176 * l;
      img.data[k + 1] = 164 * l;
      img.data[k + 2] = 149 * l;
      img.data[k + 3] = 255 * smoothstep(cover, cover + 0.34, d) * smoothstep(1, 0.72, r);
    }
  g.putImageData(img, 0, 0);
}

/** Staubwolke vor dem Objektiv: verdeckt den Umbau zwischen Werkbank und PC */
export function Cloud({ c }: { c: NonNullable<ViewState['cloud']> }) {
  const a = useRef<HTMLCanvasElement>(null), b = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (a.current) paint(a.current, 11, 0.3);
    if (b.current) paint(b.current, 29, 0.42);
  }, []);
  return (
    <div className={css.cloud} data-phase={c.phase} role="status">
      <i />
      <canvas ref={a} aria-hidden />
      <canvas ref={b} aria-hidden />
      {c.name && (
        <div>
          <p className={cx(css.big, css.name)}>{c.name}</p>
          <p>{c.hint}</p>
        </div>
      )}
    </div>
  );
}
