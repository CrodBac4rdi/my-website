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
    title: `Follower von ${username}`,
    path: `/u/${encodeURIComponent(username)}/followers`,
    noindex: true,
  });
}

export default async function FollowersPage({ params }: { params: Promise<{ username: string }> }) {
  const { username } = await params;
  return <FollowListView username={username} mode="followers" />;
}
