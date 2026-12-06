'use client';

import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from 'react';
import { WELCOME_COOKIE, WELCOME_ENTER_PATH } from './welcomeCookie';

// three.js + R3F nur hier und erst im Browser laden: keine Kosten für alle anderen Seiten.
const CastleScene = dynamic(() => import('./CastleScene'), { ssr: false });

function subscribeMotion(cb: () => void) {
  const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
  mq.addEventListener('change', cb);
  return () => mq.removeEventListener('change', cb);
}
const getReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const noSubscribe = () => () => {};

function detectQuality(): 'high' | 'low' {
  const coarse = window.matchMedia('(pointer: coarse)').matches;
  const cores = navigator.hardwareConcurrency ?? 4;
  return coarse || cores <= 4 || window.innerWidth < 768 ? 'low' : 'high';
}

function rememberWelcome() {
  document.cookie = `${WELCOME_COOKIE}=1; Max-Age=31536000; Path=/; SameSite=Lax`;
}
const hasWelcomeCookie = () => document.cookie.split('; ').some((c) => c.startsWith(`${WELCOME_COOKIE}=`));

/**
 * mode="overlay": liegt beim ersten Besuch über der Startseite; „Eintreten“ merkt sich den
 *   Besuch (Cookie) und blendet das Overlay aus.
 * mode="page": eigenständige Route /welcome („Intro erneut ansehen“), führt danach zur Startseite.
 */
export default function WelcomeExperience({ mode = 'page' }: { mode?: 'overlay' | 'page' }) {
  const router = useRouter();
  const rootRef = useRef<HTMLDivElement>(null);
  const enterRef = useRef<HTMLAnchorElement>(null);
  const reducedMotion = useSyncExternalStore(subscribeMotion, getReducedMotion, () => false);
  const quality = useSyncExternalStore(noSubscribe, detectQuality, () => 'low' as const);
  const coarse = useSyncExternalStore(noSubscribe, () => window.matchMedia('(pointer: coarse)').matches, () => false);
  const [sceneWanted, setSceneWanted] = useState(false);
  const [sceneReady, setSceneReady] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [gone, setGone] = useState(false);
  // Der Router-Cache kann beim Zurück-Navigieren die alte Server-Antwort (mit Overlay)
  // wiederherstellen → im Browser zusätzlich das Cookie prüfen. Während des Ausblendens
  // ist das Cookie schon gesetzt, das Overlay bleibt dann bis zum Ende der Animation.
  const welcomedBefore = useSyncExternalStore(noSubscribe, hasWelcomeCookie, () => false);
  const hidden = gone || (mode === 'overlay' && welcomedBefore && !leaving);

  const enter = () => {
    if (leaving) return;
    rememberWelcome();
    setLeaving(true);
    window.setTimeout(
      () => (mode === 'overlay' ? setGone(true) : router.push('/')),
      reducedMotion ? 0 : 450,
    );
  };

  // Overlay: Seite darunter sperren (Tastatur, Screenreader, Scrollen), solange es offen ist
  useEffect(() => {
    if (mode !== 'overlay' || hidden) return;
    const root = rootRef.current;
    const blocked = [
      ...document.querySelectorAll<HTMLElement>('header.sticky, body footer'),
      ...Array.from(root?.parentElement?.children ?? []).filter((el): el is HTMLElement => el !== root),
    ];
    blocked.forEach((el) => el.setAttribute('inert', ''));
    const html = document.documentElement;
    const overflow = html.style.overflow;
    html.style.overflow = 'hidden';
    return () => {
      blocked.forEach((el) => el.removeAttribute('inert'));
      html.style.overflow = overflow;
    };
  }, [mode, hidden]);

  useEffect(() => {
    if (mode === 'page') router.prefetch('/');
  }, [mode, router]);

  // three.js (~250 KB gzip) erst anfordern, wenn der Browser nach der Hydration Luft hat:
  // „Eintreten“ ist sofort bedienbar, die Startseite darunter hydriert ungestört.
  // Mit „Datensparen“ bleibt es beim ruhigen Tinten-Grund.
  useEffect(() => {
    if (hidden) return;
    const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
    if (saveData) return;
    const want = () => setSceneWanted(true);
    // Safari kennt requestIdleCallback nicht
    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(want, { timeout: 1500 });
      return () => window.cancelIdleCallback(id);
    }
    const t = setTimeout(want, 300);
    return () => clearTimeout(t);
  }, [hidden]);

  // autoFocus greift bei serverseitig gerenderten Elementen nicht → einmal aktiv fokussieren
  useEffect(() => {
    enterRef.current?.focus({ preventScroll: true });
  }, []);

  // Escape führt hinein, egal wo der Fokus gerade liegt
  const onEscape = useEffectEvent(() => enter());
  useEffect(() => {
    if (hidden) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onEscape();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [hidden]);

  if (hidden) return null;

  return (
    <div
      ref={rootRef}
      data-welcome=""
      role="dialog"
      aria-modal="true"
      aria-labelledby="welcome-title"
      className={`fixed inset-0 z-[500] touch-none overflow-hidden bg-[#06070d] text-[#f3ede1] transition-opacity duration-500 ${leaving ? 'opacity-0' : 'opacity-100'}`}
    >
      {/* Kopf-/Fußzeile der Seite liegen sonst über dem Overlay (eigener Stacking-Context von <main>).
          Greift schon vor der Hydration; :has() bindet die Regel an das Overlay in <main>, damit eine
          versteckte Streaming-Kopie (React-Container „S:0“) sie nicht weiter auslöst. */}
      <style>{`body:has(> main [data-welcome]) :is(header.sticky, footer) { visibility: hidden !important; }`}</style>

      {/* Tinten-Grund bis die Szene steht; danach blendet sie weich ein */}
      <div
        aria-hidden
        className={`absolute inset-0 transition-opacity duration-1000 ${sceneReady ? 'opacity-100' : 'opacity-0'}`}
      >
        {sceneWanted && (
          <CastleScene drift={!reducedMotion && !leaving} quality={quality} onReady={() => setSceneReady(true)} />
        )}
      </div>

      <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-64 bg-gradient-to-t from-[#06070d]/90 to-transparent" />

      <div className="absolute left-0 top-0 p-6 md:p-10">
        <p className="font-display text-[26px] leading-none">HORIZON</p>
        <p lang="ja" className="mt-1.5 text-sm text-[#b9b4c4]">
          ホライズン
        </p>
      </div>

      <div className="absolute inset-x-0 bottom-0 flex flex-col items-center gap-5 px-6 pb-12 text-center md:pb-16">
        <h1 id="welcome-title" className="sr-only">
          Willkommen bei HORIZON
        </h1>
        <p className="text-sm text-[#b9b4c4]">
          {coarse ? 'Wische, um dich umzusehen.' : 'Bewege die Maus, um dich umzusehen.'}
        </p>
        {/* Echter Link: funktioniert auch ohne JavaScript (Route setzt Cookie + leitet weiter) */}
        <a
          ref={enterRef}
          href={WELCOME_ENTER_PATH}
          onClick={(e) => {
            e.preventDefault();
            enter();
          }}
          className="obi rounded-full px-10 py-4 font-display text-xl transition-transform hover:scale-[1.03] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#f3ede1]"
        >
          Eintreten
        </a>
      </div>
    </div>
  );
}
