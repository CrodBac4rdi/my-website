'use client';

import { useState } from 'react';
import { BALANCE, UPGRADES, type UpgradeId } from '../config/balance';
import type { Session } from '../game/session';
import type { HudState } from '../game/hud';
import { DOG_NAME, HELPERS } from '../robot/minis';
import css from './game.module.css';
import { Button, cx, Key, mg, num } from './parts';

export const NAMES: Record<UpgradeId, string> = {
  suction: 'Saugkraft', tank: 'Tank', speed: 'Antrieb', air: 'Druckluft', hook: 'Greifhaken', helper: 'Helfer', dog: `Suchhund ${DOG_NAME}`,
};

/** Was die nächste Stufe bringt; auf der letzten Stufe, was man hat */
function effect(id: UpgradeId, n: number, hook: string): string {
  const U = UPGRADES, last = n >= U[id].price.length;
  const step = (a: number, b: number | undefined, unit: string) => (last || b === undefined ? `${num(a)} ${unit}` : `${num(a)} auf ${num(b)} ${unit}`);
  switch (id) {
    case 'suction':
      return `Düse ${step(U.suction.radius[n] * 20, U.suction.radius[n + 1] * 20, 'mm')}${last ? '' : `, zieht ${Math.round((U.suction.power[n + 1] / U.suction.power[n] - 1) * 100)} % stärker`}`;
    case 'tank':
      return `Fasst ${step(U.tank.capacity[n], U.tank.capacity[n + 1], 'mg')}`;
    case 'speed':
      return `Fährt ${step(BALANCE.robot.speed * U.speed.factor[n], BALANCE.robot.speed * U.speed.factor[n + 1], 'cm pro Sekunde')}`;
    case 'air':
      return n === 0 ? 'Fegt Staub weg und putzt, wo die Düse nicht hinkommt' : `Reicht ${step(U.air.reach[n] * 10, U.air.reach[n + 1] * 10, 'mm')}${last ? '' : `, lädt in ${num(U.air.cooldown[n + 1])} s`}`;
    case 'hook':
      return hook;
    case 'helper':
      return last ? `${HELPERS.map((h) => h.name).join(', ')} saugen mit` : `${HELPERS[n].name} saugt von allein mit`;
    case 'dog':
      return 'Wittert verlorene Teile unter dem Staub';
  }
}

export function Pips({ level, max }: { level: number; max: number }) {
  return (
    <span className={css.pips} role="img" aria-label={`Stufe ${level} von ${max}`}>
      {Array.from({ length: max }, (_, i) => <i key={i} data-on={i < level || undefined} />)}
    </span>
  );
}

export function Shop({ session, s }: { session: Session; s: HudState }) {
  const [sure, setSure] = useState(false);
  return (
    <section className={css.panel} aria-label="Ausbau">
      <header>
        <h2 className={css.big}>{s.done ? session.content.name : 'Ausbau'}</h2>
        {!s.done && <p>{mg(s.bank)} mg</p>}
        <Button act={() => session.shop(false)} className={cx(css.btn, css.square)} aria-label="Ausbau schließen">
          <svg width="16" height="16" viewBox="0 0 16 16" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden><path d="m3 3 10 10M13 3 3 13" /></svg>
        </Button>
      </header>
      <div className={css.scroll}>
        {!s.done && <ul>
          {s.shop.map((o) => (
            <li key={o.id} className={css.ware}>
              <h3>
                {NAMES[o.id]}
                <Pips level={o.level} max={o.max} />
              </h3>
              <p>{effect(o.id, o.level, session.play.content.words.hook)}</p>
              {o.price === null ? (
                <span className={css.owned}>Voll ausgebaut</span>
              ) : (
                <Button act={() => session.buy(o.id)} disabled={!o.ok} className={cx(css.btn, o.ok && css.yellow)} aria-label={`${NAMES[o.id]} für ${mg(o.price)} mg kaufen`}>
                  {mg(o.price)} mg
                </Button>
              )}
            </li>
          ))}
        </ul>}
        <div className={css.stand}>
          <h3>Dieser PC</h3>
          <dl>
            {s.zones.map((z) => (
              <div key={z.id} style={{ display: 'contents' }}>
                <dt>{z.name}</dt>
                <dd>{z.done ? 'sauber' : `${Math.floor(z.clean * 100)} %`}</dd>
              </div>
            ))}
            <dt>Laufende Teile</dt>
            <dd>{s.parts[0]} von {s.parts[1]}</dd>
            <dt>Fundstücke</dt>
            <dd>{s.finds[0]} von {s.finds[1]}</dd>
            <dt>{s.done ? 'Füllt das Staubglas mit' : 'Von allein kommen'}</dt>
            <dd>{mg(s.rate)} mg pro Minute</dd>
            <dt>Bei geschlossenem Spiel</dt>
            <dd>{mg(s.idle)} mg pro Minute</dd>
          </dl>
          <div className={css.row}>
            {s.done && <Button act={() => session.renew(false)}>Neu verstauben</Button>}
            {sure ? (
              <>
                <Button act={() => session.renew(true)} className={cx(css.btn, css.yellow)}>Wirklich alles löschen</Button>
                <Button act={() => setSure(false)}>Behalten</Button>
              </>
            ) : (
              <Button act={() => setSure(true)}>Von vorn anfangen</Button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

/** Der schnelle Weg: die Empfehlung direkt kaufen, sonst das Menü öffnen */
export function Build({ session, s }: { session: Session; s: HudState }) {
  const o = s.offer;
  if (s.done)
    return (
      <div className={css.build} data-solid>
        <Button act={() => session.leave()} className={cx(css.btn, css.yellow)}>Zur Werkstatt</Button>
        <Button act={() => session.shop(true)} fast>
          <Key>U</Key>
          Dieser PC
        </Button>
      </div>
    );
  return (
    <div className={css.build} data-solid>
      {o && (
        <Button act={() => session.buy(o.id)} className={cx(css.btn, css.yellow, css.quick)}>
          <Key>B</Key>
          {NAMES[o.id]}
          <small>{mg(o.price ?? 0)} mg</small>
        </Button>
      )}
      <Button act={() => session.shop(true)} fast>
        <Key>U</Key>
        Ausbau
      </Button>
    </div>
  );
}
