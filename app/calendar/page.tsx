import { CalendarPlus } from "lucide-react";
import AnimeCard from "@/components/AnimeCard";
import { getAiringAnime } from "@/lib/tmdb";
import { pageMetadata } from '@/lib/seo';

export const metadata = pageMetadata({
  title: 'Release-Kalender',
  description: 'Welche Anime laufen gerade? Neue Folgen und kommende Episoden im Überblick.',
  path: '/calendar' });

const GOOGLE_CALENDAR =
  'https://calendar.google.com/calendar/render?action=TEMPLATE&text=Anime+Simulcast+Week&details=Zeit+f%C3%BCr+neue+Episoden!';

export default async function CalendarPage() {
  // TMDB-Discover mit air_date zwischen heute und in 7 Tagen
  const data = await getAiringAnime(1);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const anime: any[] = data?.results || [];

  return (
    <div className="mx-auto max-w-[1376px] pb-8">
      <header className="flex flex-col gap-6 border-b border-line pb-10 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="font-display text-[clamp(2.25rem,5vw,3.5rem)] leading-none">Release-Kalender</h1>
          <p className="mt-4 max-w-[60ch] text-[17px] leading-relaxed text-muted">
            Diese Anime bekommen laut TMDB in den nächsten sieben Tagen neue Folgen.
          </p>
        </div>
        <a
          href={GOOGLE_CALENDAR}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex h-11 shrink-0 items-center gap-2 self-start rounded-full border border-line-strong px-5 text-sm font-bold text-fg transition-colors hover:border-fg md:self-auto"
        >
          <CalendarPlus size={18} aria-hidden />
          Wöchentliche Erinnerung in Google Kalender
        </a>
      </header>

      <section aria-labelledby="airing" className="mt-12">
        <h2 id="airing" className="font-display text-[28px] leading-none">
          Läuft gerade
        </h2>
        {anime.length > 0 ? (
          <ul className="mt-8 grid grid-cols-2 gap-x-5 gap-y-9 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
            {anime.map((item, index) => (
              <li key={item.id}>
                <AnimeCard media={item} index={index} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-8 rounded-md border border-dashed border-line-strong px-6 py-12 text-center text-muted">
            TMDB meldet für die nächsten sieben Tage keine neuen Folgen. Schau morgen noch einmal rein.
          </p>
        )}
      </section>
    </div>
  );
}
