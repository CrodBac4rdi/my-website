import type { Metadata } from 'next';
import { pageMetadata } from '@/lib/seo';
import FollowListView from '@/components/FollowListView';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ username: string }>;
}): Promise<Metadata> {
  const { username } = await params;
  return pageMetadata({
    title: `${username} folgt`,
    path: `/u/${encodeURIComponent(username)}/following`,
    noindex: true,
  });
}

export default async function FollowingPage({ params }: { params: Promise<{ username: string }> }) {
  const { username } = await params;
  return <FollowListView username={username} mode="following" />;
}
