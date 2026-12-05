'use client';

import { Play, Info, Sparkles, Calendar, Bookmark, ChevronLeft, ChevronRight } from "lucide-react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import Image from "next/image";
import { getImageUrl } from "@/lib/tmdb-image";
import { supabase } from "@/lib/supabase";

export default function Hero({ highlights = [] }: { highlights?: any[] }) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [watchlistImage, setWatchlistImage] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    async function fetchWatchlistCover() {
      if (!supabase) return;
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      
      const { data } = await supabase
        .from('user_watchlist')
        .select(`media (cover_url)`)
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (data) {
        const mediaObj = Array.isArray(data.media) ? data.media[0] : data.media;
        if (mediaObj?.cover_url?.startsWith('http')) {
          setWatchlistImage(mediaObj.cover_url);
        }
      }
    }
    fetchWatchlistCover();
  }, []);

  const nextSlide = useCallback(() => {
    setCurrentIndex((prev) => (prev + 1) % highlights.length);
  }, [highlights.length]);

  const prevSlide = useCallback(() => {
    setCurrentIndex((prev) => (prev - 1 + highlights.length) % highlights.length);
  }, [highlights.length]);

  // Auto-Slide alle 8 s — pausiert bei Hover/Fokus und entfällt bei prefers-reduced-motion.
  useEffect(() => {
    if (highlights.length < 2 || paused || reduceMotion) return;
    const interval = setInterval(nextSlide, 8000);
    return () => clearInterval(interval);
  }, [highlights.length, nextSlide, paused, reduceMotion]);

  if (!highlights || highlights.length === 0) {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-4 lg:grid-rows-2 gap-6 h-auto lg:h-[600px] animate-pulse">
        <div className="lg:col-span-3 lg:row-span-2 bg-white/5 rounded-[2.5rem] border border-white/10 min-h-[400px] lg:min-h-full"></div>
        <div className="bg-white/5 rounded-[2rem] border border-white/10 min-h-[200px] lg:min-h-full"></div>
        <div className="bg-white/5 rounded-[2rem] border border-white/10 min-h-[200px] lg:min-h-full"></div>
      </div>
    );
  }


  const featured = highlights[currentIndex];

  const detailHref = `/media/${featured.id}?type=tv`;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-4 lg:grid-rows-2 gap-6 h-auto lg:h-[600px]">

      {/* MAIN FEATURE (CAROUSEL) */}
      <section
        aria-roledescription="Karussell"
        aria-label="Top-Highlights"
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
        onFocus={() => setPaused(true)}
        onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setPaused(false); }}
        className="lg:col-span-3 lg:row-span-2 relative rounded-[2.5rem] overflow-hidden border border-line shadow-2xl group min-h-[400px] lg:min-h-full"
      >

        {/* initial={false}: erste Folie wird sichtbar server-gerendert (sonst opacity:0 bis zur Hydration → spätes LCP) */}
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={featured.id}
            role="group"
            aria-roledescription="Folie"
            aria-label={`${currentIndex + 1} von ${highlights.length}`}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.8 }}
            className="absolute inset-0 flex flex-col justify-end p-8 md:p-16"
          >
            <div className="absolute inset-0 z-0">
              <div className="absolute inset-0 bg-gradient-to-t from-[#020617]/80 via-[#020617]/20 to-transparent z-10"></div>
              <Image
                src={getImageUrl(featured.backdrop_path, 'w1280')}
                alt=""
                fill
                sizes="(min-width: 1024px) 75vw, 100vw"
                loading="eager"
                fetchPriority="high"
                className="object-cover"
              />
            </div>

            <div className="relative z-20 space-y-6">
              <motion.div
                initial={{ y: 20, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ delay: 0.2 }}
                className="inline-flex items-center gap-2 bg-primary-500/10 border border-primary-500/20 text-primary-400 px-4 py-2 rounded-2xl font-bold uppercase text-xs tracking-widest backdrop-blur-md"
              >
                <Sparkles size={16} aria-hidden />
                <span>Top Highlight</span>
              </motion.div>
              <motion.h1
                initial={{ y: 20, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ delay: 0.3 }}
                className="font-display text-4xl md:text-7xl font-bold tracking-tight text-white leading-none max-w-2xl drop-shadow-2xl"
              >
                {featured.name || featured.original_name}
              </motion.h1>
              <motion.p
                initial={{ y: 20, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ delay: 0.4 }}
                className="text-muted font-medium max-w-xl text-sm md:text-lg italic line-clamp-2 leading-relaxed"
              >
                {featured.overview || "Keine Beschreibung verfügbar."}
              </motion.p>
              <motion.div
                initial={{ y: 20, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ delay: 0.5 }}
                className="flex flex-wrap gap-4 pt-4"
              >
                <Link
                  href={detailHref}
                  className="bg-primary-600 hover:bg-primary-500 text-white flex items-center gap-3 px-8 py-4 rounded-2xl font-bold text-lg transition-all shadow-xl shadow-primary-500/20"
                >
                  <Play size={24} fill="currentColor" aria-hidden /> Jetzt ansehen
                </Link>
                <Link
                  href={detailHref}
                  className="bg-white/10 hover:bg-white/20 text-white border border-white/20 flex items-center gap-3 px-8 py-4 rounded-2xl font-bold text-lg backdrop-blur-md transition-all"
                >
                  <Info size={24} aria-hidden /> Details
                </Link>
              </motion.div>
            </div>
          </motion.div>
        </AnimatePresence>

        {/* NAVIGATION CONTROLS */}
        <div className="absolute bottom-8 right-8 z-30 flex items-center gap-3">
          <button
            type="button"
            onClick={prevSlide}
            aria-label="Vorheriges Highlight"
            className="p-3 bg-white/5 hover:bg-white/10 border border-white/10 rounded-xl backdrop-blur-md text-white transition-all"
          >
            <ChevronLeft size={24} aria-hidden />
          </button>
          <div className="flex gap-1 px-1">
            {highlights.map((h, i) => (
              <button
                key={h.id ?? i}
                type="button"
                onClick={() => setCurrentIndex(i)}
                aria-label={`Highlight ${i + 1}: ${h.name || h.original_name}`}
                aria-current={i === currentIndex ? 'true' : undefined}
                className="py-2 px-0.5"
              >
                <span
                  aria-hidden
                  className={`block h-1.5 rounded-full transition-all duration-300 ${i === currentIndex ? 'w-8 bg-primary-500' : 'w-2 bg-white/30'}`}
                />
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={nextSlide}
            aria-label="Nächstes Highlight"
            className="p-3 bg-white/5 hover:bg-white/10 border border-white/10 rounded-xl backdrop-blur-md text-white transition-all"
          >
            <ChevronRight size={24} aria-hidden />
          </button>
        </div>
      </section>

      {/* CALENDAR BLOCK */}
      <Link
        href="/calendar"
        className="relative overflow-hidden bg-elev border border-white/10 p-8 flex flex-col justify-between group rounded-[2rem] hover:border-white/20 transition-all min-h-[200px] lg:min-h-full"
      >
        {highlights[1]?.backdrop_path && (
          <>
            <Image
              src={getImageUrl(highlights[1].backdrop_path, 'w780')}
              alt=""
              fill
              sizes="(min-width: 1024px) 25vw, 100vw"
              className="object-cover opacity-50 group-hover:opacity-70 group-hover:scale-110 transition-all duration-700 ease-in-out"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-bg via-elev/80 to-transparent"></div>
          </>
        )}

        <div className="relative z-10 p-4 bg-primary-600/20 border border-primary-500/30 text-primary-400 rounded-2xl w-fit group-hover:scale-110 transition-transform shadow-lg shadow-primary-500/10">
          <Calendar size={32} aria-hidden />
        </div>
        <div className="relative z-10">
          <h2 className="text-2xl font-extrabold text-white tracking-tight leading-none">Release <br/> Planer</h2>
          <p className="text-primary-400 font-bold mt-2 uppercase text-[10px] tracking-widest drop-shadow-md">Wann kommen neue Folgen?</p>
        </div>
      </Link>

      {/* WATCHLIST BLOCK */}
      <Link
        href="/watchlist"
        className="relative overflow-hidden bg-elev border border-white/10 p-8 flex flex-col justify-between group rounded-[2rem] hover:border-white/20 transition-all min-h-[200px] lg:min-h-full"
      >
        {(watchlistImage || highlights[2]?.backdrop_path) && (
          <>
            <Image
              src={getImageUrl(watchlistImage || highlights[2].backdrop_path, 'w780')}
              alt=""
              fill
              sizes="(min-width: 1024px) 25vw, 100vw"
              className="object-cover opacity-50 group-hover:opacity-70 group-hover:scale-110 transition-all duration-700 ease-in-out"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-bg via-elev/80 to-transparent"></div>
          </>
        )}

        <div className="relative z-10 p-4 bg-purple-600/20 border border-purple-500/30 text-purple-400 rounded-2xl w-fit group-hover:scale-110 transition-transform shadow-lg shadow-purple-500/10">
          <Bookmark size={32} aria-hidden />
        </div>
        <div className="relative z-10">
          <h2 className="text-2xl font-extrabold text-white tracking-tight leading-none">Deine <br/> Auswahl</h2>
          <p className="text-purple-300 font-bold mt-2 uppercase text-[10px] tracking-widest drop-shadow-md">Deine markierten Favoriten</p>
        </div>
      </Link>

    </div>
  );
}