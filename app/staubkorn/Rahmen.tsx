import type { Viewport } from 'next';
import type { ReactNode } from 'react';

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
  themeColor: '#07080a',
};

/**
 * Kopf, Fuß und Hinweise der Website stecken im gemeinsamen Layout. Hier bleiben sie von der ersten
 * Sekunde an weg, und nichts kann scrollen. Beim Verlassen verschwindet das Element samt Wirkung.
 */
const STANDALONE = `
html { overflow: hidden; overscroll-behavior: none; background: #07080a; }
body { min-height: 0; background: none; }
body > main { position: static; padding: 0; }
body > :not(main, nextjs-portal) { display: none !important; }
`;

/** Nur für Vorleseprogramme */
const HIDDEN = { position: 'absolute', width: 1, height: 1, overflow: 'hidden', clipPath: 'inset(50%)', whiteSpace: 'nowrap' } as const;

/** Seite nur für das Spiel: ohne Kopf und Fuß der Website */
export function Rahmen({ title, children }: { title: string; children: ReactNode }) {
  return (
    <>
      <style>{STANDALONE}</style>
      <h1 style={HIDDEN}>{title}</h1>
      {children}
    </>
  );
}
