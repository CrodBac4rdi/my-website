import type { Viewport } from 'next';
import { pageMetadata } from '@/lib/seo';
import { StaubkornLoader } from './_game/ui/Loader';

export const metadata = pageMetadata({
  title: 'Staubkorn',
  description: 'Ein Reinigungsroboter, kaum größer als ein Fingernagel, saugt verstaubte PCs wieder sauber.',
  path: '/staubkorn',
  // Noch in Arbeit: erst nach der letzten Etappe in die Suche
  noindex: true,
});

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
  themeColor: '#07080a',
};

export default function StaubkornPage() {
  return <StaubkornLoader />;
}
