'use client';

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Game } from '../game/game';
import { Bench } from './Bench';
import { Cloud } from './Cloud';
import css from './game.module.css';
import { Hud } from './Hud';
import { LoadingScreen } from './LoadingScreen';
import { Meter } from './Overlay';

// Mauszeiger als Zielring: zeichnet das Betriebssystem, also ohne Verzögerung
const ring = (c: string, w: number) => `<circle cx='16' cy='16' r='9' fill='none' stroke='${c}' stroke-width='${w}'/><circle cx='16' cy='16' r='1.6' fill='${c}'/>`;
const CURSOR = `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='32' height='32'>${ring('#10111d', 4)}${ring('#f3ede1', 2)}</svg>`)}") 16 16, crosshair`;

type Trouble = 'start' | 'lost';

/** Werkbank oder PC, dazwischen die Staubwolke */
function Screens({ game, onBroken }: { game: Game; onBroken: () => void }) {
  const v = useSyncExternalStore(game.view.subscribe, game.view.get, game.view.get), { session } = game;
  useEffect(() => {
    if (v.broken) onBroken();
  }, [v.broken, onBroken]);
  return (
    <>
      {v.mode === 'case' && session ? <Hud key={v.round} session={session} /> : v.mode !== 'out' && <Bench game={game} v={v} />}
      {v.cloud && <Cloud c={v.cloud} />}
      {/[?&]fps\b/.test(window.location.search) && <Meter game={game} />}
    </>
  );
}

export default function StaubkornApp() {
  const host = useRef<HTMLDivElement>(null);
  const [round, setRound] = useState(0);
  const [game, setGame] = useState<Game | null>(null);
  const [trouble, setTrouble] = useState<Trouble | null>(null);

  useEffect(() => {
    const canvas = document.createElement('canvas');
    canvas.className = css.canvas;
    canvas.style.cursor = CURSOR;
    canvas.setAttribute('aria-label', 'Spielfeld');
    host.current?.append(canvas);
    let g: Game | null = null, left = false;
    const fail = (e: unknown) => {
      console.error(e);
      if (!left) setTrouble('start');
    };
    const lost = (e: Event) => {
      e.preventDefault();
      setTrouble('lost');
    };
    canvas.addEventListener('webglcontextlost', lost);
    // Erst den Ladebildschirm malen lassen, der Aufbau blockiert kurz
    let id = requestAnimationFrame(() => {
      id = requestAnimationFrame(() => {
        try {
          g = new Game(canvas);
          // Zugriff für Prüfskripte: ?debug (läuft normal) oder ?test (Bilder auf Zuruf)
          if (/[?&](debug|test)\b/.test(window.location.search)) (window as unknown as { __staubkorn?: Game }).__staubkorn = g;
          const ready = g;
          ready.start().then(() => !left && setGame(ready), fail);
        } catch (e) {
          fail(e);
        }
      });
    });
    return () => {
      left = true;
      cancelAnimationFrame(id);
      canvas.removeEventListener('webglcontextlost', lost);
      g?.dispose();
      canvas.remove();
    };
  }, [round]);

  const broken = useCallback(() => setTrouble('start'), []);
  const restart = () => {
    setTrouble(null);
    setGame(null);
    setRound((r) => r + 1);
  };

  return (
    <div className={css.app}>
      <div ref={host} className={css.fill} />
      {trouble ? (
        <div className={css.screen} role="alert">
          <div>
            <p className={css.big}>{trouble === 'lost' ? 'Das Bild ist weg' : 'Das Spiel startet hier nicht'}</p>
            <p>
              {trouble === 'lost'
                ? 'Der Browser hat dem Spiel die Grafik entzogen, meist weil der Speicher knapp war. Dein Spielstand ist sicher.'
                : 'Staubkorn braucht WebGL 2. Aktualisiere den Browser oder schalte die Hardwarebeschleunigung ein.'}
            </p>
            <button type="button" onClick={restart} className={`${css.btn} ${css.yellow}`}>
              Neu starten
            </button>
          </div>
        </div>
      ) : game ? (
        <Screens game={game} onBroken={broken} />
      ) : (
        <LoadingScreen />
      )}
    </div>
  );
}
