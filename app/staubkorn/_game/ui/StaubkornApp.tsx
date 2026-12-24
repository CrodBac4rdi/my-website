'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Game } from '../game/game';
import { Hud } from './Hud';
import { LoadingScreen } from './LoadingScreen';

// Mauszeiger als Zielring: zeichnet das Betriebssystem, also ohne Verzögerung
const ring = (c: string, w: number) => `<circle cx='16' cy='16' r='9' fill='none' stroke='${c}' stroke-width='${w}'/><circle cx='16' cy='16' r='1.6' fill='${c}'/>`;
const CURSOR = `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='32' height='32'>${ring('#10111d', 4)}${ring('#f3ede1', 2)}</svg>`)}") 16 16, crosshair`;

type Trouble = 'start' | 'lost';

export default function StaubkornApp() {
  const host = useRef<HTMLDivElement>(null);
  const [round, setRound] = useState(0);
  const [game, setGame] = useState<Game | null>(null);
  const [trouble, setTrouble] = useState<Trouble | null>(null);

  // Die Seite dahinter darf nicht mitscrollen
  useEffect(() => {
    const s = document.documentElement.style, keep = s.overflow;
    s.overflow = 'hidden';
    return () => {
      s.overflow = keep;
    };
  }, []);

  useEffect(() => {
    const canvas = document.createElement('canvas');
    canvas.className = 'block h-full w-full touch-none';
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

  const restart = () => {
    setTrouble(null);
    setGame(null);
    setRound((r) => r + 1);
  };

  return createPortal(
    <div className="fixed inset-0 z-[500] touch-none overflow-hidden overscroll-none bg-[#07080a] font-sans">
      <div ref={host} className="absolute inset-0" />
      {trouble ? (
        <div className="absolute inset-0 grid place-items-center bg-[#07080a] p-6 text-[#f3ede1]" role="alert">
          <div className="max-w-md text-center">
            <p className="font-display text-2xl">{trouble === 'lost' ? 'Das Bild ist weg' : 'Das Spiel startet hier nicht'}</p>
            <p className="mt-3 text-[#cfc9d6]">
              {trouble === 'lost'
                ? 'Der Browser hat dem Spiel die Grafik entzogen, meist weil der Speicher knapp war.'
                : 'Staubkorn braucht WebGL 2. Aktualisiere den Browser oder schalte die Hardwarebeschleunigung ein.'}
            </p>
            <button type="button" onClick={restart} className="mt-6 h-11 rounded-full bg-[#ffd23f] px-5 font-bold text-[#10111d]">
              Neu starten
            </button>
          </div>
        </div>
      ) : game ? (
        <Hud game={game} onRestart={restart} />
      ) : (
        <LoadingScreen />
      )}
    </div>,
    document.body,
  );
}
