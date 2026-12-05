'use client';

import { useState, useEffect, useRef } from 'react';
import { Plus, Trash2, Loader2, Check } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { toast } from '@/lib/toast';
import { addToWatchlistAction, removeFromWatchlistAction } from '@/lib/actions/watchlist';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export default function WatchlistButton({ anime, variant = 'block' }: { anime: any; variant?: 'block' | 'pill' }) {
  const [loading, setLoading] = useState(true);
  const [isOnWatchlist, setIsOnWatchlist] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const submittingRef = useRef(false); // synchroner Guard gegen Doppelklick

  const mediaId = anime.id || anime.mal_id;

  useEffect(() => {
    async function checkStatus() {
      if (!supabase) { setLoading(false); return; }
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { setLoading(false); return; }

      const { data, error } = await supabase
        .from('user_watchlist')
        .select('id')
        .eq('user_id', user.id)
        .eq('media_id', mediaId)
        .maybeSingle();

      if (!error && data) setIsOnWatchlist(true);
      setLoading(false);
    }
    checkStatus();
  }, [mediaId]);

  const handleToggle = async () => {
    if (submittingRef.current) return; // verhindert Race-Condition bei Doppelklick
    submittingRef.current = true;
    setActionLoading(true);

    try {
      if (isOnWatchlist) {
        const res = await removeFromWatchlistAction(mediaId);
        if (res.ok) {
          setIsOnWatchlist(false);
          toast.success('Von der Watchlist entfernt.');
        } else {
          toast.error(res.error);
        }
      } else {
        const res = await addToWatchlistAction({
          mediaId,
          title: anime.name || anime.title || anime.original_name || 'Unbekannt',
          type: anime.media_type === 'movie' ? 'movie' : 'tv',
          posterPath: anime.poster_path ?? null,
        });
        if (res.ok) {
          setIsOnWatchlist(true);
          toast.success('Zur Watchlist hinzugefügt!');
        } else {
          toast.error(res.error);
        }
      }
    } finally {
      submittingRef.current = false;
      setActionLoading(false);
    }
  };

  if (variant === 'pill') {
    if (loading) return <div className="h-11 w-48 rounded-full bg-surface-2 animate-pulse" />;
    return (
      <button
        type="button"
        onClick={handleToggle}
        disabled={actionLoading}
        aria-pressed={isOnWatchlist}
        className={`inline-flex h-11 items-center gap-2 rounded-full border px-6 text-[15px] font-bold transition-colors disabled:opacity-60 ${
          isOnWatchlist ? 'border-obi text-fg hover:border-danger hover:text-danger' : 'border-line-strong text-fg hover:border-fg'
        }`}
      >
        {actionLoading ? (
          <Loader2 className="animate-spin" size={18} aria-hidden />
        ) : isOnWatchlist ? (
          <Check size={18} aria-hidden />
        ) : (
          <Plus size={18} aria-hidden />
        )}
        {isOnWatchlist ? 'Auf der Watchlist' : 'Auf die Watchlist'}
      </button>
    );
  }

  if (loading) {
    return <div className="w-full h-12 rounded-full bg-surface-2 animate-pulse" />;
  }

  return (
    <button
      type="button"
      onClick={handleToggle}
      disabled={actionLoading}
      aria-pressed={isOnWatchlist}
      className={`w-full inline-flex items-center justify-center gap-2 h-12 px-6 rounded-full text-[15px] font-bold transition-colors disabled:opacity-50 disabled:pointer-events-none ${
        isOnWatchlist
          ? 'border border-line-strong text-fg hover:border-danger hover:text-danger'
          : 'obi hover:brightness-105'
      }`}
    >
      {actionLoading ? (
        <Loader2 className="animate-spin" size={20} aria-hidden />
      ) : isOnWatchlist ? (
        <>
          <Trash2 size={18} aria-hidden />
          <span>Von der Watchlist nehmen</span>
        </>
      ) : (
        <>
          <Plus size={18} aria-hidden />
          <span>Auf die Watchlist</span>
        </>
      )}
    </button>
  );
}
