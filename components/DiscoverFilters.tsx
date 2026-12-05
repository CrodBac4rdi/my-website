'use client';

import { useState, useEffect, useRef, useCallback } from "react";
import { Loader2 } from "lucide-react";
import Link from "next/link";
import AnimeCard from "@/components/AnimeCard";

interface DiscoverFiltersProps {
  initialDiscover: any[];
  initialGenre?: string;
}

const dedupe = (arr: any[]) =>
  arr.filter((item, i, self) => self.findIndex(x => x.id === item.id) === i);

export default function DiscoverFilters({ initialDiscover, initialGenre = "" }: DiscoverFiltersProps) {
  const [discover, setDiscover] = useState<any[]>(() => dedupe(initialDiscover));
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const observerTarget = useRef<HTMLDivElement>(null);
  const prevGenre = useRef(initialGenre);

  // Nur bei echtem Genre-Wechsel zurücksetzen — NICHT bei einem beiläufigen
  // Parent-Re-Render (sonst springt das Grid + verliert nachgeladene Seiten).
  useEffect(() => {
    if (prevGenre.current !== initialGenre) {
      prevGenre.current = initialGenre;
      setDiscover(dedupe(initialDiscover));
      setPage(1);
      setHasMore(true);
    }
  }, [initialGenre, initialDiscover]);

  const loadMore = useCallback(async () => {
    if (loading || !hasMore) return;
    setLoading(true);
    const nextPage = page + 1;
    try {
      const res = await fetch(`/api/discover?page=${nextPage}&genre=${initialGenre}`);
      const data = await res.json();
      if (data?.results && data.results.length > 0) {
        setDiscover(prev => {
          const newResults = data.results.filter((newItem: any) => 
            !prev.some(existingItem => existingItem.id === newItem.id)
          );
          return [...prev, ...newResults];
        });
        setPage(nextPage);
      } else {
        setHasMore(false);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }, [page, loading, hasMore, initialGenre]);

  useEffect(() => {
    const observer = new IntersectionObserver(
      entries => {
        if (entries[0].isIntersecting) {
          loadMore();
        }
      },
      { threshold: 0.1 }
    );
    
    if (observerTarget.current) {
      observer.observe(observerTarget.current);
    }
    
    return () => observer.disconnect();
  }, [loadMore]);

  return (
    <div>
      <div className="flex items-end justify-between gap-6">
        <h2 className="font-display text-[28px] leading-none md:text-[34px]">Mehr entdecken</h2>
        <Link href="/discover" className="text-sm font-bold text-muted underline-offset-4 hover:text-fg hover:underline">
          Mit Filtern suchen
        </Link>
      </div>
      <ul className="mt-8 grid grid-cols-2 gap-x-5 gap-y-9 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
        {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
        {discover.map((media: any, index: number) => (
          <li key={media.id}>
            <AnimeCard
              media={media}
              index={index}
              sizes="(min-width: 1280px) 220px, (min-width: 1024px) 20vw, (min-width: 768px) 25vw, (min-width: 640px) 33vw, 50vw"
            />
          </li>
        ))}
      </ul>

      <div ref={observerTarget} className="flex h-20 justify-center pb-16 pt-10" aria-live="polite">
        {loading && <Loader2 className="animate-spin text-muted" size={28} aria-label="Lädt weitere Titel …" />}
        {!loading && !hasMore && <p className="text-sm text-faint">Das war alles. Mit Filtern findest du mehr.</p>}
      </div>
    </div>
  );
}
