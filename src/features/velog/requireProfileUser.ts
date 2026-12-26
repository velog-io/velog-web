import { notFound } from '@tanstack/react-router';
import { getUserFollowInfo } from '@/lib/graphql/v3';

export async function requireProfileUser(username: string, cookie?: string) {
  const user = await getUserFollowInfo(username, cookie);
  if (user === null) throw notFound();
  return user;
}
