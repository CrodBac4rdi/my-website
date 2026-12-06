import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import WelcomeExperience from '@/components/welcome/WelcomeExperience';

// Prototyp: lokal und auf Vercel-Previews sichtbar, in Produktion 404.
export const metadata: Metadata = { title: 'Willkommen', robots: { index: false, follow: false } };

export default function WelcomePrototypePage() {
  if (process.env.VERCEL_ENV === 'production') notFound();
  return (
    <>
      {/* Globale Kopf-/Fußzeile ausblenden: der Welcome-Screen ist eine eigene Bühne. */}
      <style>{`header.sticky, body > footer, body footer { display: none !important; }`}</style>
      <WelcomeExperience href="/" />
    </>
  );
}
