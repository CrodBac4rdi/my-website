'use client';

import { useState, useEffect, useRef } from 'react';
import Image from 'next/image';
import { Star, Send, Loader2, User, Trash2, ThumbsUp, AlertTriangle } from 'lucide-react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { toast } from '@/lib/toast';
import {
  createReviewAction, deleteReviewAction, addReviewVoteAction, removeReviewVoteAction,
} from '@/lib/actions/reviews';

const reviewDate = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'long', year: 'numeric' });

interface ReviewSectionProps {
  animeId: string;
  mediaTitle: string;
  mediaType: 'tv' | 'movie';
  posterPath: string | null;
}

export default function ReviewSection({
  animeId,
  mediaTitle,
  mediaType,
  posterPath,
}: ReviewSectionProps) {
  const [reviews, setReviews] = useState<any[]>([]);
  const [newReview, setNewReview] = useState('');
  const [rating, setRating] = useState(8);
  const [user, setUser] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [isSpoiler, setIsSpoiler] = useState(false);
  const [revealedSpoilers, setRevealedSpoilers] = useState<Set<string>>(new Set());
  const [voteCounts, setVoteCounts] = useState<Record<string, number>>({});
  const [votedIds, setVotedIds] = useState<Set<string>>(new Set());
  const voteGuard = useRef<Set<string>>(new Set()); // verhindert Doppelklick pro Review
  const submittingRef = useRef(false); // synchroner Guard gegen Doppelklick

  useEffect(() => {
    if (supabase) {
      supabase.auth.getUser().then(({ data }) => setUser(data.user));
    }
    fetchReviews();
  }, [animeId]);

  async function fetchReviews() {
    if (!supabase) return;
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('reviews')
        .select('*, profiles(username, avatar_url)')
        .eq('media_id', Number(animeId))
        .order('created_at', { ascending: false });

      if (!error && data) {
        setReviews(data);

        const ids = data.map((r: any) => r.id as string);
        if (ids.length > 0) {
          const { data: { user: current } } = await supabase.auth.getUser();
          const [{ data: countsData }, ownRes] = await Promise.all([
            supabase.from('review_vote_counts').select('*').in('review_id', ids),
            current
              ? supabase.from('review_votes').select('review_id').eq('user_id', current.id).in('review_id', ids)
              : Promise.resolve({ data: [] as { review_id: string }[] }),
          ]);
          const counts: Record<string, number> = {};
          for (const row of countsData ?? []) {
            if (row.review_id) counts[row.review_id] = row.helpful_count ?? 0;
          }
          setVoteCounts(counts);
          setVotedIds(new Set((ownRes.data ?? []).map((r: any) => r.review_id)));
        } else {
          setVoteCounts({});
          setVotedIds(new Set());
        }
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }

  async function toggleVote(reviewId: string) {
    if (!user) { toast.error('Bitte zuerst einloggen.'); return; }
    if (voteGuard.current.has(reviewId)) return;
    voteGuard.current.add(reviewId);

    const wasVoted = votedIds.has(reviewId);
    // Optimistisch umschalten.
    setVotedIds(prev => {
      const next = new Set(prev);
      wasVoted ? next.delete(reviewId) : next.add(reviewId);
      return next;
    });
    setVoteCounts(prev => ({ ...prev, [reviewId]: Math.max(0, (prev[reviewId] ?? 0) + (wasVoted ? -1 : 1)) }));

    try {
      const res = wasVoted
        ? await removeReviewVoteAction({ reviewId })
        : await addReviewVoteAction({ reviewId });
      if (!res.ok) {
        // Rollback bei Fehler.
        setVotedIds(prev => {
          const next = new Set(prev);
          wasVoted ? next.add(reviewId) : next.delete(reviewId);
          return next;
        });
        setVoteCounts(prev => ({ ...prev, [reviewId]: Math.max(0, (prev[reviewId] ?? 0) + (wasVoted ? 1 : -1)) }));
        toast.error(res.error);
      }
    } finally {
      voteGuard.current.delete(reviewId);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase || !user || !newReview.trim()) return;
    if (newReview.trim().length < 10) {
      toast.error('Review muss mindestens 10 Zeichen lang sein.');
      return;
    }

    if (submittingRef.current) return; // verhindert Doppelklick
    submittingRef.current = true;
    setSubmitting(true);

    try {
      const res = await createReviewAction({
        mediaId: Number(animeId),
        title: mediaTitle,
        type: mediaType,
        posterPath,
        rating,
        content: newReview.trim(),
        isSpoiler,
      });

      if (res.ok) {
        toast.success('Review veröffentlicht!');
        setNewReview('');
        setIsSpoiler(false);
        setRating(8);
        await fetchReviews();
      } else {
        toast.error(res.error);
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  async function handleDelete(reviewId: string) {
    const res = await deleteReviewAction(reviewId);
    if (res.ok) {
      toast.success('Review gelöscht.');
      setReviews(prev => prev.filter(r => r.id !== reviewId));
    } else {
      toast.error(res.error);
    }
  }

  function toggleSpoiler(reviewId: string) {
    setRevealedSpoilers(prev => {
      const next = new Set(prev);
      next.has(reviewId) ? next.delete(reviewId) : next.add(reviewId);
      return next;
    });
  }

  return (
    <section aria-labelledby="reviews">
      <h2 id="reviews" className="font-display text-[28px] leading-none">
        Bewertungen
      </h2>

      {/* FORMULAR */}
      {user ? (
        <form onSubmit={handleSubmit} className="mt-8 space-y-6 rounded-md border border-line bg-elev p-6 md:p-8">
          <fieldset>
            <legend className="text-[15px] font-bold text-fg">Deine Wertung</legend>
            <div className="mt-3 flex flex-wrap gap-2">
              {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((num) => (
                <button
                  key={num}
                  type="button"
                  onClick={() => setRating(num)}
                  aria-pressed={rating === num}
                  aria-label={`${num} von 10`}
                  className={`flex size-10 items-center justify-center rounded-full border text-sm font-bold tabular-nums transition-colors ${
                    rating >= num ? 'border-obi bg-obi text-on-obi' : 'border-line text-faint hover:border-line-strong hover:text-fg'
                  }`}
                >
                  {num}
                </button>
              ))}
            </div>
          </fieldset>

          <div className="relative">
            <label htmlFor="review-text" className="sr-only">
              Deine Bewertung
            </label>
            <textarea
              id="review-text"
              value={newReview}
              onChange={(e) => setNewReview(e.target.value)}
              placeholder="Was hat dir gefallen, was nicht? (mind. 10 Zeichen)"
              maxLength={5000}
              className="h-40 w-full resize-none rounded-md border border-line bg-bg p-4 text-fg placeholder:text-faint focus:border-line-strong focus:outline-none"
            />
            <span className="absolute bottom-3 right-4 text-xs tabular-nums text-faint">{newReview.length}/5000</span>
          </div>

          <div className="flex flex-col items-start justify-between gap-4 md:flex-row md:items-center">
            <label className="flex cursor-pointer items-center gap-2 text-sm font-bold text-muted">
              <input
                type="checkbox"
                checked={isSpoiler}
                onChange={(e) => setIsSpoiler(e.target.checked)}
                className="size-4 accent-[var(--danger)]"
              />
              Enthält Spoiler
            </label>
            <button
              type="submit"
              disabled={submitting || newReview.trim().length < 10}
              className="obi inline-flex h-11 items-center gap-2 rounded-full px-6 text-[15px] font-bold disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting ? <Loader2 size={18} className="animate-spin" aria-hidden /> : <Send size={16} aria-hidden />}
              Bewertung veröffentlichen
            </button>
          </div>
        </form>
      ) : (
        <p className="mt-6 text-muted">
          <Link href="/login" className="font-bold text-fg underline underline-offset-4">
            Melde dich an
          </Link>
          , um eine Bewertung zu schreiben.
        </p>
      )}

      {/* LISTE */}
      <div className="mt-10">
        {loading ? (
          <div className="flex justify-center py-16">
            <Loader2 className="animate-spin text-muted" size={28} aria-label="Bewertungen werden geladen …" />
          </div>
        ) : reviews.length > 0 ? (
          <ul>
            {reviews.map((review) => {
              const isOwn = user?.id === review.user_id;
              const spoilerRevealed = revealedSpoilers.has(review.id);

              return (
                <li key={review.id} className="space-y-4 border-t border-line py-8 first:border-t-0 first:pt-0">
                  <div className="flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                      <span className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-surface-3">
                        {review.profiles?.avatar_url ? (
                          <Image src={review.profiles.avatar_url} alt="" width={40} height={40} unoptimized className="h-full w-full object-cover" />
                        ) : (
                          <User size={18} className="text-faint" aria-hidden />
                        )}
                      </span>
                      <div>
                        <p className="text-[15px] font-bold leading-none text-fg">{review.profiles?.username || 'Anonym'}</p>
                        <p className="mt-1.5 text-xs text-faint">
                          {reviewDate.format(new Date(review.created_at))}
                          {review.updated_at !== review.created_at && ', bearbeitet'}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="obi flex items-center gap-1 rounded-sm px-2.5 py-1 text-sm font-bold tabular-nums">
                        <Star size={13} aria-hidden className="fill-current" />
                        <span className="sr-only">Wertung</span>
                        {review.rating}/10
                      </span>
                      {isOwn && (
                        <button
                          type="button"
                          onClick={() => handleDelete(review.id)}
                          aria-label="Eigene Bewertung löschen"
                          className="flex size-9 items-center justify-center rounded-full text-faint transition-colors hover:bg-danger/10 hover:text-danger"
                        >
                          <Trash2 size={16} aria-hidden />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* SPOILER — kein innerHTML, XSS-sicher */}
                  {review.is_spoiler && !spoilerRevealed ? (
                    <div className="relative">
                      <p aria-hidden className="pointer-events-none select-none leading-relaxed text-muted blur-md">
                        {review.content}
                      </p>
                      <button
                        type="button"
                        onClick={() => toggleSpoiler(review.id)}
                        className="absolute inset-0 flex items-center justify-center"
                      >
                        <span className="inline-flex items-center gap-2 rounded-full bg-danger px-4 py-2 text-sm font-bold text-white">
                          <AlertTriangle size={15} aria-hidden /> Spoiler anzeigen
                        </span>
                      </button>
                    </div>
                  ) : (
                    <p className="max-w-[68ch] whitespace-pre-line leading-relaxed text-muted">{review.content}</p>
                  )}

                  <button
                    type="button"
                    onClick={() => toggleVote(review.id)}
                    disabled={!user}
                    aria-pressed={votedIds.has(review.id)}
                    title={user ? undefined : 'Zum Abstimmen bitte anmelden'}
                    className={`inline-flex h-8 items-center gap-2 rounded-full border px-3.5 text-xs font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
                      votedIds.has(review.id) ? 'border-obi bg-obi text-on-obi' : 'border-line-strong text-muted hover:text-fg'
                    }`}
                  >
                    <ThumbsUp size={13} aria-hidden className={votedIds.has(review.id) ? 'fill-current' : ''} />
                    Hilfreich{voteCounts[review.id] ? ` (${voteCounts[review.id]})` : ''}
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-muted">Noch keine Bewertungen. Schreib die erste.</p>
        )}
      </div>
    </section>
  );
}
