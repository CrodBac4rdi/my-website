const TMDB_API_KEY = process.env.TMDB_API_KEY || process.env.NEXT_PUBLIC_TMDB_API_KEY;
const BASE_URL = 'https://api.themoviedb.org/3';

// Constants for strict Anime filtering
const ANIMATION_GENRE = '16';
const ORIGINAL_LANGUAGE = 'ja';

async function fetchTMDB(endpoint: string, params: Record<string, string> = {}) {
  // IMPORTANT: This now runs ONLY on the server.
  if (!TMDB_API_KEY) {
    console.error("TMDB_API_KEY is missing in environment variables");
    return null;
  }

  const queryParams = new URLSearchParams({
    api_key: TMDB_API_KEY,
    language: 'de-DE',
    ...params,
  });

  try {
    const res = await fetch(`${BASE_URL}${endpoint}?${queryParams.toString()}`, {
      next: { revalidate: 3600 } 
    });
    if (!res.ok) throw new Error(`TMDB API Error: ${res.status}`);
    const data = await res.json();

    // Fallback logic for missing descriptions
    if (endpoint.includes('/') && !data.results && data.id) {
       if (!data.overview) {
         const engRes = await fetch(`${BASE_URL}${endpoint}?api_key=${TMDB_API_KEY}&language=en-US`);
         const engData = await engRes.json();
         data.overview = engData.overview;
       }
    }

    return data;
  } catch (error) {
    console.error(`TMDB Fetch Error (${endpoint}):`, error);
    return null;
  }
}

export async function getTrendingAnime(page = 1, genreId?: string) {
  const params: Record<string, string> = {
    sort_by: 'popularity.desc',
    with_original_language: ORIGINAL_LANGUAGE,
    'vote_count.gte': '10', // Reduced from 50 to get more genre-specific trending results
    page: page.toString()
  };

  if (genreId === '10749') {
    params.with_genres = ANIMATION_GENRE;
    params.with_keywords = '9840|9799'; // Romance or Romantic Comedy keywords
  } else {
    params.with_genres = genreId ? `${ANIMATION_GENRE},${genreId}` : ANIMATION_GENRE;
  }

  return fetchTMDB('/discover/tv', params);
}

/** TMDB-Empfehlungen zu einem Titel. */
export async function getRecommendations(id: number, type: 'tv' | 'movie' = 'tv') {
  const data = await fetchTMDB(`/${type}/${id}/recommendations`, {});
  return data?.results ?? [];
}

/** Diese Woche angesagte Anime (TMDB /trending/tv/week, gefiltert auf Anime). */
export async function getTrendingWeek() {
  const data = await fetchTMDB('/trending/tv/week', {});
  return (data?.results ?? []).filter(
    (r: any) =>
      r.original_language === 'ja' &&
      Array.isArray(r.genre_ids) &&
      r.genre_ids.includes(16) &&
      r.poster_path
  );
}

export async function getAiringAnime(page = 1) {
  const today = new Date();
  const nextWeek = new Date();
  nextWeek.setDate(today.getDate() + 7);
  const formatDate = (d: Date) => d.toISOString().split('T')[0];

  return fetchTMDB('/discover/tv', {
    'air_date.gte': formatDate(today),
    'air_date.lte': formatDate(nextWeek),
    with_genres: ANIMATION_GENRE,
    with_original_language: ORIGINAL_LANGUAGE,
    sort_by: 'popularity.desc',
    page: page.toString()
  });
}

export async function getDiscoverMedia(
  page = 1,
  providerId?: string,
  genreId?: string,
  opts?: { year?: string; sort?: string }
) {
  const params: Record<string, string> = {
    page: page.toString(),
    with_original_language: ORIGINAL_LANGUAGE,
    sort_by: opts?.sort || 'popularity.desc',
    'vote_count.gte': opts?.sort === 'vote_average.desc' ? '100' : '10',
  };

  if (opts?.year) params.first_air_date_year = opts.year;

  if (providerId) {
    params.with_watch_providers = providerId;
    params.watch_region = 'DE';
  }

  if (genreId === '10749') {
    params.with_genres = ANIMATION_GENRE;
    params.with_keywords = '9840|9799'; // Romance or Romantic Comedy keywords
  } else {
    params.with_genres = genreId ? `${ANIMATION_GENRE},${genreId}` : ANIMATION_GENRE;
  }

  return fetchTMDB('/discover/tv', params);
}

export async function getMediaDetails(id: string, type: 'movie' | 'tv' = 'tv') {
  return fetchTMDB(`/${type}/${id}`, {
    append_to_response: 'watch/providers,videos,images,recommendations,reviews,credits'
  });
}

export async function searchMedia(query: string) {
  return fetchTMDB('/search/multi', { query });
}

export async function getAllProviders() {
  const data = await fetchTMDB('/watch/providers/tv', { watch_region: 'DE' });
  return data?.results || [];
}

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

export async function getMediaDetailWithFallback(id: string, preferredType: 'tv' | 'movie' = 'tv') {
  const data = await getMediaDetails(id, preferredType);
  if (data?.id) return { ...data, _fetchedType: preferredType };

  const fallback = preferredType === 'tv' ? 'movie' : 'tv';
  const fallbackData = await getMediaDetails(id, fallback);
  if (fallbackData?.id) return { ...fallbackData, _fetchedType: fallback };

  return null;
}
