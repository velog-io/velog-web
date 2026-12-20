import { policyHead } from '@/lib/seo/geo';
import { createFileRoute, redirect } from '@tanstack/react-router';

export const Route = createFileRoute('/policy/')({
  server: {
    handlers: {
      GET: async () =>
        new Response(null, {
          status: 302,
          headers: {
            Location: '/policy/terms',
          },
        }),
    },
  },
  beforeLoad: () => {
    throw redirect({ to: '/policy/$type', params: { type: 'terms' } });
  },
  head: () => policyHead(),
  component: () => null,
});
