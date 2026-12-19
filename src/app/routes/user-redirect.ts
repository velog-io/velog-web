import { redirect } from 'react-router';
import type { Route } from './+types/user-redirect';

export function loader({ params }: Route.LoaderArgs) {
  const username = params.username ?? '';
  if (username.startsWith('@')) {
    return redirect(`/${username}/posts`, 302);
  }
  throw new Response('Not Found', { status: 404 });
}
