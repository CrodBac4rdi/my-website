'use client';

import Link from 'next/link';
import { WORKSHOP, type PerkId } from '../config/balance';
import type { Game, PerkOffer, ViewState } from '../game/game';
import { DOG_NAME, HELPERS } from '../robot/minis';
import css from './game.module.css';
import { Away, Button, cx, Key, mg } from './parts';
import { Pips } from './Shop';

const PERKS: Record<PerkId, { name: string; text: (level: number) => string }> = {
  yield: { name: 'Feiner Filter', text: () => `Jeder PC bringt ${Math.round(WORKSHOP.yield * 100)} % mehr` },
  pot: { name: 'Großer Tank', text: (l) => `Jeder PC beginnt mit Tankstufe ${l + 1}` },
  motor: { name: 'Starker Motor', text: (l) => `Jeder PC beginnt mit Saugkraft ${l + 1}` },
  night: { name: 'Dauerläufer', text: () => `Fertige PCs bringen ${Math.round(WORKSHOP.night * 100)} % mehr, auch bei geschlossenem Spiel` },
  crew: { name: 'Mitfahrer', text: (l) => `${HELPERS[l]?.name ?? 'Ein Helfer'} ist in jedem PC von Anfang an dabei` },
  nose: { name: 'Spürnase', text: () => `${DOG_NAME} kommt in jeden PC mit` },
};

function Perks({ game, v }: { game: Game; v: ViewState }) {
  const last = (o: PerkOffer) => Math.min(o.level, o.max - 1);
  return (
    <section className={css.panel} aria-label="Werkstatt ausbauen">
      <header>
        <h2 className={css.big}>Werkstatt</h2>
        <p>{mg(v.jar)} mg</p>
        <Button act={() => game.shop(false)} className={cx(css.btn, css.square)} aria-label="Werkstatt schließen">
          <svg width="16" height="16" viewBox="0 0 16 16" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden><path d="m3 3 10 10M13 3 3 13" /></svg>
        </Button>
      </header>
      <div className={css.scroll}>
        <p className={css.lead}>Fertige PCs füllen das Staubglas. Was du hier kaufst, gilt in jedem PC und bleibt.</p>
        <ul>
          {v.perks.map((o) => (
            <li key={o.id} className={css.ware}>
              <h3>
                {PERKS[o.id].name}
                <Pips level={o.level} max={o.max} />
              </h3>
              <p>{PERKS[o.id].text(last(o))}</p>
              {o.price === null ? (
                <span className={css.owned}>Voll ausgebaut</span>
              ) : (
                <Button act={() => game.buy(o.id)} disabled={!o.ok} className={cx(css.btn, o.ok && css.yellow)} aria-label={`${PERKS[o.id].name} für ${mg(o.price)} mg kaufen`}>
                  {mg(o.price)} mg
                </Button>
              )}
            </li>
          ))}
        </ul>
        <div className={css.stand}>
          <h3>Staubglas</h3>
          <dl>
            <dt>Zufluss</dt>
            <dd>{mg(v.rate)} mg pro Minute</dd>
            <dt>Bei geschlossenem Spiel</dt>
            <dd>{mg(v.idle)} mg pro Minute</dd>
          </dl>
        </div>
      </div>
    </section>
  );
}

const Arrow = ({ way }: { way: -1 | 1 }) => (
  <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d={way < 0 ? 'M12.5 4 6.5 10l6 6' : 'm7.5 4 6 6-6 6'} />
  </svg>
);

/** Oberfläche der Werkbank: welcher PC, wie weit, hinein */
export function Bench({ game, v }: { game: Game; v: ViewState }) {
  const pc = v.pcs[v.index], away = v.mode !== 'bench', offer = v.perks.some((p) => p.ok);
  // Ist dieser PC fertig, geht es beim nächsten staubigen weiter
  const next = pc?.done ? [...v.pcs.keys()].map((i) => (v.index + 1 + i) % v.pcs.length).find((i) => !v.pcs[i].done) : undefined;
  return (
    <div className={css.hud} data-away={away || undefined}>
      <div className={css.shade} />
      <div className={css.ground} />
      <div className={css.roof}>
        <Link href="/" className={cx(css.btn, css.square)} aria-label="Spiel verlassen, zurück zur Startseite">
          <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M11 3.5 5.5 9l5.5 5.5" />
          </svg>
        </Link>
        <p className={css.purse}>
          <span className={css.big}>{mg(v.jar)} mg</span>
          <small>{v.rate > 0 ? `im Staubglas, +${mg(v.rate)} pro Minute` : 'im Staubglas'}</small>
        </p>
        <Button act={() => game.shop(true)} className={cx(css.btn, offer && css.offer)} disabled={away}>
          <span className={css.keys}><Key>U</Key></span>
          Werkstatt
        </Button>
      </div>
      {pc && (
        <div className={css.pick}>
          <div className={css.what}>
            <p className={cx(css.big, css.name)}>{pc.name}</p>
            <p className={css.state}>
              {pc.done ? `Blitzsauber, bringt ${mg(pc.rate)} mg pro Minute` : !pc.started ? pc.hint : pc.clean > 0 ? `${Math.round(pc.clean * 100)} % sauber` : 'Angefangen'}
            </p>
            {pc.started && !pc.done && pc.clean > 0 && <progress value={pc.clean} max={1} aria-label={`${pc.name}: Fortschritt`} />}
          </div>
          <div className={css.go}>
            <Button act={() => game.select(v.index - 1)} disabled={away || v.index === 0} className={cx(css.btn, css.square)} aria-label="Vorheriger PC"><Arrow way={-1} /></Button>
            <Button act={() => (next === undefined ? void game.enter() : game.select(next))} disabled={away} className={cx(css.btn, css.yellow)}>
              {next !== undefined ? 'Zum nächsten PC' : pc.done ? 'Reinschauen' : pc.started ? 'Weiterputzen' : 'Losputzen'}
            </Button>
            <Button act={() => game.select(v.index + 1)} disabled={away || v.index === v.pcs.length - 1} className={cx(css.btn, css.square)} aria-label="Nächster PC"><Arrow way={1} /></Button>
            {next !== undefined && <Button act={() => void game.enter()} disabled={away} className={cx(css.btn, css.again)}>Reinschauen</Button>}
          </div>
          {(next === undefined || !v.touch) && <p className={css.tip}>{v.touch ? 'Wischen dreht den PC' : 'Ziehen dreht den PC, A und D wechseln, Enter fährt hinein'}</p>}
        </div>
      )}
      {v.open && <Perks game={game} v={v} />}
      {v.away && <Away {...v.away} who="deine Werkstatt" act={() => game.closeAway()} />}
    </div>
  );
}
