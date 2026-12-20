import { createFileRoute, redirect } from '@tanstack/react-router';

export const Route = createFileRoute('/lists/')({
  server: {
    handlers: {
      GET: async () =>
        new Response(null, {
          status: 302,
          headers: {
            Location: '/lists/liked',
          },
        }),
    },
  },
  beforeLoad: () => {
    throw redirect({ to: '/lists/liked' });
  },
  component: () => null,
});
