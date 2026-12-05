import { redirect } from 'next/navigation';
import { pageMetadata } from '@/lib/seo';
import { createClient } from '@/lib/supabase/server';
import RecommendationsClient from '@/components/RecommendationsClient';

export const metadata = pageMetadata({
  title: 'Empfehlungen',
  description: 'Personalisierte Anime- und Film-Empfehlungen auf Basis deiner Watchlist.',
  path: '/recommendations',
  noindex: true,
});

export default async function RecommendationsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  return <RecommendationsClient />;
}
