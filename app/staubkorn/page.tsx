import type { Metadata, Viewport } from 'next';
import { StaubkornLoader } from './_game/ui/Loader';

const title = 'Staubkorn';
const description = 'Ein Reinigungsroboter, kaum größer als ein Fingernagel, saugt verstaubte PCs wieder sauber.';

// Das Spiel tritt als eigene Seite auf und erbt deshalb Name und Vorschaubild der Website nicht
export const metadata: Metadata = {
  title: { absolute: title },
  description,
  applicationName: title,
  keywords: null,
  alternates: { canonical: '/staubkorn' },
  openGraph: { type: 'website', siteName: title, locale: 'de_DE', url: '/staubkorn', title, description },
  twitter: { card: 'summary', title, description },
  // „Zum Home-Bildschirm“ legt das Spiel ab, im Vollbild. Das Manifest der Website würde deren Startseite öffnen.
  manifest: null,
  appleWebApp: { capable: true, title, statusBarStyle: 'black-translucent' },
  // Noch in Arbeit: erst nach der letzten Etappe in die Suche
  robots: { index: false, follow: true },
};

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

export default function StaubkornPage() {
  return (
    <>
      <style>{STANDALONE}</style>
      <h1 style={HIDDEN}>{title}</h1>
      <StaubkornLoader />
    </>
  );
}
