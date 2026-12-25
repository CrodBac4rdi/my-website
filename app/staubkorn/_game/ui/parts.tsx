import type { ButtonHTMLAttributes, ReactNode } from 'react';
import css from './game.module.css';

export const mg = (v: number) => new Intl.NumberFormat('de-DE').format(Math.round(v));
export const num = (v: number, digits = 1) => new Intl.NumberFormat('de-DE', { maximumFractionDigits: digits }).format(v);
export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

export function Key({ children }: { children: ReactNode }) {
  return <kbd className={css.key}>{children}</kbd>;
}

type ButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onClick'> & {
  act: () => void;
  /** Sofort beim Aufsetzen: iOS meldet keinen Klick, solange der andere Daumen fährt */
  fast?: boolean;
};

export function Button({ act, fast, className = css.btn, ...rest }: ButtonProps) {
  return (
    <button
      type="button"
      className={className}
      onPointerDown={fast ? (e) => {
        e.preventDefault();
        act();
      } : undefined}
      onClick={(e) => {
        if (fast && e.detail > 0) return;
        act();
        // Nach einem Mausklick soll die Leertaste wieder saugen, nicht den Knopf drücken
        if (e.detail > 0) e.currentTarget.blur();
      }}
      {...rest}
    />
  );
}

const span = (s: number) => {
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  return [h && `${h}\u00a0Std.`, m && `${m}\u00a0Min.`].filter(Boolean).join(' ');
};

/** Willkommen zurück: Was in der Zwischenzeit hereinkam */
export function Away({ gain, seconds, who, act }: { gain: number; seconds: number; who: string; act: () => void }) {
  return (
    <div className={css.dialog} role="dialog" aria-label="Willkommen zurück">
      <div>
        <p className={css.big}>+{mg(gain)} mg</p>
        <p>{`So viel hat ${who} in ${span(seconds)} erwirtschaftet, während du weg warst.`}</p>
        <Button act={act} className={cx(css.btn, css.yellow)} autoFocus>Weiter</Button>
      </div>
    </div>
  );
}
