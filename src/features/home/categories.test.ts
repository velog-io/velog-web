import { expect, test } from 'bun:test';
import { categoryName, categoryOrder, categorySlug, HOME_CATEGORIES, homeCategoryHead, homeSearch, loadCategorizedPage, validateHomeLocation } from './categories';
import { getCachedCategories, getCachedCuratedPosts, getCachedRecentPosts, getTrendingPage } from '@/lib/api/cachedApi';

test('category URLs are stable and the API order is preserved', () => {
  expect(HOME_CATEGORIES).toHaveLength(21);
  expect(new Set(HOME_CATEGORIES.map(([id]) => id)).size).toBe(21);
  expect(categoryOrder(['회고록', 'AI·머신러닝', '회고록']).slice(0, 2)).toEqual(['retrospective', 'ai']);
  expect(categoryName('devops')).toBe('인프라·DevOps');
  expect(categorySlug('회고록')).toBe('retrospective');
  expect(categoryName('invalid')).toBeUndefined();
  expect(homeSearch({ category: 'ai', tracking: 'x' })).toEqual({ category: 'ai' });
});

test('v3 categories and future API names retain unique stable URLs', () => {
  expect(categoryName('computer-science')).toBe('CS·컴퓨터공학');
  expect(categoryName('algorithms')).toBe('알고리즘·코딩 테스트');
  expect(categoryName('ai-agents')).toBe('AI 활용·에이전트');
  expect(categoryName('design')).toBe('디자인·UX');
  const future = '새 카테고리·실험';
  const slug = categorySlug(future);
  expect(categoryName(slug)).toBe(future);
  expect(categoryOrder([future, '회고록', future])).toEqual([slug, 'retrospective']);
  expect(categoryOrder([])).toEqual([]);
  expect(categoryName('x-ff')).toBeUndefined();
  expect(categoryName('cs')).toBeUndefined();
  const location = { pathname: '/recent' };
  try {
    validateHomeLocation({ search: { category: 'cs' }, location });
    throw new Error('Expected redirect');
  } catch (error) {
    expect((error as { options?: { href?: string; statusCode?: number } }).options).toMatchObject({
      href: '/recent?category=computer-science', statusCode: 308,
    });
  }
});

test('filtered SEO includes a single stable URL in canonical and Open Graph', () => {
  const head = homeCategoryHead('/recent', 'ai')!;
  const url = 'https://velog.io/recent?category=ai';
  expect(head.links.find(link => link.rel === 'canonical')?.href).toBe(url);
  expect(head.meta.find(meta => 'property' in meta && meta.property === 'og:url')).toEqual({ property: 'og:url', content: url });
  expect(homeCategoryHead('/recent', 'invalid')).toBeNull();
  const future = categorySlug('새 분야');
  expect(homeCategoryHead('/', future)?.links[0]?.href)
    .toBe('https://velog.io/?category=' + future);
});

test('a missing ranking does not block known filters or allow arbitrary names', async () => {
  const original = globalThis.fetch;
  const urls: URL[] = [];
  try {
    globalThis.fetch = (async input => {
      const url = new URL(String(input));
      urls.push(url);
      return url.pathname.endsWith('/categories') ? new Response('', { status: 404 }) : Response.json([]);
    }) as typeof fetch;
    const page = await loadCategorizedPage('회고록', () => getTrendingPage({ category: '회고록' }));
    expect(categoryOrder(page.categories)).toContain('retrospective');
    expect(urls.filter(url => url.pathname.endsWith('/trending-posts')).map(url => url.searchParams.get('category')))
      .toEqual(['회고록']);
    await expect(loadCategorizedPage('없는 카테고리', async () => ({}))).rejects.toMatchObject({ isNotFound: true });
  } finally { globalThis.fetch = original; }
});

test('one shared category request without timeframe; feed requests retain their own filters', async () => {
  const original = globalThis.fetch;
  const urls: URL[] = [];
  try {
    globalThis.fetch = (async input => {
      const url = new URL(String(input));
      urls.push(url);
      return Response.json(url.pathname.endsWith('/categories') ? ['회고록', '프론트엔드'] : []);
    }) as typeof fetch;
    const [a, b] = await Promise.all([getCachedCategories(), getCachedCategories()]);
    expect(a).toEqual(b);
    await getCachedCategories();
    await getTrendingPage({ timeframe: 'month', category: 'AI·머신러닝', offset: 20 });
    await getCachedCuratedPosts({ cursor: 'abc', category: '회고록' });
    await getCachedRecentPosts({ cursor: 'def', category: '프론트엔드' });
    expect(urls.filter(url => url.pathname.endsWith('/categories'))).toHaveLength(1);
    expect(urls[0]?.search).toBe('');
    expect(urls[1]?.searchParams.get('timeframe')).toBe('month');
    expect(urls[1]?.searchParams.get('category')).toBe('AI·머신러닝');
    expect(urls[2]?.searchParams.get('category')).toBe('회고록');
    expect(urls[2]?.searchParams.get('cursor')).toBe('abc');
    expect(urls[3]?.searchParams.get('category')).toBe('프론트엔드');
  } finally { globalThis.fetch = original; }
});

test('filtered trending never falls back to unfiltered GraphQL', async () => {
  const original = globalThis.fetch;
  const urls: string[] = [];
  try {
    globalThis.fetch = (async input => {
      urls.push(String(input));
      return new Response('', { status: 503 });
    }) as typeof fetch;
    await expect(getTrendingPage({ timeframe: 'day', category: '보안' })).rejects.toThrow();
    expect(urls).toHaveLength(1);
    expect(urls[0]).toContain('/api/trending-posts');
  } finally { globalThis.fetch = original; }
});

test('every built-in category shares its own PNG for Open Graph and X cards', () => {
  for (const [slug] of HOME_CATEGORIES) {
    const head = homeCategoryHead('/', slug)!;
    const content = 'https://velog.io/og/categories/' + slug + '.png';
    expect(head.meta).toContainEqual({ property: 'og:image', content });
    expect(head.meta).toContainEqual({ name: 'twitter:image', content });
  }
  const future = homeCategoryHead('/', categorySlug('새 분야'))!;
  expect(future.meta).toContainEqual({ property: 'og:image', content: 'https://images.velog.io/velog.png' });
});
