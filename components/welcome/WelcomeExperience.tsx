'use client';

import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useEffect, useState, useSyncExternalStore } from 'react';

// three.js + R3F nur hier und erst im Browser laden: keine Kosten für alle anderen Seiten.
const CastleScene = dynamic(() => import('./CastleScene'), { ssr: false });

function subscribeMotion(cb: () => void) {
  const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
  mq.addEventListener('change', cb);
  return () => mq.removeEventListener('change', cb);
}
const getReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function detectQuality(): 'high' | 'low' {
  const coarse = window.matchMedia('(pointer: coarse)').matches;
  const cores = navigator.hardwareConcurrency ?? 4;
  return coarse || cores <= 4 || window.innerWidth < 768 ? 'low' : 'high';
}

export default function WelcomeExperience({ href = '/' }: { href?: string }) {
  const router = useRouter();
  const reducedMotion = useSyncExternalStore(subscribeMotion, getReducedMotion, () => false);
  const quality = useSyncExternalStore(() => () => {}, detectQuality, () => 'low' as const);
  const coarse = useSyncExternalStore(() => () => {}, () => window.matchMedia('(pointer: coarse)').matches, () => false);
  const [sceneReady, setSceneReady] = useState(false);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    router.prefetch(href);
  }, [router, href]);

  const enter = () => {
    if (leaving) return;
    setLeaving(true);
    window.setTimeout(() => router.push(href), reducedMotion ? 0 : 450);
  };

  return (
    <div
      className={`fixed inset-0 z-[500] overflow-hidden bg-[#06070d] text-[#f3ede1] transition-opacity duration-500 ${leaving ? 'opacity-0' : 'opacity-100'}`}
    >
      {/* Tinten-Grund bis die Szene steht; danach blendet sie weich ein */}
      <div
        aria-hidden
        className={`absolute inset-0 transition-opacity duration-1000 ${sceneReady ? 'opacity-100' : 'opacity-0'}`}
      >
        <CastleScene drift={!reducedMotion} quality={quality} onReady={() => setSceneReady(true)} />
      </div>

      {/* Lesbarkeit der Oberfläche über der Szene */}
      <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-64 bg-gradient-to-t from-[#06070d]/90 to-transparent" />

      <header className="absolute left-0 top-0 p-6 md:p-10">
        <p className="font-display text-[26px] leading-none">HORIZON</p>
        <p lang="ja" className="mt-1.5 text-sm text-[#b9b4c4]">
          ホライズン
        </p>
      </header>

      <main className="absolute inset-x-0 bottom-0 flex flex-col items-center gap-5 px-6 pb-12 text-center md:pb-16">
        <h1 className="sr-only">Willkommen bei HORIZON</h1>
        <p className="text-sm text-[#b9b4c4]">
          {coarse ? 'Wische, um dich umzusehen.' : 'Bewege die Maus, um dich umzusehen.'}
        </p>
        <button
          type="button"
          onClick={enter}
          autoFocus
          className="obi rounded-full px-10 py-4 font-display text-xl transition-transform hover:scale-[1.03] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#f3ede1]"
        >
          Eintreten
        </button>
      </main>
    </div>
  );
}
