'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import Image from 'next/image';
import { getImageUrl, isTmdbImage } from '@/lib/tmdb-image';

type BackgroundContextType = {
  backgroundUrl: string | null;
  setBackgroundUrl: (url: string | null) => void;
};

const BackgroundContext = createContext<BackgroundContextType>({
  backgroundUrl: null,
  setBackgroundUrl: () => {},
});

export const useBackground = () => useContext(BackgroundContext);

export function BackgroundProvider({ children }: { children: React.ReactNode }) {
  const [backgroundUrl, setBackgroundUrlState] = useState<string | null>(null);
  const pathname = usePathname();

  useEffect(() => {
    // Load from localStorage on mount
    const savedBg = localStorage.getItem('horizon_bg_url');
    if (savedBg) {
      setBackgroundUrlState(savedBg);
    }
  }, []);

  const setBackgroundUrl = (url: string | null) => {
    setBackgroundUrlState(url);
    if (url) {
      localStorage.setItem('horizon_bg_url', url);
    } else {
      localStorage.removeItem('horizon_bg_url');
    }
  };

  // Do not render global background on media detail pages
  const isDetailPage = pathname?.startsWith('/media/');
  const shouldRenderBackground = !isDetailPage;

  return (
    <BackgroundContext.Provider value={{ backgroundUrl, setBackgroundUrl }}>
      {/* GLOBAL DYNAMIC BACKGROUND */}
      <div className="fixed inset-0 z-[-2] pointer-events-none bg-bg overflow-hidden">
        {shouldRenderBackground && backgroundUrl ? (
          <>
            {/* Gespeichert wird die original-URL; gerendert reicht w1280 (statt mehrerer MB auf jeder Seite). */}
            <Image
              src={getImageUrl(backgroundUrl, 'w1280')}
              alt=""
              fill
              sizes="100vw"
              unoptimized={!isTmdbImage(backgroundUrl)}
              className="object-cover opacity-25 transition-opacity duration-1000"
            />
            {/* Soft gradient to blend with content */}
            <div className="absolute inset-0 bg-gradient-to-b from-transparent via-bg/60 to-bg/95"></div>
          </>
        ) : null}
      </div>
      {children}
    </BackgroundContext.Provider>
  );
}
