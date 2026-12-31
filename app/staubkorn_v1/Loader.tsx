'use client';

import dynamic from 'next/dynamic';
import { useState } from 'react';
import { melde, zaehle } from '../staubkorn/anschluss';
import { konto } from '../staubkorn/konto';
import { Laden } from '../staubkorn/Laden';
import './spiel/staubkorn.css';

/** Das Spiel (samt three.js) wird erst auf dieser Seite und nur im Browser geladen. */
const Spiel = dynamic(() => import('./spiel/staubkorn.js'), { ssr: false, loading: Laden });

export function StaubkornLoader() {
  const [account] = useState(konto);
  return <Spiel account={account} count={zaehle} feedback={melde} />;
}
