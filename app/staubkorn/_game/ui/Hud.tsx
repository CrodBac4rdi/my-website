'use client';

import Link from 'next/link';
import { useRef, useSyncExternalStore } from 'react';
import type { Game } from '../game/game';
import type { Alarm, HudState } from '../game/hud';
import css from './game.module.css';
import { Meter, Overlay } from './Overlay';
import { Button, cx, Key, mg } from './parts';
import { Build, Shop } from './Shop';

function Tank({ tank, capacity }: { tank: number; capacity: number }) {
  const full = tank >= capacity;
  return (
    <div className={cx(css.tank, full && css.full)} role="meter" aria-label="Staubtank" aria-valuenow={tank} aria-valuemin={0} aria-valuemax={capacity} aria-valuetext={`${mg(tank)} von ${mg(capacity)} Milligramm`}>
      <div className={css.bar}><i style={{ transform: `scaleX(${Math.min(1, tank / capacity)})` }} /></div>
      <span>{full ? <b>Tank voll</b> : <>Tank {mg(tank)} / {mg(capacity)}</>}</span>
    </div>
  );
}

const ALARM: Record<Alarm['kind'], { name: string; todo: string; late: string }> = {
  short: { name: 'Kurzschluss', todo: 'Staub von der Stelle saugen, sonst fällt der Strom aus', late: 'Kein Strom, kein Ertrag. Saug die Stelle frei' },
  heat: { name: 'Hitzestau', todo: 'Staubmatte absaugen oder wegpusten, der Ertrag ist halbiert', late: 'Fast kein Ertrag mehr. Mach die Stelle frei' },
  fall: { name: 'Staublawine', todo: 'Hier zählt jetzt jeder Staub doppelt', late: '' },
};

function AlarmStrip({ a }: { a: Alarm }) {
  const t = ALARM[a.kind], soon = a.phase === 'warnt', late = a.phase === 'zuSpaet';
  return (
    <div className={a.kind === 'fall' ? css.warn : css.alarm} role="alert" data-solid>
      <span className={css.big}>{soon ? 'Achtung, Staublawine' : t.name}</span>
      {!late && <span className={cx(css.big, css.clock)}>{a.left} s</span>}
      <p>{soon ? 'Es rieselt schon. Gleich kommt alles herunter' : late ? t.late : `${a.place ? `${a.place}: ` : ''}${t.todo}`}</p>
      {!soon && <progress value={a.cleaned} max={1} aria-label="Schon sauber" />}
    </div>
  );
}

function Job({ s }: { s: HudState }) {
  if (s.alarm && !s.wide) return <AlarmStrip a={s.alarm} />;
  if (!s.goal || s.wiping || s.wide) return null;
  return (
    <div className={css.job} data-solid>
      {s.goal.text}
      {s.goal.progress !== null && <progress value={s.goal.progress} max={1} aria-label="Fortschritt des Auftrags" />}
    </div>
  );
}

function Hints({ s }: { s: HudState }) {
  const h = s.hints;
  if (s.wiping) return <p className={css.hints}>{s.touch ? 'Wische hin und her zum Vergleichen' : 'Bewege die Maus zum Vergleichen'}</p>;
  if (s.open || s.wide || (!h.drive && !h.suck && !h.look)) return null;
  return (
    <ul className={css.hints}>
      {s.touch ? (
        <>
          {h.drive && <li>Links ziehen: fahren</li>}
          {h.suck && <li>Rechts ziehen: saugen</li>}
        </>
      ) : (
        <>
          {h.drive && <li><Key>W</Key><Key>A</Key><Key>S</Key><Key>D</Key> fahren</li>}
          {h.suck && <li>Linke Maustaste halten: saugen</li>}
          {h.look && <li>Rechte Maustaste ziehen: Kamera</li>}
        </>
      )}
    </ul>
  );
}

const span = (s: number) => {
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  return [h && `${h} Std.`, m && `${m} Min.`].filter(Boolean).join(' ');
};

export function Hud({ game, onRestart }: { game: Game; onRestart: () => void }) {
  const s = useSyncExternalStore(game.hud.subscribe, game.hud.get, game.hud.get);
  const ring = useRef<SVGCircleElement>(null);
  const teach = s.hints.drive || s.hints.suck, busy = s.wiping || s.wide || (s.summary && s.done);
  return (
    <div className={css.hud}>
      <div className={css.shade} />
      <Overlay game={game} touch={s.touch} teach={teach && !s.wide} ring={ring} />
      {/[?&]fps\b/.test(window.location.search) && <Meter game={game} />}
      <div className={css.top}>
        <Link href="/" className={cx(css.btn, css.square, css.back)} aria-label="Spiel verlassen, zurück zur Startseite">
          <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M11 3.5 5.5 9l5.5 5.5" />
          </svg>
        </Link>
        <p className={css.purse}>
          <span className={css.big}>{mg(s.bank)} mg</span>
          {s.parts[0] > 0 && <small>{s.rate > 0 ? `+${mg(s.rate)} pro Minute` : 'Kein Strom'}</small>}
        </p>
        <Tank tank={s.tank} capacity={s.capacity} />
        <Job s={s} />
        <p className={css.clean}>
          <span className={css.big}>{Math.floor(s.cleaned * 100)} %</span>
          <small>sauber</small>
        </p>
        <Button act={() => game.toggleWipe()} className={cx(css.btn, css.compare)} aria-pressed={s.wiping} aria-label={s.wiping ? 'Nachher zeigen' : 'Vorher zeigen'}>
          <span>{s.wiping ? 'Nachher zeigen' : 'Vorher zeigen'}</span>
          <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden>
            <circle cx="10" cy="10" r="8" fill="none" stroke="currentColor" strokeWidth="2" />
            <path d="M10 2a8 8 0 0 0 0 16z" fill="currentColor" />
          </svg>
        </Button>
      </div>

      {!busy && !s.open && (
        <>
          <div className={css.tools} data-solid>
            {s.air > 0 && (
              <Button act={() => game.blow()} fast className={css.tool} aria-label="Druckluft">
                <svg viewBox="0 0 64 64" aria-hidden><circle ref={ring} cx="32" cy="32" r="31" fill="none" stroke="#ffd23f" strokeWidth="2.4" pathLength={1} strokeDasharray="1" /></svg>
                <span>Luft</span>
                <Key>F</Key>
              </Button>
            )}
            {s.rope && (
              <Button act={() => game.climb()} fast className={cx(css.rope, !s.rope.ready && css.locked)}>
                <Key>R</Key>
                {s.rope.ready ? s.rope.label : <span>Greifhaken <small>{mg(s.rope.price)} mg</small></span>}
              </Button>
            )}
          </div>
          <Build game={game} s={s} />
        </>
      )}

      <div className={css.toasts} role="status" aria-live="polite">
        {s.toasts.map((t) => (
          <p key={t.id} className={css.toast}>
            {t.text}
            {t.gain ? <b>+{mg(t.gain)} mg</b> : null}
          </p>
        ))}
      </div>
      {!(s.done && s.summary) && <Hints s={s} />}
      {s.done && s.summary && !s.wiping && !s.open && !s.away && (
        <div className={css.card}>
          <div>
            <p className={css.big}>Blitzsauber</p>
            <p>{mg(s.earned)} mg in {Math.floor(s.seconds / 60)}:{String(s.seconds % 60).padStart(2, '0')} Minuten</p>
            <p>Der PC läuft weiter: {mg(s.rate)} mg pro Minute, bei geschlossenem Spiel {mg(s.idle)}&nbsp;mg</p>
          </div>
          <div className={css.row}>
            <Button act={() => game.closeSummary()} className={cx(css.btn, css.dark)}>Weiterspielen</Button>
            <Button
              act={() => {
                game.renew();
                onRestart();
              }}
              className={cx(css.btn, css.plain)}
            >
              Neu verstauben
            </Button>
          </div>
        </div>
      )}
      {s.open && <Shop game={game} s={s} onRestart={onRestart} />}
      {s.away && (
        <div className={css.dialog} role="dialog" aria-label="Willkommen zurück">
          <div>
            <p className={css.big}>+{mg(s.away.gain)} mg</p>
            <p>So viel hat der PC in {span(s.away.seconds)} erwirtschaftet, während du weg warst.</p>
            <Button act={() => game.closeAway()} className={cx(css.btn, css.yellow)} autoFocus>Weiter</Button>
          </div>
        </div>
      )}
    </div>
  );
}
