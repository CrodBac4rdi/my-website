'use client';

import { useRef, useSyncExternalStore } from 'react';
import type { Alarm, HudState } from '../game/hud';
import type { Session } from '../game/session';
import css from './game.module.css';
import { Overlay } from './Overlay';
import { Away, Button, cx, Key, mg } from './parts';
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
  leak: { name: 'Leck', todo: 'Saug das Wasser auf, bevor es an den Strom kommt', late: 'Kein Strom, kein Ertrag. Saug das Wasser auf' },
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

export function Hud({ session }: { session: Session }) {
  const s = useSyncExternalStore(session.hud.subscribe, session.hud.get, session.hud.get);
  const ring = useRef<SVGCircleElement>(null);
  const teach = s.hints.drive || s.hints.suck, busy = s.wiping || s.wide || (s.summary && s.done);
  return (
    <div className={css.hud}>
      <div className={css.shade} />
      <Overlay session={session} touch={s.touch} teach={teach && !s.wide} ring={ring} />
      <div className={css.top}>
        <Button act={() => session.leave()} className={cx(css.btn, css.square, css.back)} aria-label="Zurück zur Werkstatt">
          <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M11 3.5 5.5 9l5.5 5.5" />
          </svg>
        </Button>
        <p className={css.purse}>
          <span className={css.big}>{mg(s.bank)} mg</span>
          {s.done ? (
            <small>im Staubglas<span className={css.roomy}>, +{mg(s.rate)} pro Minute</span></small>
          ) : (
            s.parts[0] > 0 && <small>{s.rate > 0 ? `+${mg(s.rate)} pro Minute` : 'Kein Strom'}</small>
          )}
        </p>
        {!s.done && <Tank tank={s.tank} capacity={s.capacity} />}
        <Job s={s} />
        <p className={css.clean}>
          <span className={css.big}>{Math.floor(s.cleaned * 100)} %</span>
          <small>sauber</small>
        </p>
        <Button act={() => session.toggleWipe()} className={cx(css.btn, css.compare)} aria-pressed={s.wiping} aria-label={s.wiping ? 'Nachher zeigen' : 'Vorher zeigen'}>
          <span>{s.wiping ? 'Nachher zeigen' : 'Vorher zeigen'}</span>
          <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden>
            <circle cx="10" cy="10" r="8" fill="none" stroke="currentColor" strokeWidth="2" />
            <path d="M10 2a8 8 0 0 0 0 16z" fill="currentColor" />
          </svg>
        </Button>
        <div className={css.toasts} role="status" aria-live="polite">
          {s.toasts.map((t) => (
            <p key={t.id} className={css.toast} data-solid>
              {t.text}
              {t.gain ? <b>+{mg(t.gain)} mg</b> : null}
            </p>
          ))}
        </div>
      </div>

      {!busy && !s.open && (
        <>
          <div className={css.tools} data-solid>
            {s.turbo > 0 && (
              <div className={cx(css.tool, css.turbo)}>
                <svg viewBox="0 0 64 64" aria-hidden><circle cx="32" cy="32" r="31" fill="none" stroke="#ffd23f" strokeWidth="2.4" pathLength={1} strokeDasharray="1" style={{ strokeDashoffset: 1 - s.turbo }} /></svg>
                <span>Turbo</span>
              </div>
            )}
            {s.air > 0 && (
              <Button act={() => session.blow()} fast className={css.tool} aria-label="Druckluft">
                <svg viewBox="0 0 64 64" aria-hidden><circle ref={ring} cx="32" cy="32" r="31" fill="none" stroke="#ffd23f" strokeWidth="2.4" pathLength={1} strokeDasharray="1" /></svg>
                <span>Luft</span>
                <Key>F</Key>
              </Button>
            )}
            {s.rope && (
              <Button act={() => session.climb()} fast className={cx(css.rope, !s.rope.ready && css.locked)}>
                <Key>R</Key>
                {s.rope.ready ? s.rope.label : <span>Greifhaken <small>{mg(s.rope.price)} mg</small></span>}
              </Button>
            )}
          </div>
          <Build session={session} s={s} />
        </>
      )}

      {!(s.done && s.summary) && <Hints s={s} />}
      {s.done && s.summary && !s.wiping && !s.open && !s.away && (
        <div className={css.card}>
          <div>
            <p className={css.big}>Blitzsauber</p>
            <p>{mg(s.earned)} mg in {Math.floor(s.seconds / 60)}:{String(s.seconds % 60).padStart(2, '0')} Minuten</p>
            <p>Der PC läuft weiter und füllt dein Staubglas: {mg(s.rate)} mg pro Minute, bei geschlossenem Spiel {mg(s.idle)}&nbsp;mg</p>
          </div>
          <div className={css.row}>
            <Button act={() => session.leave()} className={cx(css.btn, css.dark)}>Zur Werkstatt</Button>
            <Button act={() => session.closeSummary()} className={cx(css.btn, css.plain)}>Umsehen</Button>
          </div>
        </div>
      )}
      {s.open && <Shop session={session} s={s} />}
      {s.away && <Away {...s.away} who="der PC" act={() => session.closeAway()} />}
    </div>
  );
}
