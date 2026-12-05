import { pageMetadata } from '@/lib/seo';

// page.tsx ist eine Client Component und kann selbst kein metadata exportieren.
export const metadata = pageMetadata({
  title: 'Anmelden',
  description: 'Melde dich bei HORIZON an, um Watchlist, Listen und Reviews zu nutzen.',
  path: '/login',
  noindex: true,
});

export default function LoginLayout({ children }: { children: React.ReactNode }) {
  return children;
}
