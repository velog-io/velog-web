import { siteHead } from '@/lib/seo/geo';
import { createFileRoute, redirect } from '@tanstack/react-router';
import { homeSearch, validateHomeLocation } from '@/features/home/categories';

export const Route = createFileRoute('/trending/')({
  validateSearch: homeSearch,
  beforeLoad: context => {
    validateHomeLocation(context);
    throw redirect({ to: '/', search: { category: context.search.category }, replace: true, statusCode: 308 });
  },
  head: () => siteHead('/trending/week', '트렌딩 (week) - velog', '이번 주 벨로그 인기 포스트를 만나보세요.'),
  component: () => null,
});
