import { Star, ArrowLeft, Users } from 'lucide-react';
import Link from 'next/link';
import Image from 'next/image';
import WatchlistButton from '@/components/WatchListButton';
import SetBackgroundButton from '@/components/SetBackgroundButton';
import Recommendations from '@/components/Recommendations';
import ReviewSection from '@/components/ReviewSection';
import RecordRecentView from '@/components/RecordRecentView';
import { getMediaDetailWithFallback } from '@/lib/tmdb';
import { getImageUrl } from '@/lib/tmdb-image';
import type { Metadata } from 'next';
import { pageMetadata } from '@/lib/seo';

const JAPANESE = /[\u3040-\u30ff\u3400-\u9fff]/;
const ratingFormat = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const episodeDate = new Intl.DateTimeFormat('de-DE', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
// TMDB liefert den Status nur englisch.
const STATUS_DE: Record<string, string> = {
  'Returning Series': 'Laufend',
  Ended: 'Abgeschlossen',
  Canceled: 'Abgesetzt',
  'In Production': 'In Produktion',
  Planned: 'Angekündigt',
  Pilot: 'Pilot',
  Released: 'Erschienen',
  'Post Production': 'In Postproduktion',
  Rumored: 'Gerücht',
};

// Dynamische Share-Previews pro Anime (Title, Description, Backdrop als OG-Image).
// fetch wird innerhalb desselben Requests von Next dedupliziert → kein Doppel-Call.
export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ type?: string }>;
}): Promise<Metadata> {
  const [{ id }, { type }] = await Promise.all([params, searchParams]);
  const media = await getMediaDetailWithFallback(id, type === 'movie' ? 'movie' : 'tv');

  if (!media) return { title: 'Inhalt nicht gefunden', robots: { index: false } };

  const title: string = media.name || media.title || 'Anime';
  const description: string = (media.overview || `${title} auf HORIZON entdecken und tracken.`)
    .slice(0, 180);
  const images = media.backdrop_path ? [getImageUrl(media.backdrop_path, 'w1280')] : undefined;

  // TMDB-IDs sind nur pro Typ eindeutig → Filme behalten ?type=movie im Canonical.
  const path = `/media/${id}${media._fetchedType === 'movie' ? '?type=movie' : ''}`;
  const meta = pageMetadata({ title, description, path, images });
  return {
    ...meta,
    openGraph: {
      ...meta.openGraph,
      type: media._fetchedType === 'movie' ? 'video.movie' : 'video.tv_show',
    },
  };
}

export default async function MediaDetail({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ type?: string }>;
}) {
  const [resolvedParams, resolvedSearch] = await Promise.all([params, searchParams]);

  const preferredType = resolvedSearch.type === 'movie' ? 'movie' : 'tv';
  const media = await getMediaDetailWithFallback(resolvedParams.id, preferredType);

  if (!media) {
    return (
      <div className="flex flex-col items-center justify-center gap-4 py-40 text-center">
        <h1 className="font-display text-[clamp(2.25rem,5vw,3.5rem)] leading-none">Diesen Titel gibt es bei TMDB nicht</h1>
        <p className="text-muted">Vielleicht ist der Link veraltet. Such den Anime einfach neu.</p>
        <Link href="/search" className="mt-2 rounded-full bg-fg px-6 py-3 text-sm font-bold text-bg">
          Zur Suche
        </Link>
      </div>
    );
  }

  const backdrop = getImageUrl(media.backdrop_path, 'original');
  const providers = media['watch/providers']?.results?.DE;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const trailer = media.videos?.results?.find((v: any) => v.type === 'Trailer' && v.site === 'YouTube');
  const cast = media.credits?.cast?.slice(0, 6);
  const nextEpisode = media.next_episode_to_air;
  const title: string = media.name || media.title || 'Unbekannt';
  const original: string | undefined = media.original_name || media.original_title;
  const jpTitle = original && original !== title && JAPANESE.test(original) ? original : null;
  const year = (media.first_air_date || media.release_date || '').slice(0, 4);
  const status = STATUS_DE[media.status as string] ?? media.status;
  const genres = (media.genres ?? []).map((g: { name: string }) => g.name).join(', ');

  return (
    <div className="relative mx-auto max-w-[1376px] pb-8 text-fg">
      <RecordRecentView
        item={{
          id: Number(resolvedParams.id),
          title,
          media_type: media._fetchedType === 'movie' ? 'movie' : 'tv',
          poster_path: media.poster_path ?? null,
          year,
        }}
      />

      {/* Szenenbild als gedämpfte Atmosphäre hinter dem Band */}
      <div aria-hidden className="pointer-events-none absolute inset-x-0 -top-8 -z-10 h-[496px] overflow-hidden">
        {media.backdrop_path && (
          <Image
            src={getImageUrl(media.backdrop_path, 'w1280')}
            alt=""
            fill
            sizes="100vw"
            loading="eager"
            className="object-cover opacity-30"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-b from-bg/60 via-bg/30 via-55% to-bg to-90%" />
        <div className="absolute inset-0 bg-gradient-to-r from-bg via-transparent to-bg" />
      </div>

      <Link href="/" className="inline-flex items-center gap-2 text-sm font-bold text-muted underline-offset-4 hover:text-fg hover:underline">
        <ArrowLeft size={16} aria-hidden /> Zur Übersicht
      </Link>

      {/* BAND: Cover + Obi */}
      <section className="relative mt-6 lg:h-[500px]">
        <div className="relative mx-auto w-[60%] max-w-[280px] lg:absolute lg:left-0 lg:top-0 lg:mx-0 lg:w-[280px] lg:max-w-none">
          <div className="relative aspect-[2/3] overflow-hidden rounded-sm bg-elev shadow-pop">
            {media.poster_path && (
              <Image
                src={getImageUrl(media.poster_path, 'w780')}
                alt={`Cover: ${title}`}
                fill
                sizes="(min-width: 1024px) 280px, 60vw"
                loading="eager"
                fetchPriority="high"
                className="object-cover"
              />
            )}
          </div>
        </div>

        {jpTitle && jpTitle.length <= 14 && (
          <p
            aria-hidden
            lang="ja"
            className="tategaki pointer-events-none absolute right-0 top-0 hidden leading-none text-fg/90 lg:block"
            style={{ fontSize: `min(4.5rem, calc(230px / ${jpTitle.length}))` }}
          >
            {jpTitle}
          </p>
        )}

        {/* Obi: 150 px hoch, schließt bündig mit der Cover-Unterkante (420 px) ab */}
        <div className="relative -mx-4 -mt-16 md:-mx-8 lg:absolute lg:inset-x-0 lg:top-[270px] lg:mx-0 lg:mt-0 lg:-ml-8">
          <div className="obi px-4 py-5 md:px-8 lg:flex lg:h-[150px] lg:flex-col lg:justify-center lg:overflow-hidden lg:py-0 lg:pl-[344px] lg:pr-8">
            <h1
              className={`font-display leading-[0.95] ${
                title.length > 18 ? 'text-[clamp(1.75rem,3.2vw,2.75rem)]' : 'text-[clamp(2.25rem,5vw,3.5rem)]'
              }`}
            >
              {title}
            </h1>
            {jpTitle && (
              <p lang="ja" className="mt-1 text-base font-bold lg:hidden">
                {jpTitle}
              </p>
            )}
            {media.tagline && <p className="mt-2 max-w-[60ch] text-base font-bold leading-snug lg:line-clamp-1">{media.tagline}</p>}
          </div>
        </div>

        <div className="mt-6 space-y-5 lg:absolute lg:left-[312px] lg:right-0 lg:top-[444px] lg:mt-0">
          <dl className="flex flex-wrap gap-x-7 gap-y-2 text-[15px] tabular-nums">
            {media.vote_average > 0 && (
              <div className="flex items-center gap-1.5">
                <dt className="sr-only">TMDB-Bewertung</dt>
                <Star size={15} aria-hidden className="fill-gold text-gold" />
                <dd className="font-bold">{ratingFormat.format(media.vote_average)}</dd>
              </div>
            )}
            {year && (
              <div>
                <dt className="sr-only">Jahr</dt>
                <dd className="text-muted">{year}</dd>
              </div>
            )}
            {status && (
              <div>
                <dt className="sr-only">Status</dt>
                <dd className="text-muted">{status}</dd>
              </div>
            )}
            {media.number_of_episodes > 0 && (
              <div>
                <dt className="sr-only">Folgen</dt>
                <dd className="text-muted">{media.number_of_episodes} Folgen</dd>
              </div>
            )}
            {media.runtime > 0 && (
              <div>
                <dt className="sr-only">Laufzeit</dt>
                <dd className="text-muted">{media.runtime} Min.</dd>
              </div>
            )}
            {genres && (
              <div>
                <dt className="sr-only">Genres</dt>
                <dd className="text-muted">{genres}</dd>
              </div>
            )}
          </dl>
        </div>
      </section>

      {/* AKTIONEN + NÄCHSTE FOLGE */}
      <div className="mt-8 grid gap-6 lg:mt-6 lg:grid-cols-[280px_1fr] lg:gap-8">
        <div className="space-y-3">
          <WatchlistButton anime={{ ...media, media_type: media._fetchedType }} />
          <SetBackgroundButton backdropUrl={backdrop} />
        </div>
        {nextEpisode?.air_date && (
          <p className="flex items-center gap-4 self-start rounded-md border border-line px-4 py-3 text-[15px]">
            {/* 新 = „neu“, so markieren japanische TV-Zeitschriften neue Folgen */}
            <span aria-hidden lang="ja" className="flex size-9 shrink-0 items-center justify-center rounded-sm bg-danger font-mincho text-lg font-bold text-white">
              新
            </span>
            <span>
              <span className="font-bold">Folge {nextEpisode.episode_number}</span> erscheint am{' '}
              {episodeDate.format(new Date(nextEpisode.air_date))}
            </span>
          </p>
        )}
      </div>

      {/* INHALT */}
      <div className="mt-16 grid gap-14 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-16">
        <div className="space-y-14">
          <section aria-labelledby="story">
            <h2 id="story" className="font-display text-2xl">Handlung</h2>
            <p className="mt-4 max-w-[68ch] text-[17px] leading-relaxed text-muted">
              {media.overview || 'Für diesen Titel gibt es noch keine deutsche Beschreibung.'}
            </p>
          </section>

          {trailer && (
            <section aria-labelledby="trailer">
              <h2 id="trailer" className="font-display text-2xl">Trailer</h2>
              <div className="mt-4 aspect-video overflow-hidden rounded-md bg-black shadow-pop">
                <iframe
                  width="100%"
                  height="100%"
                  src={`https://www.youtube-nocookie.com/embed/${trailer.key}?rel=0`}
                  title={`Trailer: ${title}`}
                  loading="lazy"
                  allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                  className="h-full w-full"
                />
              </div>
            </section>
          )}
        </div>

        <aside className="space-y-12">
          {providers && (
            <section aria-labelledby="streaming">
              <h2 id="streaming" className="font-display text-xl">In Deutschland streamen</h2>
              {providers.flatrate ? (
                <ul className="mt-4 flex flex-wrap gap-3">
                  {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                  {providers.flatrate.map((p: any) => (
                    <li key={p.provider_id} title={p.provider_name} className="size-12 overflow-hidden rounded-md border border-line">
                      <Image src={getImageUrl(p.logo_path, 'w92')} alt={p.provider_name} width={48} height={48} unoptimized className="h-full w-full object-cover" />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-3 text-sm text-muted">Gerade bei keinem Flatrate-Dienst in Deutschland.</p>
              )}
            </section>
          )}

          {cast && cast.length > 0 && (
            <section aria-labelledby="cast">
              <h2 id="cast" className="font-display text-xl">Besetzung</h2>
              <ul className="mt-4 space-y-3">
                {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                {cast.map((person: any) => (
                  <li key={person.id} className="flex items-center gap-3">
                    <span className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-full bg-surface-3">
                      {person.profile_path ? (
                        <Image src={getImageUrl(person.profile_path, 'w185')} alt="" width={44} height={44} unoptimized className="h-full w-full object-cover" />
                      ) : (
                        <Users size={18} className="text-faint" aria-hidden />
                      )}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-[15px] font-bold">{person.name}</span>
                      {person.character && <span className="block truncate text-[13px] text-faint">{person.character}</span>}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </aside>
      </div>

      <div className="mt-24 space-y-24">
        <Recommendations items={media.recommendations?.results ?? []} />
        <ReviewSection
          animeId={resolvedParams.id}
          mediaTitle={title}
          mediaType={media._fetchedType}
          posterPath={media.poster_path ?? null}
        />
      </div>
    </div>
  );
}
