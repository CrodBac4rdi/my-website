import type { Metadata } from 'next';
import { Rahmen } from '../staubkorn/Rahmen';
import { vorschau } from '../staubkorn/vorschau';
import { StaubkornLoader } from './Loader';

export { viewport } from '../staubkorn/Rahmen';

const title = 'Staubkorn v1';

// Spielwiese: eine andere Fassung des Spiels mit demselben Konto und demselben Spielstand wie /staubkorn
export const metadata: Metadata = {
  title: { absolute: title },
  description: 'Versuchsfassung von Staubkorn',
  applicationName: title,
  keywords: null,
  alternates: { canonical: '/staubkorn_v1' },
  ...vorschau('Staubkorn v1: tiny vacuum, filthy PCs', '/staubkorn_v1'),
  manifest: null,
  appleWebApp: { capable: true, title, statusBarStyle: 'black-translucent' },
  robots: { index: false, follow: false },
};

export default function StaubkornV1Page() {
  return <Rahmen title={title}><StaubkornLoader /></Rahmen>;
}
