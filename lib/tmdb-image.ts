// Client-sicher: enthält keinen API-Key. lib/tmdb.ts (API-Aufrufe) nur serverseitig importieren,
// sonst landet NEXT_PUBLIC_TMDB_API_KEY im Browser-Bundle.

// TMDB liefert jedes Bild in festen Breiten; kleine Thumbnails sollten nie w500/original laden.
export type TmdbImageSize = 'w92' | 'w185' | 'w300' | 'w342' | 'w500' | 'w780' | 'w1280' | 'original';

const TMDB_IMAGE_PREFIX = /^https:\/\/image\.tmdb\.org\/t\/p\/[^/]+\//;

export const isTmdbImage = (url: string | null | undefined): url is string =>
  !!url && TMDB_IMAGE_PREFIX.test(url);

export const getImageUrl = (path: string | null, size: TmdbImageSize = 'w500') => {
  if (!path) return '/file.svg';
  // Gespeicherte volle TMDB-URLs (cover_url, Hintergründe) auf die gewünschte Größe umschreiben.
  if (path.startsWith('http')) {
    return isTmdbImage(path) ? path.replace(TMDB_IMAGE_PREFIX, `https://image.tmdb.org/t/p/${size}/`) : path;
  }
  return `https://image.tmdb.org/t/p/${size}${path}`;
};
