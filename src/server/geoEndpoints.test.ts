import { expect, mock, test } from 'bun:test';
import { handleRequest } from '../../server';
import { buildPostHead } from '../features/post/postMeta';
import { DEMO_POST } from '../lib/graphql/demoPost';
import { prefersMarkdown } from './geoEndpoints';

const ssr = { fetch: async () => { throw Error('Unexpected SSR'); } };
const post = {
  ...DEMO_POST, title: 'Title: "quoted" #tag\n---\nkey: value', body: '# Hello **world**\n\n---\n본문\n',
  url_slug: '한글/테스트 C#?%23', updated_at: '', short_description: '',
  tags: ['C#', 'a: b', 'true', 'line\nbreak'], series: { id: '1', name: 'A: "B"', url_slug: 'series' },
  user: { ...DEMO_POST.user, is_trusted_writer: true, profile: { ...DEMO_POST.user.profile, display_name: 'Author #1' } },
};

test('discovery documents bypass enforced Turnstile and SSR for GET and HEAD', async () => {
  const env = { TURNSTILE_GATE_MODE: 'enforce', TURNSTILE_GATE_SECRET: 'secret', TURNSTILE_GATE_SECRET_KEY: 'key',
    TURNSTILE_GATE_SITE_KEY: 'site', TURNSTILE_GATE_COUNTRIES: '*' };
  for (const path of ['/robots.txt', '/llms.txt']) {
    const robots = path === '/robots.txt';
    for (const method of ['GET', 'HEAD']) {
      const request = new Request('https://velog.io' + path, { method });
      const res = await handleRequest(request, false, ssr, { env });
      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toBe(robots ? 'text/plain; charset=utf-8' : 'text/markdown; charset=utf-8');
      expect(res.headers.get('cache-control')).toBe('public, max-age=3600');
      expect(res.headers.has('x-velog-cache')).toBe(false);
      if (method === 'HEAD') {
        expect(res.body).toBeNull();
        continue;
      }
      const text = await res.text();
      if (robots) {
        expect(text.match(/^User-agent: .*$/gm)).toEqual(['User-agent: *']);
        expect(text).toContain('Allow: /\n');
        for (const route of ['write', 'saves', 'setting', 'lists', 'notifications', 'register', 'email-login',
          'email-change', 'unsubscribe', 'stats', 'post-stats', 'api/', 'proxy/', 'demo/', 'success']) {
          expect(text).toContain('Disallow: /' + route + '\n');
        }
        expect(text.match(/^Sitemap: .*$/gm)).toEqual(['Sitemap: https://velog.io/sitemap/sitemap.xml']);
        expect(text).toContain('# llms.txt: https://velog.io/llms.txt');
      } else {
        expect(text).toStartWith('# velog\n\n> ');
        expect(text).toContain('Korean developer blogging platform');
        expect(text.match(/^## /gm)).toHaveLength(5);
        for (const route of ['', 'trending', 'recent', 'trending-writers', '@{username}/posts',
          '@{username}/{url_slug}', '@{username}/series/{url_slug}', 'tags/{tag}', '@{username}/{url_slug}.md',
          'policy/terms', 'policy/privacy']) {
          expect(text).toContain('](https://velog.io/' + route + ')');
        }
        expect(text).not.toContain('](https://velog.io/tags)');
        expect(text).toContain('Accept: text/markdown');
        expect(text).toContain('](https://v3.velog.io/rss)');
        expect(text).toContain('](https://v3.velog.io/rss/@{username})');
      }
    }
  }
});

test('alternate links and negotiated posts round-trip encoded slugs and YAML', async () => {
  const alternate = buildPostHead(post).links.find(link => link.rel === 'alternate' && link.type === 'text/markdown')!;
  const url = 'https://velog.io/@velopert/' + encodeURIComponent(post.url_slug);
  expect(alternate.href).toBe(url + '.md');
  for (const method of ['GET', 'HEAD']) {
    for (const href of [alternate.href, url]) {
      const fetchPost = mock(async (_username: string, _slug: string) => post);
      const headers = { accept: href === url ? 'text/markdown' : '*/*', cookie: 'access_token=secret' };
      const res = await handleRequest(new Request(href, { method, headers }), false, ssr, { env: {}, geo: { fetchPost } });
      expect(fetchPost.mock.calls).toEqual([['velopert', post.url_slug]]);
      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toBe('text/markdown; charset=utf-8');
      expect(res.headers.get('cache-control')).toBe('public, max-age=60, s-maxage=300');
      expect(res.headers.get('link')).toBe('<' + url + '>; rel="canonical"');
      expect(res.headers.get('vary')).toBe('Accept, Accept-Encoding');
      expect(res.headers.get('x-robots-tag')).toBe('noindex');
      expect(res.headers.get('x-velog-cache')).toBe('BYPASS');
      if (method === 'HEAD') {
        expect(res.body).toBeNull();
        continue;
      }
      const text = await res.text();
      expect(text).toStartWith('---\n');
      const end = text.indexOf('\n---\n\n');
      expect(text.slice(end + 6)).toBe(post.body);
      expect(Bun.YAML.parse(text.slice(4, end))).toEqual({
        title: post.title, author: 'Author #1', username: 'velopert', url,
        published_at: post.released_at, updated_at: post.released_at, description: 'Hello world --- 본문',
        tags: post.tags, series: post.series.name,
      });
    }
  }
});

test('Markdown for untrusted writers also opts out of link following', async () => {
  const fetchPost = async () => ({ ...post, user: { ...post.user, is_trusted_writer: false } });
  const request = new Request('https://velog.io/@velopert/post.md');
  const res = await handleRequest(request, false, ssr, { env: {}, geo: { fetchPost } });
  expect(res.headers.get('x-robots-tag')).toBe('noindex, nofollow');
});

test('private, draft and missing posts never return content even for a signed-in reader', async () => {
  for (const result of [{ ...post, is_private: true }, { ...post, is_temp: true }, null]) {
    for (const suffix of ['.md', '']) {
      const fetchPost = mock(async (_username: string, _slug: string) => result);
      const req = new Request('https://velog.io/@velopert/secret' + suffix, {
        headers: { cookie: 'access_token=secret', accept: suffix ? '*/*' : 'text/markdown' },
      });
      const res = await handleRequest(req, false, ssr, { env: {}, geo: { fetchPost } });
      expect(fetchPost.mock.calls).toEqual([['velopert', 'secret']]);
      expect(res.status).toBe(404);
      expect(res.headers.get('cache-control')).toBe('no-store');
      expect(res.headers.get('content-type')).toContain('text/plain');
      expect(await res.text()).toBe('Not Found');
    }
  }
});

test('only an explicit acceptable Markdown preference selects Markdown', () => {
  expect(prefersMarkdown('text/html;q=0.5, Text/Markdown; q=0.9')).toBe(true);
  for (const accept of [null, '*/*', 'text/*', 'text/markdown;q=0', 'text/markdown;q=0.2,text/html', 'text/markdownx']) {
    expect(prefersMarkdown(accept)).toBe(false);
  }
});
