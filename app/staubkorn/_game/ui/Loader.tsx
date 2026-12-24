'use client';

import dynamic from 'next/dynamic';
import { LoadingScreen } from './LoadingScreen';

/** Das Spiel (samt three.js) wird erst auf dieser Seite und nur im Browser geladen. */
const App = dynamic(() => import('./StaubkornApp'), {
  ssr: false,
  loading: () => (
    <div className="fixed inset-0 z-[500]">
      <LoadingScreen />
    </div>
  ),
});

export function StaubkornLoader() {
  return (
    <>
      <h1 className="sr-only">Staubkorn</h1>
      <App />
    </>
  );
}
