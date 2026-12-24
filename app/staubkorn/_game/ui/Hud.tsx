'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, useSyncExternalStore, type MouseEvent, type ReactNode, type RefObject } from 'react';
import type { Game } from '../game/game';
import type { HudState } from '../game/hud';
import type { Stick } from '../game/input';

const mg = (v: number) => new Intl.NumberFormat('de-DE').format(Math.round(v));
const shade = { textShadow: '0 1px 3px rgba(0,0,0,.85)' };
// Dunkle Bildecken wie bei einem Makroobjektiv: Schrift bleibt auch über hellem Staub lesbar
const corner = (side: 'left' | 'right') => ({ background: `radial-gradient(ellipse at top ${side}, rgba(7,8,10,.78), rgba(7,8,10,.42) 45%, transparent 72%)` });

function Tank({ tank, capacity }: { tank: number; capacity: number }) {
  const f = Math.min(1, tank / capacity);
  const full = f >= 1;
  return (
    <div className="flex items-end gap-3" role="meter" aria-label="Staubtank" aria-valuenow={tank} aria-valuemin={0} aria-valuemax={capacity} aria-valuetext={`${mg(tank)} von ${mg(capacity)} Milligramm`}>
      <div className="relative h-20 w-4 overflow-hidden rounded-[6px] border-2 border-[#f3ede1]/80 bg-[#10111d] sm:h-32 sm:w-[18px] [@media(max-height:480px)]:h-16">
        <div className="absolute inset-0 origin-bottom transition-transform duration-150 ease-linear" style={{ transform: `scaleY(${f})`, background: full ? '#ffd23f' : '#b5aa9c' }} />
        {[0.25, 0.5, 0.75].map((t) => (
          <span key={t} className="absolute right-0 h-px w-1.5 bg-[#f3ede1]/70" style={{ bottom: `${t * 100}%` }} />
        ))}
      </div>
      <p className="text-sm leading-snug text-[#dcd6cf]" style={shade}>
        {full ? <span className="font-bold text-[#ffd23f]">Tank voll</span> : 'Tank'}
        <br />
        <span className="text-base font-bold tabular-nums text-[#f3ede1] sm:text-lg">{mg(tank)}</span> <span className="tabular-nums">/ {mg(capacity)} mg</span>
      </p>
    </div>
  );
}

function Key({ children }: { children: ReactNode }) {
  return <kbd className="inline-grid h-6 min-w-6 place-items-center rounded-[4px] border border-[#f3ede1]/45 bg-[#10111d] px-1.5 font-sans text-xs font-bold text-[#f3ede1]">{children}</kbd>;
}

function Hints({ s }: { s: HudState }) {
  const h = s.hints;
  if (s.wiping) return <p className="text-sm font-medium" style={shade}>{s.touch ? 'Wische hin und her zum Vergleichen' : 'Bewege die Maus zum Vergleichen'}</p>;
  if (!h.drive && !h.suck && !h.look) return null;
  const row = 'flex items-center gap-1.5';
  return (
    <ul className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-sm font-medium" style={shade}>
      {s.touch ? (
        <>
          {h.drive && <li>Links ziehen: fahren</li>}
          {h.suck && <li>Rechts ziehen: saugen</li>}
        </>
      ) : (
        <>
          {h.drive && (
            <li className={row}>
              <Key>W</Key>
              <Key>A</Key>
              <Key>S</Key>
              <Key>D</Key>
              <span className="ml-1">fahren</span>
            </li>
          )}
          {h.suck && <li>Linke Maustaste halten: saugen</li>}
          {h.look && <li>Rechte Maustaste ziehen: Kamera</li>}
        </>
      )}
    </ul>
  );
}

function place(el: HTMLDivElement | null, s: Stick, show: boolean, x: number, y: number) {
  if (!el) return;
  el.style.opacity = s.active ? '1' : show ? '.45' : '0';
  el.style.transform = `translate(${s.active ? s.ox : x}px, ${s.active ? s.oy : y}px)`;
  (el.firstElementChild as HTMLElement).style.transform = `translate(${s.x * 40}px, ${s.y * 40}px)`;
}

function StickRing({ ref }: { ref: RefObject<HTMLDivElement | null> }) {
  return (
    <div ref={ref} className="absolute -left-14 -top-14 grid h-28 w-28 place-items-center rounded-full border-2 border-[#f3ede1]/55 opacity-0 transition-opacity duration-200">
      <span className="h-12 w-12 rounded-full border-2 border-[#f3ede1] bg-[#10111d]/60" />
    </div>
  );
}

/** Alles, was pro Bild wandert, geht am React-Zustand vorbei direkt ins DOM. */
function Overlay({ game, touch, teach }: { game: Game; touch: boolean; teach: boolean }) {
  const left = useRef<HTMLDivElement>(null), right = useRef<HTMLDivElement>(null), dock = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const w = game.canvas.clientWidth, h = game.canvas.clientHeight;
      place(left.current, game.input.left, touch && teach, w * 0.2, h - Math.min(150, h * 0.3));
      place(right.current, game.input.right, touch && teach, w * 0.8, h - Math.min(150, h * 0.3));
      const m = game.dockMarker(), el = dock.current;
      if (!el) return;
      el.style.opacity = m ? '1' : '0';
      if (m) {
        el.style.transform = `translate(${m.x}px, ${m.y}px)`;
        // Pfeil sitzt außen am Schild, egal in welche Richtung er zeigt
        const sign = el.firstElementChild as HTMLElement;
        const r = Math.min(sign.offsetWidth / 2 / Math.abs(Math.sin(m.angle)), sign.offsetHeight / 2 / Math.abs(Math.cos(m.angle))) + 4;
        (el.lastElementChild as HTMLElement).style.transform = `rotate(${m.angle}rad) translate(0, ${r}px)`;
      }
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [game, touch, teach]);
  return (
    <div className="absolute inset-0 overflow-hidden" aria-hidden>
      <StickRing ref={left} />
      <StickRing ref={right} />
      <div ref={dock} className="absolute left-0 top-0 h-0 w-0 opacity-0 transition-opacity duration-300">
        <span className="absolute -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-[3px] bg-[#ffd23f] px-2.5 py-1 text-sm font-bold text-[#10111d]">Zum Depot</span>
        <span className="absolute -left-1.5 -top-1 block border-x-[6px] border-t-8 border-x-transparent border-t-[#ffd23f]" />
      </div>
    </div>
  );
}

/** `?fps` in der Adresse: Messwerte zum Vergleichen echter Geräte. */
function Meter({ game }: { game: Game }) {
  const [text, setText] = useState('');
  useEffect(() => {
    const id = setInterval(() => {
      const { fps, quality, size, eased } = game.stats;
      setText(`${Math.round(fps)} fps, ${quality}, ${size.join(' × ')}${eased ? `, Sparstufe ${eased}` : ''}`);
    }, 500);
    return () => clearInterval(id);
  }, [game]);
  return <p className="absolute bottom-0 left-0 whitespace-nowrap bg-[#10111d] pb-[max(2px,env(safe-area-inset-bottom))] pl-[max(16px,env(safe-area-inset-left))] pr-2 pt-0.5 text-xs tabular-nums portrait:bottom-[calc(max(18px,env(safe-area-inset-bottom))+26px)] portrait:pb-0.5">{text}</p>;
}

const button =
  'pointer-events-auto inline-flex h-11 items-center justify-center whitespace-nowrap rounded-full border border-[#f3ede1]/30 bg-[#10111d] px-4 text-sm font-bold text-[#f3ede1] hover:border-[#f3ede1]/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ffd23f] aria-pressed:bg-[#f3ede1] aria-pressed:text-[#10111d]';

export function Hud({ game, onRestart }: { game: Game; onRestart: () => void }) {
  const s = useSyncExternalStore(game.hud.subscribe, game.hud.get, game.hud.get);
  const teach = s.hints.drive || s.hints.suck;
  const min = Math.floor(s.seconds / 60);
  const toggle = (e: MouseEvent<HTMLButtonElement>) => {
    game.toggleWipe();
    // Nach einem Mausklick soll die Leertaste wieder saugen, nicht den Knopf drücken
    if (e.detail > 0) e.currentTarget.blur();
  };
  return (
    <div className="pointer-events-none absolute inset-0 select-none text-[#f3ede1]">
      <div className="absolute left-0 top-0 h-56 w-72 sm:h-72 sm:w-96" style={corner('left')} />
      <div className="absolute right-0 top-0 h-52 w-80 sm:h-64 sm:w-[30rem]" style={corner('right')} />
      <div className={`absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-[#07080a]/75 to-transparent transition-opacity duration-500 ${teach || s.wiping ? 'opacity-100' : 'opacity-0'}`} />
      <Overlay game={game} touch={s.touch} teach={teach} />
      {/[?&]fps\b/.test(window.location.search) && <Meter game={game} />}
      <div
        className="absolute inset-0 flex flex-col justify-between"
        style={{ padding: 'max(14px, env(safe-area-inset-top)) max(16px, env(safe-area-inset-right)) max(18px, env(safe-area-inset-bottom)) max(16px, env(safe-area-inset-left))' }}
      >
        <div className="flex flex-col gap-3 sm:gap-4">
          <div className="flex items-start justify-between gap-3">
            <Link href="/" className={`${button} w-11 px-0`} aria-label="Spiel verlassen, zurück zur Startseite">
              <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M11 3.5 5.5 9l5.5 5.5" />
              </svg>
            </Link>
            <div className="flex items-start gap-3 sm:gap-6">
              <button type="button" className={button} aria-pressed={s.wiping} onClick={toggle}>
                {s.wiping ? 'Nachher zeigen' : 'Vorher zeigen'}
              </button>
              <p className="whitespace-nowrap pt-1 text-right leading-none" style={shade}>
                <span className="font-display text-[clamp(1.4rem,min(7vw,9vh),2.8rem)] tabular-nums">{Math.floor(s.cleaned * 100)} %</span>
                <span className="mt-1.5 block text-sm text-[#dcd6cf]">sauber</span>
              </p>
            </div>
          </div>
          <div className="flex items-start justify-between gap-4">
            <Tank tank={s.tank} capacity={s.capacity} />
            <p className="text-right text-sm leading-snug text-[#dcd6cf]" style={shade}>
              Depot
              <br />
              <span className="text-base font-bold tabular-nums text-[#f3ede1] sm:text-lg">{mg(s.bank)} mg</span>
            </p>
          </div>
        </div>

        <div className="flex flex-col items-center gap-4">
          <div className="flex flex-col items-center gap-1.5" role="status" aria-live="polite">
            {s.toasts.map((t) => (
              <p key={t.id} className="animate-obi-in rounded-[3px] bg-[#ffd23f] px-3 py-1.5 text-sm font-bold text-[#10111d]">
                {t.text}
                {t.gain ? <span className="ml-2 tabular-nums">+{mg(t.gain)} mg</span> : null}
              </p>
            ))}
          </div>
          {s.summary && !s.wiping ? (
            <div className="animate-obi-in pointer-events-auto flex w-full max-w-2xl flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-[4px] bg-[#ffd23f] px-5 py-4 text-[#10111d]">
              <p className="leading-snug">
                <span className="font-display text-2xl">Blitzsauber</span>
                <br />
                <span className="text-sm font-medium tabular-nums">
                  {mg(s.bank + s.tank)} mg Staub in {min}:{String(s.seconds % 60).padStart(2, '0')} Minuten
                </span>
              </p>
              <button type="button" onClick={onRestart} className="h-11 rounded-full bg-[#10111d] px-5 text-sm font-bold text-[#f3ede1] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#10111d]">
                Neu verstauben
              </button>
            </div>
          ) : !s.done || s.wiping ? (
            <Hints s={s} />
          ) : null}
        </div>
      </div>
    </div>
  );
}
