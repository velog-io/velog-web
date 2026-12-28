import { expect, test } from 'bun:test';
import { DEMO_POST } from '@/lib/graphql/demoPost';
import {
  buildCanonicalUrl, canonicalPath, deriveDescription, detectLanguage, estimateWordCount,
  extractSameAs, jsonLdScript, noIndexHead, serializeJsonLd, siteHead,
} from './geo';
import { profileHead, seriesHead, tagHead } from './pages';

test('JSON-LD escapes HTML delimiters and line separators without changing values', () => {
  const input = { nested: ['</script><script>&\u2028\u2029'] };
  const serialized = serializeJsonLd(input);
  expect(serialized).toBe('{"nested":["\\u003c/script\\u003e\\u003cscript\\u003e\\u0026\\u2028\\u2029"]}');
  expect(JSON.parse(serialized)).toEqual(input);
  expect(jsonLdScript(input)).toEqual({ type: 'application/ld+json', children: serialized });
});

test('canonical paths ignore request origin, query, fragment and trailing slashes', () => {
  expect(buildCanonicalUrl('/?sort=latest')).toBe('https://velog.io/');
  const url = 'https://velog.io/@kim/' + encodeURIComponent('한글 글');
  expect(buildCanonicalUrl('/@kim/한글 글///?utm=test#top', 'http://localhost:3000')).toBe(url);
  expect(buildCanonicalUrl(url)).toBe(url);
  expect(buildCanonicalUrl('http://127.0.0.1:3000/@kim/한글 글/#foo')).toBe(url);
  expect(canonicalPath('tags', 'C#/?%23')).toBe('https://velog.io/tags/C%23%2F%3F%2523');
});

test('plain descriptions, length limits, language and word counts', () => {
  expect(deriveDescription(' ', '# Hello\n**bold** [link](https://example.org)')).toBe('Hello bold link');
  expect(deriveDescription(null, '', 'Default')).toBe('Default');
  expect(deriveDescription('가'.repeat(180))).toBe('가'.repeat(159) + '…');
  expect(estimateWordCount('# Hello **world** 안녕하세요!')).toBe(3);
  expect(estimateWordCount('')).toBe(0);
  expect(detectLanguage('React와 TypeScript')).toBe('ko');
  expect(detectLanguage('English prose')).toBe('en');
  expect(detectLanguage('123')).toBe('ko');
});

test('social links use HTTPS and exclude email, unsafe schemes and tracking parameters', () => {
  expect(extractSameAs({
    github: 'https://github.com/kim/', twitter: 'https://x.com/@kim?ref=1',
    facebook: 'kim', url: 'http://example.org/me#bio', email: 'kim@example.org',
  })).toEqual([
    'https://github.com/kim', 'https://twitter.com/kim', 'https://facebook.com/kim',
    'https://example.org/me',
  ]);
  expect(extractSameAs({ url: 'mailto:kim@example.org' })).toEqual([]);
  expect(extractSameAs({ url: 'javascript:alert(1)' })).toEqual([]);
  expect(extractSameAs(null)).toEqual([]);
});

function schemas(head: ReturnType<typeof siteHead>) {
  return head.scripts.map(script => JSON.parse(script.children));
}

test('site discovery and search action', () => {
  const home = siteHead();
  expect(home.links[0].href).toBe('https://velog.io/');
  expect(home.links[1].href).toBe('https://v3.velog.io/rss');
  expect(schemas(home)).toMatchObject([
    {
      '@type': 'WebSite', '@id': 'https://velog.io/#website', inLanguage: 'ko',
      potentialAction: { '@type': 'SearchAction', target: 'https://velog.io/search?q={search_term_string}' },
    },
    { '@type': 'Organization', '@id': 'https://velog.io/#organization', logo: 'https://images.velog.io/velog.png' },
  ]);
});

const username = DEMO_POST.user.username;
const privatePost = { ...DEMO_POST, title: 'Secret', is_private: true };

test('profiles include author identity, zero follower counts, RSS and public posts only', () => {
  const head = profileHead('posts', {
    username, posts: [privatePost, DEMO_POST],
    userInfo: {
      ...DEMO_POST.user, followers_count: 0, followings_count: 2, is_followed: false,
      profile: { ...DEMO_POST.user.profile, thumbnail: 'https://images.velog.io/avatar.png' },
    },
  });
  expect(head.meta).toContainEqual({ property: 'og:image', content: 'https://velog.velcdn.com/avatar.png' });
  expect(head.links[1].href).toBe('https://v3.velog.io/rss/@velopert');
  expect(schemas(head)).toMatchObject([
    {
      '@type': 'ProfilePage',
      mainEntity: {
        '@type': 'Person', alternateName: '@velopert', image: 'https://velog.velcdn.com/avatar.png',
        interactionStatistic: [{ interactionType: { '@type': 'FollowAction' }, userInteractionCount: 0 }],
      },
      mentions: { '@type': 'ItemList', itemListElement: [{ position: 1, name: DEMO_POST.title }] },
    },
    { '@type': 'BreadcrumbList' },
  ]);
  expect(schemas(profileHead('about', { username, markdown: '# Bio' }))[0].description).toBe('Bio');
  const series = { id: '1', name: 'Intro', url_slug: 'intro', thumbnail: null, description: null, created_at: '', updated_at: '', posts_count: 1 };
  const seriesPage = { items: [series, { ...series, id: '2', url_slug: null }], next: '2' };
  const items = schemas(profileHead('series', { username, seriesPage }))[0].mentions.itemListElement;
  expect(items).toHaveLength(1);
  expect(items[0].url).toBe('https://velog.io/@velopert/series/intro');
});

test('profile tabs opt out of indexing only for an explicitly untrusted profile owner', () => {
  const userInfo = { ...DEMO_POST.user, followers_count: 0, followings_count: 0, is_followed: false };
  for (const tab of ['posts', 'about', 'series'] as const) {
    const head = profileHead(tab, { username, userInfo: { ...userInfo, is_trusted_writer: false } });
    expect(head.meta).toContainEqual({ name: 'robots', content: 'noindex, nofollow' });
    for (const owner of [{ ...userInfo, is_trusted_writer: true }, undefined]) {
      const trusted = profileHead(tab, { username, userInfo: owner });
      expect(trusted.meta).not.toContainEqual(expect.objectContaining({ name: 'robots' }));
    }
  }
});

test('series with no public posts opt out of indexing', () => {
  const series = { id: '1', name: 'Intro', user: DEMO_POST.user };
  for (const series_posts of [
    [],
    [{ id: '1', index: 0, post: privatePost }],
    [{ id: '2', index: 0, post: null }],
  ]) {
    const head = seriesHead({ ...series, series_posts }, 'intro');
    expect(head.meta).toContainEqual({ name: 'robots', content: 'noindex' });
  }
});

test('a whitespace-only series name is omitted from the series page breadcrumbs', () => {
  const head = seriesHead({
    id: '1', name: '  ', user: DEMO_POST.user, series_posts: [{ id: '1', index: 0, post: DEMO_POST }],
  }, 'intro');
  expect(schemas(head)[1].itemListElement).toMatchObject([
    { position: 1, name: 'Home' }, { position: 2, name: '@velopert' },
    { position: 3, name: '시리즈', item: 'https://velog.io/@velopert/series' },
  ]);
});

test('series and tag collections list only public items with canonical URLs and breadcrumbs', () => {
  const series = seriesHead({
    id: '1', name: 'Intro', user: DEMO_POST.user,
    series_posts: [privatePost, DEMO_POST].map((post, index) => ({ id: String(index), index, post })),
  }, 'intro');
  expect(series.meta).not.toContainEqual(expect.objectContaining({ name: 'robots' }));
  const tag = tagHead('C#', null, [privatePost, DEMO_POST]);
  for (const head of [series, tag]) {
    expect(schemas(head)).toMatchObject([
      { '@type': 'CollectionPage', mainEntity: { '@type': 'ItemList', numberOfItems: 1 } },
      { '@type': 'BreadcrumbList' },
    ]);
    expect(JSON.stringify(head)).not.toContain('Secret');
  }
  expect(schemas(tag)[1].itemListElement).toMatchObject([
    { item: 'https://velog.io/' },
    { item: 'https://velog.io/tags/C%23' },
  ]);
  expect(schemas(tag)[0].url).toBe('https://velog.io/tags/C%23');
});

test('utility, search and auth heads retain titles and opt out of indexing', () => {
  for (const title of ['설정', '검색', '회원가입']) {
    expect(noIndexHead(title).meta).toEqual([{ title }, { name: 'robots', content: 'noindex, nofollow' }]);
  }
});
