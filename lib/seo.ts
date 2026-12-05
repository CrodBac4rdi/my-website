import type { Metadata } from 'next';

// imaginaryops.com leitet per 307 auf www weiter → Canonical/OG/Sitemap zeigen direkt auf www.
export const SITE_URL = 'https://www.imaginaryops.com';
export const SITE_NAME = 'HORIZON';
export const DEFAULT_TITLE = 'HORIZON — Anime Tracker';
export const SITE_DESCRIPTION =
  'HORIZON ist dein Anime-Tracker: entdecke Serien & Filme, führe deine Watchlist mit Status und Rating, erstelle Listen und teile Reviews mit der Community.';

// app/opengraph-image.tsx greift nur, solange eine Seite openGraph erbt → hier explizit als Default.
const DEFAULT_OG_IMAGE = { url: '/opengraph-image', width: 1200, height: 630, alt: DEFAULT_TITLE };

type PageMetadataInput = {
  /** Ohne title gilt der Default-Titel aus dem Root-Layout (Startseite). */
  title?: string;
  description?: string;
  /** Pfad relativ zu SITE_URL, z.B. '/faq'. */
  path: string;
  noindex?: boolean;
  images?: string[];
};

/**
 * Pro-Seite-Metadaten inkl. Canonical und Open Graph.
 * Next merged Metadata nur flach: Ohne eigenes `alternates`/`openGraph` erbt jede
 * Unterseite die Werte des Root-Layouts (Canonical = Startseite, og:title der Startseite).
 */
export function pageMetadata({
  title,
  description = SITE_DESCRIPTION,
  path,
  noindex = false,
  images,
}: PageMetadataInput): Metadata {
  const socialTitle = title ? `${title} · ${SITE_NAME}` : DEFAULT_TITLE;
  const ogImages = images ?? [DEFAULT_OG_IMAGE];
  return {
    ...(title ? { title } : {}),
    description,
    alternates: { canonical: path },
    openGraph: {
      type: 'website',
      siteName: SITE_NAME,
      locale: 'de_DE',
      url: path,
      title: socialTitle,
      description,
      images: ogImages,
    },
    twitter: {
      card: 'summary_large_image',
      title: socialTitle,
      description,
      images: ogImages,
    },
    ...(noindex ? { robots: { index: false, follow: true } } : {}),
  };
}
