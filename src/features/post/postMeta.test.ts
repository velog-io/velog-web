import { expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import {
  createMemoryHistory, createRootRoute, createRoute, createRouter, HeadContent, RouterProvider,
} from '@tanstack/react-router';
import { DEMO_POST } from '@/lib/graphql/demoPost';
import { OG_DEFAULTS } from '@/lib/seo/geo';
import { ArticleTags } from '@/lib/seo/ArticleTags';
import { buildPostHead } from './postMeta';

const post = {
  ...DEMO_POST, title: 'A </script> test', short_description: '', body: '# Hello **world**.',
  url_slug: '테스트 C#', tags: ['C#', 'C++', 'A&B'],
  series: { id: '1', name: 'Basics', url_slug: 'basic/1' },
};
const url = 'https://velog.io/@velopert/%ED%85%8C%EC%8A%A4%ED%8A%B8%20C%23';

test('public article metadata, discovery and structured data share the production URL', () => {
  const head = buildPostHead(post, 'http://127.0.0.1:3000');
  expect(head.meta).toEqual(expect.arrayContaining([
    { name: 'author', content: 'velopert' },
    { property: 'og:url', content: url },
    { property: 'article:published_time', content: post.released_at },
    { property: 'article:modified_time', content: post.updated_at },
    ...post.tags.map(content => ({ property: 'article:tag', content })),
  ]));
  expect(head.links).toEqual(expect.arrayContaining([
    { rel: 'canonical', href: url },
    { rel: 'alternate', type: 'text/markdown', href: url + '.md', title: post.title },
    expect.objectContaining({ type: 'application/rss+xml', href: 'https://v3.velog.io/rss/@velopert' }),
  ]));
  const [article, trail] = head.scripts.map(script => JSON.parse(script.children));
  expect(article).toMatchObject({
    '@type': 'BlogPosting', '@id': url + '#article', mainEntityOfPage: { '@id': url },
    headline: post.title, description: 'Hello world.', wordCount: 2, inLanguage: 'en',
    keywords: post.tags, articleSection: 'Basics', datePublished: post.released_at,
    dateModified: post.updated_at, publisher: { '@type': 'Organization' },
    author: {
      '@type': 'Person', alternateName: '@velopert', url: 'https://velog.io/@velopert/posts',
      sameAs: ['https://github.com/velopert', 'https://twitter.com/velopert', 'https://velog.io'],
    },
    isPartOf: { '@type': 'CreativeWorkSeries', name: 'Basics', url: 'https://velog.io/@velopert/series/basic%2F1' },
    interactionStatistic: [
      { interactionType: { '@type': 'LikeAction' }, userInteractionCount: post.likes },
      { interactionType: { '@type': 'CommentAction' }, userInteractionCount: post.comments_count },
    ],
  });
  expect(trail).toMatchObject({
    '@type': 'BreadcrumbList', itemListElement: [
      { position: 1, name: 'Home' }, { position: 2, name: '@velopert' },
      { position: 3, name: 'Basics' }, { position: 4, name: post.title, item: url },
    ],
  });
});

test('article falls back to first tag and publication date without a series or edit', () => {
  const head = buildPostHead({ ...post, updated_at: '', series: null });
  const article = JSON.parse(head.scripts[0].children);
  expect(article.articleSection).toBe('C#');
  expect(article.dateModified).toBe(post.released_at);
  expect(article.isPartOf).toBeUndefined();
  expect(JSON.parse(head.scripts[1].children).itemListElement).toHaveLength(3);
});

test('untitled posts keep only the named ancestors in the breadcrumb trail', () => {
  for (const series of [null, post.series]) {
    const head = buildPostHead({ ...post, title: '', series });
    const [article, trail] = head.scripts.map(script => JSON.parse(script.children));
    expect(article.headline).toBeUndefined();
    expect(trail.itemListElement).toMatchObject([
      { position: 1, name: 'Home' },
      { position: 2, name: '@velopert', item: 'https://velog.io/@velopert/posts' },
      ...(series ? [{ position: 3, name: 'Basics', item: article.isPartOf.url }] : []),
    ]);
  }
});

test('an unnamed series leaves no gap in the breadcrumb positions', () => {
  for (const name of ['', ' \t ']) {
    const head = buildPostHead({ ...post, series: { ...post.series, name } });
    const [article, trail] = head.scripts.map(script => JSON.parse(script.children));
    expect(trail.itemListElement).toMatchObject([
      { position: 1, name: 'Home' }, { position: 2, name: '@velopert' },
      { position: 3, name: post.title, item: url },
    ]);
    expect(article.isPartOf).toBeUndefined();
    expect(article.articleSection).toBe('C#');
  }
});

test('shared previews use the public canonical and escape spaces in legacy thumbnails', () => {
  const head = buildPostHead({ ...post, thumbnail: 'https://images.velog.io/Group 9.png' }, 'https://canary.velog.io');
  const image = 'https://velog.velcdn.com/Group%209.png';
  expect(head.meta).toContainEqual({ property: 'og:image', content: image });
  expect(head.meta).toContainEqual({ name: 'twitter:image', content: image });
  expect(head.links).toContainEqual({ rel: 'canonical', href: url });
  expect(JSON.parse(head.scripts[0].children).image).toBe(image);
});

test('only an explicitly untrusted author opts a public article out of indexing', () => {
  const headFor = (is_trusted_writer: boolean) =>
    buildPostHead({ ...post, user: { ...post.user, is_trusted_writer } });
  const trusted = headFor(true);
  const untrusted = headFor(false);
  expect(trusted.meta).not.toContainEqual(expect.objectContaining({ name: 'robots' }));
  expect(untrusted.meta).toContainEqual({ name: 'robots', content: 'noindex, nofollow' });
  expect(untrusted.meta).toContainEqual({ property: 'og:url', content: url });
});

test('private posts and drafts omit previews, discovery and structured data', () => {
  for (const flags of [{ is_private: true }, { is_temp: true }]) {
    const head = buildPostHead({
      ...post, ...flags, short_description: 'hidden excerpt', thumbnail: 'https://example.com/hidden.png',
    });
    expect(head.meta).toContainEqual({ name: 'robots', content: 'noindex, nofollow' });
    expect(head.scripts).toEqual([]);
    expect(head.links.some(link => link.rel === 'alternate')).toBe(false);
    expect(JSON.stringify(head)).not.toMatch(/Hello world|hidden/);
  }
});

test('TanStack SSR emits parseable JSON-LD, one set of OG defaults and every article tag', async () => {
  const root = createRootRoute({
    head: () => ({ meta: OG_DEFAULTS }),
    component: () => createElement('html', null,
      createElement('head', null, createElement(ArticleTags), createElement(HeadContent)),
      createElement('body')),
  });
  const child = createRoute({ getParentRoute: () => root, path: '/', head: () => buildPostHead(post) });
  const router = createRouter({
    routeTree: root.addChildren([child]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  await router.load();
  const html = renderToString(createElement(RouterProvider, { router })).split('</head>')[0];
  const scripts = [...html.matchAll(/<script type="application\/ld\+json">([^<]*)<\/script>/g)];
  expect(scripts).toHaveLength(2);
  expect(JSON.parse(scripts[0][1]).headline).toBe(post.title);
  expect(html.match(/property="og:site_name"/g)).toHaveLength(1);
  expect(html.match(/property="og:locale"/g)).toHaveLength(1);
  expect(html.match(/property="article:tag"/g)).toHaveLength(3);
  expect(html).toContain('content="A&amp;B"');
  expect(html).toContain('type="text/markdown"');
});
