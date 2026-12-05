import { SkeletonText } from '@/components/Skeletons';

// Gleiche Silhouette wie die Detailseite: Cover + Obi, darunter Text.
export default function Loading() {
  return (
    <div aria-hidden className="mx-auto max-w-[1376px]">
      <div className="h-5 w-32 animate-pulse rounded-sm bg-surface-2" />
      <div className="relative mt-6 lg:h-[500px]">
        <div className="mx-auto aspect-[2/3] w-[60%] max-w-[280px] animate-pulse rounded-sm bg-surface-2 lg:absolute lg:left-0 lg:top-0 lg:mx-0 lg:w-[280px] lg:max-w-none" />
        <div className="relative -mx-4 -mt-16 h-32 bg-obi/25 md:-mx-8 lg:absolute lg:inset-x-0 lg:top-[244px] lg:mx-0 lg:-ml-8 lg:mt-0 lg:h-[150px]" />
      </div>
      <SkeletonText lines={4} className="mt-16 max-w-2xl" />
    </div>
  );
}
