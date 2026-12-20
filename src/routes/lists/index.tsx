import { NO_INDEX, noIndexHead } from '@/lib/seo/geo';
import { createFileRoute, redirect } from '@tanstack/react-router';

export const Route = createFileRoute('/lists/')({
  server: {
    handlers: {
      GET: async () =>
        new Response(null, {
          status: 302,
          headers: {
            Location: '/lists/liked',
            'X-Robots-Tag': NO_INDEX.content,
          },
        }),
    },
  },
  beforeLoad: () => {
    throw redirect({ to: '/lists/liked' });
  },
  head: () => noIndexHead('읽기 목록 - velog'),
  component: () => null,
});
