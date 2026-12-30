import type { Metadata } from 'next';
import { StaubkornLoader } from './Loader';
import { Rahmen } from './Rahmen';

export { viewport } from './Rahmen';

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

export default function StaubkornPage() {
  return <Rahmen title={title}><StaubkornLoader /></Rahmen>;
}
