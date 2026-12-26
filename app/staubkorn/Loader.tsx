'use client';

import dynamic from 'next/dynamic';
import './spiel/staubkorn.css';

/** Steht da, bis das Paket des Spiels geladen ist. Erst dann ist klar, in welcher Sprache es weitergeht: Der Name passt in jeder */
const Loading = () => (
  <p role="status" style={{ position: 'fixed', inset: 0, display: 'grid', placeItems: 'center', background: '#07080a', color: '#f3ede1', fontFamily: 'var(--font-dela), sans-serif', fontSize: 24 }}>
    Staubkorn …
  </p>
);

/** Das Spiel (samt three.js) wird erst auf dieser Seite und nur im Browser geladen. */
export const StaubkornLoader = dynamic(() => import('./spiel/staubkorn.js'), { ssr: false, loading: Loading });
