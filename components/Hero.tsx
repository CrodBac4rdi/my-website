"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { Star } from "lucide-react";
import { getImageUrl } from "@/lib/tmdb-image";
import WatchlistButton from "@/components/WatchListButton";

type Highlight = {
  id: number;
  name?: string;
  original_name?: string;
  overview?: string;
  poster_path: string | null;
  backdrop_path: string | null;
  vote_average?: number;
  first_air_date?: string;
};

const SPINES = ["bg-spine-1", "bg-spine-2", "bg-spine-3", "bg-spine-4", "bg-spine-5"];
const JAPANESE = /[぀-ヿ㐀-鿿]/;
const ratingFormat = new Intl.NumberFormat("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

// Originaltitel senkrecht auf dem Buchrücken – nur echte japanische Titel, die auf den Rücken passen.
function spineTitle(item: Highlight) {
  const jp = item.original_name?.trim();
  return jp && jp !== item.name && JAPANESE.test(jp) && jp.length <= 11 ? jp : null;
}

// Werbezeile auf der Banderole: der erste Satz der Beschreibung.
function catchLine(item: Highlight, max = 120) {
  const first = (item.overview ?? "").split(/(?<=[.!?])\s/)[0] ?? "";
  return first.length > max ? `${first.slice(0, max).replace(/\s+\S*$/, "")} …` : first;
}

export default function Hero({ highlights = [] }: { highlights?: Highlight[] }) {
  const items = highlights.filter((h) => h.poster_path).slice(0, 5);
  const [active, setActive] = useState(0);
  // Der Obi schiebt sich nur beim Bandwechsel neu ein, nicht beim ersten Laden (LCP).
  const [switched, setSwitched] = useState(false);

  if (items.length === 0) {
    return <div aria-hidden className="h-[560px] rounded-sm bg-surface-1 animate-pulse" />;
  }

  const f = items[active];
  const title = f.name || f.original_name || "";
  const year = (f.first_air_date ?? "").slice(0, 4);

  const select = (i: number) => {
    if (i === active) return;
    setActive(i);
    setSwitched(true);
  };

  return (
    <section aria-label="Gerade beliebt" className="relative isolate pt-2 lg:h-[540px] lg:pt-0">
      {/* Szenenbild des aktuellen Bands, gedämpft hinter dem Regal */}
      <div aria-hidden className="absolute inset-x-0 -top-8 -z-10 hidden h-[520px] overflow-hidden lg:block">
        {f.backdrop_path && (
          <Image
            key={f.backdrop_path}
            src={getImageUrl(f.backdrop_path, "w1280")}
            alt=""
            fill
            sizes="100vw"
            className="object-cover opacity-30"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-b from-bg/70 via-bg/20 to-bg" />
        <div className="absolute inset-0 bg-gradient-to-r from-bg via-transparent to-bg" />
      </div>

      <div className="relative lg:h-full">
        {/* Cover */}
        <div className="relative mx-auto w-[60%] max-w-[280px] lg:absolute lg:left-0 lg:top-0 lg:mx-0 lg:w-[300px] lg:max-w-none">
          <div className="relative aspect-[2/3] overflow-hidden rounded-sm bg-elev shadow-pop">
            <Image
              key={f.id}
              src={getImageUrl(f.poster_path, "w780")}
              alt={`Cover: ${title}`}
              fill
              sizes="(min-width: 1024px) 300px, 60vw"
              loading="eager"
              fetchPriority={active === 0 ? "high" : undefined}
              className="object-cover"
            />
          </div>
        </div>

        {/* Obi: läuft quer über das Cover und trägt Titel + Werbezeile */}
        <div className="relative -mx-4 -mt-20 md:-mx-8 lg:absolute lg:left-0 lg:right-[360px] lg:top-[262px] lg:mx-0 lg:mt-0 lg:-ml-8">
          <div
            key={switched ? f.id : "initial"}
            className={`obi px-4 py-5 md:px-8 lg:min-h-[150px] lg:py-6 lg:pl-[364px] lg:pr-8 ${switched ? "animate-obi-in" : ""}`}
          >
            <h1 className="font-display text-[clamp(2rem,4.2vw,3.5rem)] leading-[0.95]">{title}</h1>
            {f.overview && <p className="mt-2 max-w-[60ch] text-[15px] font-bold leading-snug md:text-base">{catchLine(f)}</p>}
          </div>
        </div>

        {/* Unter dem Obi: Daten + Aktionen */}
        <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-4 lg:absolute lg:left-[332px] lg:top-[464px] lg:mt-0">
          {!!f.vote_average && f.vote_average > 0 && (
            <span className="flex items-center gap-1.5 text-[15px] tabular-nums">
              <Star size={15} aria-hidden className="fill-gold text-gold" />
              <span className="sr-only">TMDB-Bewertung</span>
              {ratingFormat.format(f.vote_average)}
            </span>
          )}
          {year && <span className="text-[15px] tabular-nums text-muted">{year}</span>}
          <Link
            href={`/media/${f.id}?type=tv`}
            className="flex h-11 items-center rounded-full bg-fg px-6 text-[15px] font-bold text-bg transition-opacity hover:opacity-90"
          >
            Details ansehen
          </Link>
          <WatchlistButton key={f.id} anime={{ ...f, media_type: "tv" }} variant="pill" />
        </div>

        {/* Regal: die Trend-Titel als Buchrücken — ein Klick zieht den Band nach vorn */}
        <ol aria-label="Titel im Regal" className="-mx-4 mt-10 flex gap-2 overflow-x-auto px-4 pb-4 pt-3 scrollbar-hide md:-mx-8 md:px-8 lg:absolute lg:right-0 lg:top-0 lg:mx-0 lg:mt-0 lg:overflow-visible lg:p-0">
          {items.map((h, i) => {
            const isActive = i === active;
            const jp = spineTitle(h);
            return (
              <li key={h.id} className="shrink-0">
                <button
                  type="button"
                  onClick={() => select(i)}
                  aria-pressed={isActive}
                  className={`relative flex h-[230px] w-[52px] flex-col items-center overflow-hidden rounded-sm py-3 text-[#f3ede1] shadow-[inset_-6px_0_10px_-6px_rgba(0,0,0,.6),0_12px_24px_-12px_rgba(0,0,0,.7)] transition-transform duration-300 lg:h-[440px] lg:w-[60px] ${SPINES[i % SPINES.length]} ${
                    isActive ? "-translate-y-3" : "hover:-translate-y-1.5"
                  }`}
                >
                  <span className="text-xs font-bold tabular-nums opacity-70">{i + 1}</span>
                  <span
                    lang={jp ? "ja" : undefined}
                    className={`mt-3 flex-1 overflow-hidden whitespace-nowrap text-[15px] leading-none lg:max-h-[196px] lg:flex-none lg:text-[17px] ${jp ? "tategaki" : "font-bold [writing-mode:vertical-rl]"}`}
                  >
                    {jp ?? h.name}
                  </span>
                  {jp && <span className="sr-only">{h.name}</span>}
                  {/* der Obi des aktiven Bands läuft auf seinem Rücken weiter */}
                  <span
                    aria-hidden
                    className={`absolute inset-x-0 hidden lg:block ${isActive ? "obi" : "bg-white/5"}`}
                    style={{ top: 262, height: 150 }}
                  />
                  {!!h.vote_average && (
                    <span className={`relative mt-2 text-[11px] tabular-nums lg:mt-auto ${isActive ? "lg:text-on-obi" : "opacity-70"}`}>
                      {ratingFormat.format(h.vote_average)}
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
