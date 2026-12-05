'use client';

import { useI18n } from '@/lib/i18n';

export default function LanguageToggle() {
  const { language, setLanguage } = useI18n();

  return (
    <button
      onClick={() => setLanguage(language === 'de' ? 'en' : 'de')}
      aria-label={`Sprache ${language.toUpperCase()} – wechseln zu ${language === 'de' ? 'EN' : 'DE'}`}
      className="flex size-9 items-center justify-center rounded-full border border-line text-muted transition-colors hover:border-line-strong hover:text-fg text-xs font-bold uppercase"
    >
      {language}
    </button>
  );
}
