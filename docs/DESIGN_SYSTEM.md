# HORIZON — Design System „Obi" v2

Anime wie Bände im Regal. Tinte als Grund, Papier als Schrift, und als einzige Signalfarbe
die gelbe **Obi**-Banderole: das Papierband um japanische Blu-rays und Mangas, das Titel und
Werbezeile trägt. Ersetzt „Cinematic Dark Glass" (Glas, Blur, blauer Glow), das laut den
Design-Skills `impeccable`/`frontend-design` genau dem KI-Standardlook entsprach.

Warum dunkel: HORIZON wird abends genutzt, auf dem Sofa neben dem Fernseher. `.light` ist die
Papier-Variante derselben Welt, kein eigenes Design.

## Tokens (`app/globals.css`)

| Token | Dark (Tinte) | Light (Papier) | Utility |
|---|---|---|---|
| `--bg` | `#10111d` | `#efe9dc` | `bg-bg` |
| `--bg-elev` | `#181a2a` | `#fbf8f1` | `bg-elev`, `.glass` (feste Fläche, kein Blur) |
| `--surface-1/2/3` | Papier 4/7/12 % | Tinte 4/7/12 % | `bg-surface-1…3` |
| `--border(-strong)` | Papier 12/24 % | Tinte 14/26 % | `border-line(-strong)` |
| `--text-1/2/3` | `#f3ede1` / `#b9b4c4` / `#8f8aa0` | `#10111d` / `#46435a` / `#5f5b72` | `text-fg/muted/faint` (faint ≥ 5:1) |
| `--obi` + `--on-obi` | `#ffd23f` + Tinte | gleich | `.obi`, `bg-obi text-on-obi` |
| `--primary-400` | Gelb | Ocker `#7d5800` | Akzent als Text/Icon |
| `--primary-500/600` | Gelb | Gelb | Akzent als Fläche → **immer `text-on-obi`** |
| `--danger` | Shu-Rot `#f0583a` | `#c43c22` | Fehler, 新-Stempel |
| `--spine-1…5` | gedämpfte Rückenfarben | dunklere Varianten | `bg-spine-1…5` |

Radien sind klein wie bei gedruckten Dingen (`rounded-sm` = 3 px für Cover, bis 16 px);
Pillen (`rounded-full`) nur für kleine Bedienelemente. Tiefe immer mit Versatz und weicher
Unschärfe (`shadow-card/pop`); `shadow-glow` ist absichtlich nur noch ein normaler Schatten.

## Schrift

- `font-display`: **Dela Gothic One**, nur ein Schnitt (`font-synthesis: none`). Seitentitel
  `text-[clamp(2.25rem,5vw,3.5rem)] leading-none`, Abschnitte `text-[28px]`.
- `font-sans` (Default): **Zen Kaku Gothic New** 400/500/700.
- `.tategaki`: senkrechte japanische Originaltitel in System-Mincho (kein Download).
- **Nur lateinische Font-Dateien** (`app/fonts/*-latin.woff2` über `next/font/local`, zusammen ~43 KB). Nicht auf `next/font/google` zurückwechseln: Bei diesen japanischen Schriften lieferte das ~120 Zeichenblöcke pro Schnitt aus, japanische Titel zogen 240 Requests / 2,8 MB nach. Japanische Zeichen nutzen die System-Gothic bzw. -Mincho.
- Zahlen mit `tabular-nums`, Bewertungen im deutschen Format (`Intl.NumberFormat('de-DE')` → „8,7").

## Bausteine

- **Obi** (`.obi`): Hero und Detailseite, quer über das Cover, trägt Titel + erste Zeile der Beschreibung.
- **Regal** (`components/Hero.tsx`): Trend-Titel als Buchrücken mit senkrechtem Originaltitel;
  Klick zieht den Band nach vorn, der Obi läuft auf dem aktiven Rücken weiter.
- **Band** (`components/AnimeCard.tsx`): Cover statt Karten-Panel, Mini-Obi mit Jahr + Bewertung,
  Titel darunter, ganze Karte ist ein Link (Stretched Link).
- **新-Stempel**: neue Folgen (Detailseite), wie in japanischen TV-Zeitschriften.

## Bewegung

Ein inszenierter Moment: Beim Bandwechsel schiebt sich der Obi neu über das Cover
(`animate-obi-in`, nicht beim ersten Laden, damit das LCP nicht wartet). Sonst nur Reaktionen auf
Hover/Fokus. `prefers-reduced-motion` schaltet alles ab.

## Nicht verwenden

Eyebrow-Labels über Überschriften · Großbuchstaben-Labels mit Sperrung · Glas/Blur als Deko ·
farbige Glow-Schatten und unscharfe Leuchtflecken · Icon-Kacheln vor Überschriften ·
Einblend-Animation auf jeder Karte · Verlaufstext · `text-white` auf Gelb.
