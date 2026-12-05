import { SkeletonRail } from '@/components/Skeletons';

// Gleiche Silhouette wie die Startseite: Cover + Obi, darunter eine Reihe Bände.
export default function Loading() {
  return (
    <div aria-hidden className="mx-auto max-w-[1376px] space-y-20 pt-2 md:space-y-28 md:pt-6">
      <div className="relative lg:h-[540px]">
        <div className="mx-auto aspect-[2/3] w-[60%] max-w-[280px] animate-pulse rounded-sm bg-surface-2 lg:absolute lg:left-0 lg:top-0 lg:mx-0 lg:w-[300px] lg:max-w-none" />
        <div className="relative -mx-4 -mt-20 h-32 bg-obi/25 md:-mx-8 lg:absolute lg:left-0 lg:right-[360px] lg:top-[262px] lg:mx-0 lg:-ml-8 lg:mt-0 lg:h-[150px]" />
      </div>
      <div>
        <div className="h-8 w-64 animate-pulse rounded-sm bg-surface-2" />
        <div className="mt-8">
          <SkeletonRail count={8} />
        </div>
      </div>
    </div>
  );
}
