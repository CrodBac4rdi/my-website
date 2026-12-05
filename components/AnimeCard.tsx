'use client';

import { Star, Plus, Check, Loader2 } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useState, useEffect, useRef } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { getImageUrl } from '@/lib/tmdb-image';
import { fetchTrailerKey } from '@/lib/actions';
import { toast } from '@/lib/toast';
import { addToWatchlistAction, removeFromWatchlistAction } from '@/lib/actions/watchlist';

const STATUS_COLORS: Record<string, string> = {
  plan_to_watch: 'border-line-strong bg-surface-2 text-fg',
  watching:      'border-obi bg-obi text-on-obi',
  completed:     'border-success/50 bg-success/15 text-fg',
  dropped:       'border-danger/50 bg-danger/10 text-fg',
  on_hold:       'border-warning/50 bg-warning/10 text-fg',
};

const ratingFormat = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

interface AnimeCardProps {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  media: any;
  /** Position in der Liste (von Aufrufern gesetzt, aktuell ohne Wirkung). */
  index?: number;
  watchlistStatus?: string;
  watchlistRating?: number;
  onStatusChange?: (status: string) => void;
  onRatingChange?: (rating: number) => void;
  /** Für Reihen mit fester Kartenbreite (z.B. "170px"); Default passt zu den 2–6-spaltigen Grids. */
  sizes?: string;
}

export default function AnimeCard({
  media,
  watchlistStatus,
  watchlistRating,
  onStatusChange,
  onRatingChange,
  sizes = '(min-width: 1024px) 25vw, (min-width: 768px) 33vw, 50vw',
}: AnimeCardProps) {
  const [isHovered, setIsHovered] = useState(false);
  const [isOnWatchlist, setIsOnWatchlist] = useState(false);
  const [isWlLoading, setIsWlLoading] = useState(false);
  const [trailerKey, setTrailerKey] = useState<string | null>(null);
  const [fetchAttempted, setFetchAttempted] = useState(false);
  const wlRef = useRef(false); // Guard gegen Doppelklick auf Watchlist-Toggle
  const router = useRouter();

  const mediaId = media.id;

  useEffect(() => {
    async function checkStatus() {
      if (!supabase) return;
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      const { data } = await supabase
        .from('user_watchlist')
        .select('id')
        .eq('user_id', user.id)
        .eq('media_id', mediaId)
        .maybeSingle();

      if (data) setIsOnWatchlist(true);
    }
    checkStatus();
  }, [mediaId]);

  useEffect(() => {
    let timeoutId: NodeJS.Timeout;
    const reduceMotion =
      typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (isHovered && !fetchAttempted && !reduceMotion && media.media_type !== 'person') {
      timeoutId = setTimeout(async () => {
        setFetchAttempted(true);
        const key = await fetchTrailerKey(mediaId, media.media_type || 'tv');
        if (key) setTrailerKey(key);
      }, 500);
    }
    return () => clearTimeout(timeoutId);
  }, [isHovered, fetchAttempted, mediaId, media.media_type]);

  const toggleWatchlist = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    if (wlRef.current) return;
    wlRef.current = true;

    if (!supabase) { wlRef.current = false; return; }
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      router.push('/login');
      wlRef.current = false;
      return;
    }

    // Optimistisches Update: UI sofort umschalten, bei Fehler zurückrollen.
    const wasOnWatchlist = isOnWatchlist;
    setIsOnWatchlist(!wasOnWatchlist);
    setIsWlLoading(true);
    try {
      const res = wasOnWatchlist
        ? await removeFromWatchlistAction(mediaId)
        : await addToWatchlistAction({
            mediaId,
            title: media.name || media.title || media.original_name || 'Unbekannt',
            type: media.media_type === 'movie' ? 'movie' : 'tv',
            posterPath: media.poster_path ?? null,
          });

      if (res.ok) {
        toast.success(wasOnWatchlist ? 'Entfernt.' : 'Zur Watchlist hinzugefügt!');
      } else {
        setIsOnWatchlist(wasOnWatchlist); // rollback
        toast.error(res.error);
      }
    } catch (err) {
      console.error('Watchlist error:', err);
      setIsOnWatchlist(wasOnWatchlist); // rollback
      toast.error('Unbekannter Fehler.');
    } finally {
      wlRef.current = false;
      setIsWlLoading(false);
    }
  };

  const href = `/media/${mediaId}?type=${media.media_type || 'tv'}`;
  const title = media.name || media.title || media.original_name;
  const year = (media.first_air_date || media.release_date || '').slice(0, 4);
  const hasRating = media.vote_average > 0;

  return (
    <div
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      className="group relative"
    >
      {/* COVER — ein Band mit schmalem Obi (Jahr + Bewertung) */}
      <div className="relative aspect-[2/3] w-full overflow-hidden rounded-sm bg-elev shadow-[0_16px_30px_-16px_rgba(0,0,0,.8)] transition-[translate,box-shadow] duration-300 group-hover:-translate-y-1 group-hover:shadow-pop group-has-[a:focus-visible]:outline group-has-[a:focus-visible]:outline-2 group-has-[a:focus-visible]:outline-offset-2 group-has-[a:focus-visible]:outline-primary-400">
        {getImageUrl(media.poster_path) === '/file.svg' ? (
          <div className="flex h-full w-full items-center justify-center bg-surface-3 px-3 text-center text-xs font-bold text-faint">
            Kein Cover
          </div>
        ) : (
          <Image src={getImageUrl(media.poster_path)} alt="" fill sizes={sizes} className="object-cover" />
        )}

        {/* Mini-Obi schließt bündig mit der Cover-Unterkante ab */}
        {(year || hasRating) && (
          <span className="obi pointer-events-none absolute inset-x-0 bottom-0 z-10 flex items-center justify-between px-2.5 py-1 text-xs font-bold tabular-nums">
            <span>{year || 'TBA'}</span>
            {hasRating && (
              <span className="flex items-center gap-1">
                <Star size={11} aria-hidden className="fill-current" />
                <span className="sr-only">TMDB-Bewertung</span>
                {ratingFormat.format(media.vote_average)}
              </span>
            )}
          </span>
        )}

        {/* HOVER — Trailer/Beschreibung; Klicks außerhalb der Buttons fallen auf den Karten-Link durch */}
        <AnimatePresence>
          {isHovered && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="pointer-events-none absolute inset-0 z-20 overflow-hidden"
            >
              {trailerKey ? (
                <div className="absolute inset-0 scale-150 bg-black">
                  <iframe
                    width="100%"
                    height="100%"
                    src={`https://www.youtube.com/embed/${trailerKey}?autoplay=1&mute=1&controls=0&modestbranding=1&rel=0&loop=1&playlist=${trailerKey}`}
                    title={`Trailer: ${title}`}
                    tabIndex={-1}
                    aria-hidden
                    frameBorder="0"
                    allow="autoplay"
                    className="h-full w-full object-cover opacity-70"
                  />
                </div>
              ) : null}
              <div className="absolute inset-0 flex flex-col justify-end bg-gradient-to-t from-[#10111d] via-[#10111d]/80 to-transparent p-3 text-[#f3ede1]">
                <p className="line-clamp-4 text-xs leading-relaxed">{media.overview || 'Keine Beschreibung verfügbar.'}</p>
                <div className="pointer-events-auto mt-3 flex gap-2">
                  <Link
                    href={href}
                    tabIndex={-1}
                    className="flex h-9 flex-1 items-center justify-center rounded-full bg-[#f3ede1] text-xs font-bold text-[#10111d]"
                  >
                    Details
                  </Link>
                  <button
                    type="button"
                    onClick={toggleWatchlist}
                    disabled={isWlLoading}
                    aria-label={isOnWatchlist ? `${title} von der Watchlist nehmen` : `${title} auf die Watchlist`}
                    className={`flex size-9 items-center justify-center rounded-full border transition-colors ${
                      isOnWatchlist ? 'border-obi bg-obi text-on-obi' : 'border-white/30 text-[#f3ede1] hover:border-white'
                    }`}
                  >
                    {isWlLoading ? (
                      <Loader2 size={16} className="animate-spin" aria-hidden />
                    ) : isOnWatchlist ? (
                      <Check size={16} aria-hidden />
                    ) : (
                      <Plus size={16} aria-hidden />
                    )}
                  </button>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* TITEL */}
      <h3 className="mt-3 line-clamp-2 text-[15px] font-bold leading-snug text-fg">
        {/* Stretched Link: ::after deckt die ganze Karte ab → Tastatur, Mittelklick, Cmd+Klick */}
        <Link href={href} className="after:absolute after:inset-0 focus-visible:outline-none">
          {title}
        </Link>
      </h3>
      <p className="mt-0.5 text-[13px] text-faint">{media.media_type === 'movie' ? 'Film' : 'Serie'}</p>

      {/* STATUS & BEWERTUNG (nur Watchlist-Seite) — über dem Karten-Link */}
      {watchlistStatus && (
        <div className="relative z-10 mt-3 space-y-2.5">
          <select
            value={watchlistStatus}
            onChange={(e) => onStatusChange?.(e.target.value)}
            aria-label={`Status für ${title}`}
            className={`h-8 w-full cursor-pointer rounded-full border px-3 text-xs font-bold focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 ${STATUS_COLORS[watchlistStatus] || 'border-line bg-surface-2 text-muted'}`}
          >
            <option value="plan_to_watch">Geplant</option>
            <option value="watching">Schaut gerade</option>
            <option value="completed">Abgeschlossen</option>
            <option value="dropped">Abgebrochen</option>
            <option value="on_hold">Pausiert</option>
          </select>

          <div className="flex items-center gap-2">
            <div className="flex flex-1 gap-0.5" role="group" aria-label={`Deine Bewertung für ${title}`}>
              {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => onRatingChange?.(n)}
                  aria-label={`${n} von 10`}
                  aria-pressed={!!watchlistRating && watchlistRating === n}
                  title={`${n}/10`}
                  className="group/r flex h-6 flex-1 items-center"
                >
                  <span
                    aria-hidden
                    className={`block h-1.5 w-full rounded-full transition-colors ${
                      watchlistRating && watchlistRating >= n ? 'bg-obi' : 'bg-surface-3 group-hover/r:bg-line-strong'
                    }`}
                  />
                </button>
              ))}
            </div>
            <span className="w-8 text-right text-xs font-bold tabular-nums text-muted">{watchlistRating ? `${watchlistRating}/10` : '–'}</span>
          </div>
        </div>
      )}
    </div>
  );
}
