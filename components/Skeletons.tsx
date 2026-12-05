// Loading-Skeletons im Obi-System (Cover-Form statt Karten-Panel). Ersetzen Spinner für ruhigeres Laden.
// Reines Server/Client-neutrales Markup (nur CSS), nutzbar in loading.tsx & Komponenten.

export function SkeletonCard() {
  return (
    <div aria-hidden>
      <div className="aspect-[2/3] w-full rounded-sm bg-surface-2 animate-pulse" />
      <div className="mt-3 h-3.5 w-3/4 rounded-sm bg-surface-2 animate-pulse" />
      <div className="mt-2 h-3 w-1/3 rounded-sm bg-surface-2 animate-pulse" />
    </div>
  );
}

export function SkeletonGrid({ count = 12 }: { count?: number }) {
  return (
    <div className="grid grid-cols-2 gap-x-5 gap-y-9 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
      {Array.from({ length: count }).map((_, i) => (
        <SkeletonCard key={i} />
      ))}
    </div>
  );
}

/** Horizontale Rail aus Skeleton-Karten. */
export function SkeletonRail({ count = 6 }: { count?: number }) {
  return (
    <div className="flex gap-5 overflow-hidden">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="w-[150px] shrink-0">
          <SkeletonCard />
        </div>
      ))}
    </div>
  );
}

export function SkeletonText({ lines = 3, className = '' }: { lines?: number; className?: string }) {
  return (
    <div className={`space-y-2 ${className}`}>
      {Array.from({ length: lines }).map((_, i) => (
        <div
          key={i}
          className="h-3 rounded bg-surface-2 animate-pulse"
          style={{ width: `${90 - i * 12}%` }}
        />
      ))}
    </div>
  );
}

/** Block für Detail-/Profil-Seiten (Header + Textzeilen). */
export function SkeletonBlock() {
  return (
    <div className="space-y-4">
      <div className="h-8 w-1/2 rounded bg-surface-2 animate-pulse" />
      <SkeletonText lines={4} />
    </div>
  );
}

/** Karte im Format von ProfileCard (Community/Follower-Listen). */
export function SkeletonProfileCard() {
  return (
    <div className="glass rounded-2xl p-4 flex items-center gap-4">
      <div className="w-14 h-14 rounded-full bg-surface-2 animate-pulse shrink-0" />
      <div className="min-w-0 flex-1 space-y-2">
        <div className="h-4 w-1/2 rounded bg-surface-2 animate-pulse" />
        <div className="h-3 w-3/4 rounded bg-surface-2 animate-pulse" />
        <div className="h-2.5 w-1/3 rounded bg-surface-2 animate-pulse" />
      </div>
    </div>
  );
}

/** Grid aus Profil-Karten-Skeletons (Community/Follower/Following). */
export function SkeletonProfileGrid({ count = 6 }: { count?: number }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
      {Array.from({ length: count }).map((_, i) => (
        <SkeletonProfileCard key={i} />
      ))}
    </div>
  );
}
