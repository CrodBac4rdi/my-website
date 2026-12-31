import type { Metadata } from 'next';

/** So sieht ein geteilter Link aus. Auf Englisch, weil die meisten, die ihn sehen, kein Deutsch können. Das Bild liegt als opengraph-image neben jeder Seite */
export const vorschau = (title: string, url: string): Pick<Metadata, 'openGraph' | 'twitter'> => {
  const description = 'You are a vacuum robot the size of a fingernail. Clean filthy PCs and fight the dust bunnies living inside. Free, right in your browser.';
  return {
    openGraph: { type: 'website', siteName: 'Staubkorn', locale: 'en_US', alternateLocale: 'de_DE', url, title, description },
    twitter: { card: 'summary_large_image', title, description },
  };
};
