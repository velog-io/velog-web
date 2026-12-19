import { createFileRoute, notFound } from '@tanstack/react-router';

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
  loader: () => {
    throw notFound();
  },
  component: () => null,
});
