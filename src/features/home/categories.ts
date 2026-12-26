import { pageHead, SITE } from '@/lib/seo/geo';
import { notFound, redirect } from '@tanstack/react-router';
import { getCachedCategories } from '@/lib/api/cachedApi';

// URL identifiers remain stable when the API changes its display order.
export const HOME_CATEGORIES = [
  ['frontend', '프론트엔드'], ['backend', '백엔드'], ['mobile', '모바일'],
  ['languages', '프로그래밍 언어'], ['embedded', '하드웨어·임베디드'],
  ['game', '게임 개발'], ['ai', 'AI·머신러닝'], ['ai-agents', 'AI 활용·에이전트'],
  ['data', '데이터·DB'], ['devops', '인프라·DevOps'],
  ['computer-science', 'CS·컴퓨터공학'], ['algorithms', '알고리즘·코딩 테스트'], ['security', '보안'],
  ['tools', '개발 도구·방법론'], ['design', '디자인·UX'], ['projects', '프로젝트·서비스'],
  ['devlog', '개발 일지'], ['career', '커리어·성장'], ['retrospective', '회고록'],
  ['life', '일상'], ['other', '기타'],
] as const;

export type HomeCategory = string;

// Unknown API categories get a reversible, deterministic URL without a release.
export function categorySlug(name: string): string {
  const known = HOME_CATEGORIES.find(([, label]) => label === name)?.[0];
  if (known) return known;
  return 'x-' + Array.from(new TextEncoder().encode(name), byte => byte.toString(16).padStart(2, '0')).join('');
}

export function categoryName(slug?: string): string | undefined {
  const known = HOME_CATEGORIES.find(([id]) => id === slug)?.[1];
  if (known) return known;
  if (!slug || !/^x-(?:[0-9a-f]{2}){1,300}$/.test(slug)) return undefined;
  try {
    const bytes = Uint8Array.from(slug.slice(2).match(/../g)!, pair => parseInt(pair, 16));
    const name = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return name.trim() === name && !/[\u0000-\u001f\u007f]/.test(name) ? name : undefined;
  } catch { return undefined; }
}

export const isHomeCategory = (value: unknown): value is HomeCategory =>
  typeof value === 'string' && !!categoryName(value);

export function homeSearch(search: Record<string, unknown>): { category?: string } {
  return typeof search.category === 'string' && search.category ? { category: search.category } : {};
}

export function validateHomeLocation({ search, location }: {
  search: { category?: string }; location: { pathname: string };
}) {
  if (search.category === 'cs') {
    throw redirect({ href: location.pathname + '?category=computer-science', replace: true, statusCode: 308 });
  }
  if (search.category && !isHomeCategory(search.category)) {
    throw redirect({ href: location.pathname, replace: true });
  }
  const name = categoryName(search.category);
  if (name && categorySlug(name) !== search.category) {
    throw redirect({ href: location.pathname + '?category=' + categorySlug(name), replace: true, statusCode: 308 });
  }
}

export function categoryOrder(names?: string[]): HomeCategory[] {
  return [...new Set(names ? names.filter(name => name.trim() && categoryName(categorySlug(name)) === name).map(categorySlug)
    : HOME_CATEGORIES.map(([id]) => id))];
}

export function categoryImagePath(slug: string) {
  return '/og/categories/' + slug + '.png';
}

export function homeCategoryHead(path: string, category?: string) {
  if (!category) return null;
  const name = categoryName(category);
  if (!name) return null;
  let title: string;
  let description: string;
  switch (path) {
    case '/':
      title = '트렌딩 - velog';
      description = '이번 주 인기 포스트를 만나보세요.';
      break;
    case '/recent':
      title = '최신 포스트 - velog';
      description = '새로 올라온 글을 만나보세요.';
      break;
    case '/curated':
      title = '추천 포스트 - velog';
      description = '추천 포스트들을 읽어보세요.';
      break;
    case '/trending/day':
    case '/trending/month':
    case '/trending/year': {
      const period = path === '/trending/day' ? '오늘' : path === '/trending/month' ? '이번 달' : '올해';
      title = period + ' 트렌딩 - velog';
      description = period + ' 벨로그에서 인기 있는 개발 포스트를 만나보세요.';
      break;
    }
    default: return null;
  }
  const url = SITE + path + '?category=' + encodeURIComponent(category);
  const image = HOME_CATEGORIES.some(([id]) => id === category) ? SITE + categoryImagePath(category) : undefined;
  return pageHead({
    url, image, title: name + ' · ' + title, description: name + ' 카테고리에서 ' + description,
  }, [{ '@context': 'https://schema.org', '@type': 'WebPage', url, name: name + ' · ' + title, inLanguage: 'ko' }]);
}

// Ranking is optional. Only names outside the bundled taxonomy require a
// successful lookup before they can be sent to the posts endpoint.
export async function loadCategorizedPage<T extends object>(category: string | undefined, load: () => Promise<T>) {
  const ranking = getCachedCategories();
  if (category && !HOME_CATEGORIES.some(([, name]) => name === category)) {
    if (!(await ranking)?.includes(category)) throw notFound();
  }
  const [page, categories] = await Promise.all([load(), ranking]);
  if (category && categories && !categories.includes(category)) throw notFound();
  return { ...page, categories };
}
