'use client';

import { useBackground } from "./BackgroundProvider";
import { Image as ImageIcon } from "lucide-react";

export default function SetBackgroundButton({ backdropUrl }: { backdropUrl: string }) {
  const { backgroundUrl, setBackgroundUrl } = useBackground();
  
  const isActive = backgroundUrl === backdropUrl;

  const handleToggle = () => {
    if (isActive) {
      setBackgroundUrl(null);
    } else {
      setBackgroundUrl(backdropUrl);
    }
  };

  return (
    <button
      type="button"
      onClick={handleToggle}
      aria-pressed={isActive}
      className={`flex h-12 w-full items-center justify-center gap-2 rounded-full border px-6 text-[15px] font-bold transition-colors ${
        isActive ? 'border-obi text-fg hover:border-danger hover:text-danger' : 'border-line-strong text-muted hover:border-fg hover:text-fg'
      }`}
    >
      <ImageIcon size={18} aria-hidden />
      {isActive ? 'Hintergrund entfernen' : 'Als Hintergrund nutzen'}
    </button>
  );
}
