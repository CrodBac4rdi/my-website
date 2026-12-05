"use client";

import { LogIn, LogOut, Search, Menu, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { usePathname, useRouter } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import ThemeToggle from "./ThemeToggle";
import LanguageToggle from "./LanguageToggle";
import { useI18n } from "@/lib/i18n";
import HeaderGenreFilter from "./HeaderGenreFilter";
import NotificationBell from "./NotificationBell";
import CommandPalette from "./CommandPalette";

function openCommandPalette() {
  window.dispatchEvent(new Event("open-command-palette"));
}

type NavItem = { href: string; label: string; auth?: boolean };

export default function Header() {
  const [user, setUser] = useState<User | null>(null);
  // Menü gehört zu der Route, auf der es geöffnet wurde → schließt sich beim Seitenwechsel von selbst.
  const pathname = usePathname();
  const [menuOpenOn, setMenuOpenOn] = useState<string | null>(null);
  const isMobileMenuOpen = menuOpenOn === pathname;
  const router = useRouter();
  const { t } = useI18n();

  useEffect(() => {
    if (!supabase) return;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
    });
    return () => subscription.unsubscribe();
  }, []);

  const handleLogout = async () => {
    if (!supabase) return;
    await supabase.auth.signOut();
    router.push("/");
  };

  const items: NavItem[] = [
    { href: "/", label: t("nav.home") },
    { href: "/discover", label: "Entdecken" },
    { href: "/calendar", label: "Kalender" },
    { href: "/watchlist", label: t("nav.watchlist"), auth: true },
    { href: "/feed", label: "Feed", auth: true },
    { href: "/recommendations", label: "Für dich", auth: true },
  ].filter((i) => !i.auth || user);

  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname?.startsWith(href));
  const initial = (user?.email ?? "?").charAt(0).toUpperCase();

  return (
    <header className="sticky top-0 z-50 w-full border-b border-line bg-bg/95">
      <nav aria-label="Hauptnavigation" className="mx-auto flex h-16 max-w-[1440px] items-center gap-6 px-4 md:px-8">
        <Link href="/" aria-label="HORIZON – Startseite" className="font-display text-[21px] leading-none text-fg">
          HORIZON
        </Link>

        <ul className="hidden items-center gap-6 lg:flex">
          {items.map((item) => (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={isActive(item.href) ? "page" : undefined}
                className={`text-[15px] font-medium underline-offset-[10px] decoration-2 decoration-obi transition-colors ${
                  isActive(item.href) ? "text-fg underline" : "text-muted hover:text-fg hover:underline hover:decoration-line-strong"
                }`}
              >
                {item.label}
              </Link>
            </li>
          ))}
        </ul>

        <div className="ml-auto flex items-center gap-2">
          <button
            type="button"
            onClick={openCommandPalette}
            aria-label="Suche öffnen"
            aria-keyshortcuts="Meta+K Control+K"
            className="flex h-9 items-center gap-2 rounded-full border border-line px-3 text-sm text-muted transition-colors hover:border-line-strong hover:text-fg lg:w-56"
          >
            <Search size={16} aria-hidden />
            <span className="hidden lg:inline">Anime suchen …</span>
            <kbd aria-hidden className="ml-auto hidden text-xs lg:inline">⌘ K</kbd>
          </button>

          <div className="hidden items-center gap-2 lg:flex">
            <HeaderGenreFilter />
            <LanguageToggle />
            <ThemeToggle />
          </div>

          {user ? (
            <div className="hidden items-center gap-2 lg:flex">
              <NotificationBell />
              <Link
                href="/profile"
                aria-label="Mein Profil"
                title={user.email ?? undefined}
                className="flex size-9 items-center justify-center rounded-full bg-surface-3 text-sm font-bold text-fg transition-colors hover:bg-obi hover:text-on-obi"
              >
                {initial}
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                aria-label="Abmelden"
                className="flex size-9 items-center justify-center rounded-full border border-line text-muted transition-colors hover:border-danger hover:text-danger"
              >
                <LogOut size={16} aria-hidden />
              </button>
            </div>
          ) : (
            <Link
              href="/login"
              className="hidden h-9 items-center gap-2 rounded-full bg-fg px-4 text-sm font-bold text-bg transition-opacity hover:opacity-90 lg:flex"
            >
              <LogIn size={16} aria-hidden />
              {t("nav.login")}
            </Link>
          )}

          <button
            type="button"
            onClick={() => setMenuOpenOn(isMobileMenuOpen ? null : pathname)}
            aria-label={isMobileMenuOpen ? "Menü schließen" : "Menü öffnen"}
            aria-expanded={isMobileMenuOpen}
            aria-controls="mobile-menu"
            className="flex size-9 items-center justify-center rounded-full border border-line text-fg lg:hidden"
          >
            {isMobileMenuOpen ? <X size={18} aria-hidden /> : <Menu size={18} aria-hidden />}
          </button>
        </div>
      </nav>

      {isMobileMenuOpen && (
        <div id="mobile-menu" className="border-t border-line bg-elev lg:hidden">
          <ul className="mx-auto max-w-[1440px] px-4 py-3">
            {[...items, { href: "/search", label: t("nav.search") }, { href: "/community", label: "Community" }, { href: "/backgrounds", label: "Hintergründe" }, { href: "/faq", label: "FAQ" }, { href: "/legal", label: "Rechtliches" }].map((item) => (
              <li key={item.href} className="border-b border-line last:border-b-0">
                <Link
                  href={item.href}
                  aria-current={isActive(item.href) ? "page" : undefined}
                  className={`flex items-center justify-between py-3.5 text-lg ${isActive(item.href) ? "font-bold text-fg" : "text-muted"}`}
                >
                  {item.label}
                  {isActive(item.href) && <span aria-hidden className="h-2 w-6 rounded-full bg-obi" />}
                </Link>
              </li>
            ))}
          </ul>
          <div className="mx-auto flex max-w-[1440px] flex-wrap items-center gap-2 border-t border-line px-4 py-4">
            <HeaderGenreFilter />
            <LanguageToggle />
            <ThemeToggle />
            {user ? (
              <>
                <NotificationBell />
                <Link href="/profile" className="ml-auto flex h-9 items-center rounded-full bg-surface-3 px-4 text-sm font-bold">
                  Mein Profil
                </Link>
                <button
                  type="button"
                  onClick={handleLogout}
                  aria-label="Abmelden"
                  className="flex size-9 items-center justify-center rounded-full border border-line text-danger"
                >
                  <LogOut size={16} aria-hidden />
                </button>
              </>
            ) : (
              <Link href="/login" className="ml-auto flex h-9 items-center gap-2 rounded-full bg-fg px-4 text-sm font-bold text-bg">
                <LogIn size={16} aria-hidden />
                {t("nav.login")}
              </Link>
            )}
          </div>
        </div>
      )}

      <CommandPalette authed={!!user} />
    </header>
  );
}
