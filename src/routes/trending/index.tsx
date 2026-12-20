import { createFileRoute, redirect } from '@tanstack/react-router';

export const Route = createFileRoute('/trending/')({
  server: {
    handlers: {
      GET: async () =>
        new Response(null, {
          status: 302,
          headers: { Location: '/trending/week' },
        }),
    },
  },
  beforeLoad: () => {
    throw redirect({ to: '/trending/$timeframe', params: { timeframe: 'week' } });
  },
  component: () => null,
});
