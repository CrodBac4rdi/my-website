'use client';

import dynamic from 'next/dynamic';
import css from './game.module.css';
import { LoadingScreen } from './LoadingScreen';

/** Das Spiel (samt three.js) wird erst auf dieser Seite und nur im Browser geladen. */
const App = dynamic(() => import('./StaubkornApp'), {
  ssr: false,
  loading: () => (
    <div className={css.app}>
      <LoadingScreen />
    </div>
  ),
});

export function StaubkornLoader() {
  return <App />;
}
