import DiscoverExplorer from "@/components/DiscoverExplorer";
import { pageMetadata } from '@/lib/seo';

export const metadata = pageMetadata({
  title: 'Entdecken',
  description: 'Filtere Anime nach Genre, Jahr und Bewertung.',
  path: '/discover' });

export default function DiscoverPage() {
  return (
    <div className="container mx-auto px-4 py-10 space-y-8 min-h-screen">
      <div className="space-y-3">
        <h1 className="font-display text-[clamp(2.25rem,5vw,3.5rem)] leading-none">
          Entdecken
        </h1>
        <p className="text-muted text-lg">Filtere nach Genre, Jahr und Sortierung.</p>
      </div>

      <DiscoverExplorer />
    </div>
  );
}
