import Link from 'next/link';
import InstallButton from '@/components/InstallButton';

const LINKS: { href: string; label: string }[] = [
  { href: '/discover', label: 'Entdecken' },
  { href: '/community', label: 'Community' },
  { href: '/calendar', label: 'Kalender' },
  { href: '/backgrounds', label: 'Hintergründe' },
  { href: '/faq', label: 'FAQ' },
  { href: '/legal', label: 'Rechtliches & Datenschutz' },
  { href: '/welcome', label: 'Intro ansehen' },
];

export default function Footer() {
  return (
    <footer className="relative z-10 mt-24 border-t border-line">
      <div className="mx-auto grid max-w-[1440px] gap-10 px-4 py-14 md:grid-cols-[1.3fr_1fr_1fr] md:px-8">
        <div>
          <p className="font-display text-[28px] leading-none text-fg">HORIZON</p>
          <p lang="ja" className="mt-1.5 text-sm text-faint">ホライズン</p>
          <p className="mt-5 max-w-xs text-sm leading-relaxed text-muted">
            Dein Logbuch für Anime, Serien & Filme. Daten von TMDB, kostenlos und werbefrei.
          </p>
          <p className="mt-3 text-xs text-faint">vibecoded mit Claude Opus 4.8</p>
        </div>

        <nav aria-label="Fußzeile">
          <h2 className="text-sm font-bold text-fg">Seiten</h2>
          <ul className="mt-4 space-y-2.5">
            {LINKS.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className="text-sm text-muted underline-offset-4 transition-colors hover:text-fg hover:underline">
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <div>
          <h2 className="text-sm font-bold text-fg">Als App</h2>
          <p className="mt-4 max-w-xs text-sm leading-relaxed text-muted">
            HORIZON auf den Startbildschirm legen: eigenes Fenster, schneller Zugriff.
          </p>
          <InstallButton className="mt-4 inline-flex h-10 items-center gap-2 rounded-full border border-line-strong px-5 text-sm font-bold text-fg transition-colors hover:border-obi" />
        </div>
      </div>

      <div className="border-t border-line">
        <p className="mx-auto max-w-[1440px] px-4 py-5 text-xs text-faint md:px-8">
          © {new Date().getFullYear()} HORIZON. Kein offizielles TMDB-Produkt.
        </p>
      </div>
    </footer>
  );
}
