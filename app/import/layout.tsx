import { pageMetadata } from '@/lib/seo';

// page.tsx ist eine Client Component und kann selbst kein metadata exportieren.
export const metadata = pageMetadata({
  title: 'Import',
  description: 'Importiere deine Anime-Liste nach HORIZON.',
  path: '/import',
  noindex: true,
});

export default function ImportLayout({ children }: { children: React.ReactNode }) {
  return children;
}
