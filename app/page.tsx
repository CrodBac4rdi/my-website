import Link from "next/link";
import Hero from "@/components/Hero";
import AnimeCard from "@/components/AnimeCard";
import DiscoverFilters from "@/components/DiscoverFilters";
import RecommendationsCarousel from "@/components/RecommendationsCarousel";
import { getAllProviders, getDiscoverMedia, getTrendingAnime, getTrendingWeek } from "@/lib/tmdb";
import { pageMetadata } from '@/lib/seo';
import { cookies, headers } from "next/headers";
import WelcomeExperience from "@/components/welcome/WelcomeExperience";
import { WELCOME_COOKIE, shouldShowWelcome } from "@/components/welcome/welcomeCookie";

export const metadata = pageMetadata({ path: '/' });

export default async function LandingPage({ searchParams }: { searchParams: Promise<{ genre?: string }> }) {
  const [resolvedParams, cookieStore, headerList] = await Promise.all([searchParams, cookies(), headers()]);
  const genreId = resolvedParams.genre || undefined;
  // Welcome-Screen nur beim ersten Besuch (Cookie) und nie für Crawler/Messwerkzeuge
  const showWelcome = shouldShowWelcome(cookieStore.has(WELCOME_COOKIE), headerList.get('user-agent'));

  // Fetch everything on the server
  const [trendingData, , discoverData, trendingWeek] = await Promise.all([
    getTrendingAnime(1, genreId),
    getAllProviders(),
    getDiscoverMedia(1, undefined, genreId),
    getTrendingWeek(),
  ]);

  let heroHighlights = trendingData?.results?.slice(0, 5) || [];

  // Fallback to global trending if genre filtering returns empty results
  if (heroHighlights.length === 0 && genreId) {
    const fallbackTrending = await getTrendingAnime(1);
    heroHighlights = fallbackTrending?.results?.slice(0, 5) || [];
  }

  const initialDiscover = discoverData?.results || [];

  // Der Wochen-Trend liefert nach dem Anime-Filter oft nur wenige Titel → mit der Beliebtheitsliste auffüllen.
  const heroIds = new Set(heroHighlights.map((h: { id: number }) => h.id));
  const seen = new Set<number>();
  const weekRow = [...trendingWeek, ...(trendingData?.results ?? [])]
    .filter((m: { id: number; poster_path?: string | null }) => m.poster_path && !heroIds.has(m.id) && !seen.has(m.id) && seen.add(m.id))
    .slice(0, 18);

  return (
    <>
    {showWelcome && <WelcomeExperience mode="overlay" />}
    <div className="mx-auto max-w-[1376px] space-y-20 pb-16 pt-2 text-fg md:space-y-28 md:pt-6">
      <Hero highlights={heroHighlights} />

      {/* PERSONALISIERT (nur eingeloggt mit Watchlist) */}
      <RecommendationsCarousel />

      {weekRow.length > 0 && (
        <section aria-labelledby="week-heading">
          <div className="flex items-end justify-between gap-6">
            <h2 id="week-heading" className="font-display text-[28px] leading-none md:text-[34px]">
              Diese Woche im Trend
            </h2>
            <Link href="/calendar" className="text-sm font-bold text-muted underline-offset-4 hover:text-fg hover:underline">
              Zum Release-Kalender
            </Link>
          </div>
          <ul className="-mx-4 mt-8 flex gap-5 overflow-x-auto px-4 pb-4 scrollbar-hide md:-mx-8 md:px-8">
            {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
            {weekRow.map((m: any, i: number) => (
              <li key={m.id} className="w-[150px] shrink-0 md:w-[170px]">
                <AnimeCard media={m} index={i} sizes="170px" />
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-label="Entdecken">
        <DiscoverFilters initialDiscover={initialDiscover} initialGenre={genreId} />
      </section>
    </div>
    </>
  );
}
