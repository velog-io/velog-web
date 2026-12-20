import { profileHead } from '@/lib/seo/pages';
import { createFileRoute, notFound, redirect } from '@tanstack/react-router';

export const Route = createFileRoute('/$username/')({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const username = params.username ?? '';
        if (username.startsWith('@') && username.length > 1) {
          return new Response(null, {
            status: 302,
            headers: {
              Location: `/${username}/posts`,
            },
          });
        }
        return new Response('Not Found', { status: 404 });
      },
    },
  },
  beforeLoad: ({ params }) => {
    if (params.username.startsWith('@') && params.username.length > 1) {
      throw redirect({ to: '/$username/posts', params: { username: params.username } });
    }
    throw notFound();
  },
  head: ({ params }) =>
    profileHead('posts', { username: params.username.replace(/^@/, '') }),
  component: () => null,
});
