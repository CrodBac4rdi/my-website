import type { Metadata } from 'next';
import { createClient } from '@/lib/supabase/server';
import { pageMetadata } from '@/lib/seo';

// page.tsx ist eine Client Component; Titel/Share-Preview der Liste kommen von hier.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const path = `/lists/${encodeURIComponent(id)}`;
  const supabase = await createClient();
  const { data } = await supabase
    .from('custom_lists')
    .select('name, description, is_public')
    .eq('id', id)
    .maybeSingle();

  if (!data?.is_public) return pageMetadata({ title: 'Liste', path, noindex: true });

  return pageMetadata({
    title: data.name,
    description: data.description || `Anime-Liste „${data.name}“ auf HORIZON.`,
    path,
  });
}

export default function ListLayout({ children }: { children: React.ReactNode }) {
  return children;
}
