'use client';

import { useState, useEffect, useRef } from 'react';
import Image from 'next/image';
import { MessageSquare, Star, Send, Loader2, User, Trash2, ThumbsUp } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { toast } from '@/lib/toast';
import {
  createReviewAction, deleteReviewAction, addReviewVoteAction, removeReviewVoteAction,
} from '@/lib/actions/reviews';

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
    <section className="space-y-12 container mx-auto">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-primary-500/10 rounded-xl border border-primary-500/20">
            <MessageSquare className="text-primary-500" size={24} />
          </div>
          <h2 className="font-display text-3xl font-bold tracking-tight text-fg">Community Feedback</h2>
        </div>
        <div className="h-px flex-1 bg-gradient-to-r from-line to-transparent ml-8 hidden md:block" />
      </div>

      {/* REVIEW FORM */}
      {user ? (
        <form onSubmit={handleSubmit} className="bg-elev/50 border border-line p-8 md:p-10 rounded-[2.5rem] space-y-8 backdrop-blur-md relative overflow-hidden">
          <div className="absolute top-0 left-0 w-64 h-64 bg-primary-600/5 blur-[100px] pointer-events-none" />

          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 relative z-10">
            <div className="space-y-1">
              <span className="text-xs font-bold text-faint uppercase tracking-widest block">Deine Wertung</span>
              <p className="text-muted font-medium">Wie gefällt dir dieser Titel?</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(num => (
                <button
                  key={num}
                  type="button"
                  onClick={() => setRating(num)}
                  className={`w-10 h-10 rounded-xl font-bold transition-all border flex items-center justify-center ${
                    rating >= num
                      ? 'bg-primary-600 border-primary-500 text-white shadow-lg shadow-primary-500/20'
                      : 'bg-bg border-line text-faint hover:border-line-strong'
                  }`}
                >
                  {num}
                </button>
              ))}
            </div>
          </div>

          <div className="relative z-10">
            <textarea
              value={newReview}
              onChange={e => setNewReview(e.target.value)}
              placeholder="Was denkst du über diesen Anime? (mind. 10 Zeichen)"
              maxLength={5000}
              className="w-full bg-bg/50 border border-line rounded-3xl p-6 text-fg focus:outline-none focus:border-primary-500/50 focus:ring-4 focus:ring-primary-500/5 transition-all h-40 resize-none placeholder:text-faint"
            />
            <span className="absolute bottom-4 right-6 text-xs text-faint">
              {newReview.length}/5000
            </span>
          </div>

          <div className="flex flex-col md:flex-row justify-between items-center gap-4 relative z-10">
            <label className="flex items-center gap-2 cursor-pointer text-muted hover:text-danger transition-colors">
              <input
                type="checkbox"
                checked={isSpoiler}
                onChange={e => setIsSpoiler(e.target.checked)}
                className="w-5 h-5 rounded bg-elev border-line-strong text-danger focus:ring-danger"
              />
              <span className="font-bold text-sm">Enthält Spoiler</span>
            </label>
            <button
              type="submit"
              disabled={submitting || newReview.trim().length < 10}
              className="bg-primary-600 hover:bg-primary-500 text-white font-bold py-4 px-10 rounded-2xl transition-all shadow-xl shadow-primary-500/20 flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {submitting ? <Loader2 size={24} className="animate-spin" /> : <Send size={20} />}
              Feedback abschicken
            </button>
          </div>
        </form>
      ) : (
        <div className="bg-elev/30 border border-line border-dashed p-12 rounded-[2.5rem] text-center">
          <p className="text-muted font-medium text-lg">Logge dich ein, um deine Meinung zu teilen!</p>
        </div>
      )}

      {/* REVIEWS LIST */}
      <div className="space-y-6">
        {loading ? (
          <div className="flex justify-center py-20">
            <Loader2 className="animate-spin text-primary-500" size={48} />
          </div>
        ) : reviews.length > 0 ? (
          <div className="grid gap-6">
            {reviews.map(review => {
              const isOwn = user?.id === review.user_id;
              const spoilerRevealed = revealedSpoilers.has(review.id);

              return (
                <div key={review.id} className="bg-elev/40 border border-line p-8 rounded-[2rem] space-y-6 hover:border-line-strong transition-colors">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-4">
                      <div className="w-12 h-12 bg-surface-3 rounded-2xl flex items-center justify-center border border-line-strong overflow-hidden">
                        {review.profiles?.avatar_url ? (
                          <Image src={review.profiles.avatar_url} alt="" width={48} height={48} unoptimized className="w-full h-full object-cover" />
                        ) : (
                          <User size={24} className="text-faint" />
                        )}
                      </div>
                      <div>
                        <h4 className="font-bold text-fg text-lg leading-none">
                          {review.profiles?.username || 'Anonymer User'}
                        </h4>
                        <p className="text-[10px] font-bold text-faint uppercase tracking-widest mt-1.5">
                          {new Date(review.created_at).toLocaleDateString('de-DE')}
                          {review.updated_at !== review.created_at && ' · bearbeitet'}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      <div className="bg-primary-500/10 border border-primary-500/20 px-4 py-2 rounded-xl text-primary-400 font-bold flex items-center gap-2">
                        <Star size={16} className="fill-primary-500" />
                        {review.rating}/10
                      </div>
                      {isOwn && (
                        <button
                          onClick={() => handleDelete(review.id)}
                          className="p-2 text-faint hover:text-danger hover:bg-danger/10 rounded-xl transition-all"
                          title="Review löschen"
                        >
                          <Trash2 size={16} />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* SPOILER HANDLING — kein innerHTML, XSS-sicher */}
                  {review.is_spoiler && !spoilerRevealed ? (
                    <div className="relative">
                      <p className="text-muted font-medium leading-relaxed italic blur-md select-none pointer-events-none">
                        {review.content}
                      </p>
                      <button
                        onClick={() => toggleSpoiler(review.id)}
                        className="absolute inset-0 flex items-center justify-center"
                      >
                        <span className="bg-danger/90 text-white font-bold px-4 py-2 rounded-xl text-sm backdrop-blur-sm">
                          ⚠ Spoiler anzeigen
                        </span>
                      </button>
                    </div>
                  ) : (
                    <p className="text-muted font-medium leading-relaxed italic">
                      &ldquo;{review.content}&rdquo;
                    </p>
                  )}

                  {/* HILFREICH-VOTING */}
                  <button
                    onClick={() => toggleVote(review.id)}
                    disabled={!user}
                    title={user ? undefined : 'Bitte zuerst einloggen'}
                    className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-bold border transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
                      votedIds.has(review.id)
                        ? 'bg-primary-600 border-primary-500 text-white'
                        : 'bg-surface-3 border-line-strong text-muted hover:text-fg hover:border-primary-500/50'
                    }`}
                  >
                    <ThumbsUp size={13} className={votedIds.has(review.id) ? 'fill-white' : ''} />
                    Hilfreich{voteCounts[review.id] ? ` (${voteCounts[review.id]})` : ''}
                  </button>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="text-center py-20 opacity-40 italic font-medium text-faint">
            Noch keine Reviews vorhanden. Sei der Erste!
          </div>
        )}
      </div>
    </section>
  );
}
