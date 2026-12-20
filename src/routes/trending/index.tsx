import { siteHead } from '@/lib/seo/geo';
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
  head: () => siteHead('/trending/week', '트렌딩 (week) - velog', '이번 주 벨로그 인기 포스트를 만나보세요.'),
  component: () => null,
});
