import AnimeCard from "./AnimeCard";
import { Sparkles } from "lucide-react";

// Die Detailseite lädt TMDB-Empfehlungen bereits mit (append_to_response) → kein zweiter
// Client-Fetch mit API-Key und kein fest verdrahtetes 'tv' mehr (Filme bekamen Serien-Vorschläge).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export default function Recommendations({ items }: { items: any[] }) {
  const recommendations = items
    .filter((item, i, self) => self.findIndex((x) => x.id === item.id) === i)
    .slice(0, 6);

  if (recommendations.length === 0) return null;

  return (
    <section className="space-y-8 container mx-auto">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-primary-500/10 rounded-xl border border-primary-500/20">
            <Sparkles className="text-primary-400" size={24} />
          </div>
          <h2 className="font-display text-3xl font-bold tracking-tight">Vorschläge</h2>
        </div>
        <div className="h-px flex-1 bg-gradient-to-r from-line to-transparent ml-8 hidden md:block"></div>
      </div>
      
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-6">
        {recommendations.map((media, index) => (
          <AnimeCard key={media.id} media={media} index={index} />
        ))}
      </div>
    </section>
  );
}