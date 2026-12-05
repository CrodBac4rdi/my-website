import AnimeCard from "./AnimeCard";

// Die Detailseite lädt TMDB-Empfehlungen bereits mit (append_to_response) → kein zweiter
// Client-Fetch mit API-Key und kein fest verdrahtetes 'tv' mehr (Filme bekamen Serien-Vorschläge).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export default function Recommendations({ items }: { items: any[] }) {
  const recommendations = items
    .filter((item, i, self) => self.findIndex((x) => x.id === item.id) === i)
    .slice(0, 6);

  if (recommendations.length === 0) return null;

  return (
    <section aria-labelledby="similar">
      <h2 id="similar" className="font-display text-[28px] leading-none">
        Ähnliche Titel
      </h2>
      <ul className="mt-8 grid grid-cols-2 gap-x-5 gap-y-9 sm:grid-cols-3 lg:grid-cols-6">
        {recommendations.map((media, index) => (
          <li key={media.id}>
            <AnimeCard media={media} index={index} sizes="(min-width: 1024px) 200px, (min-width: 640px) 30vw, 45vw" />
          </li>
        ))}
      </ul>
    </section>
  );
}