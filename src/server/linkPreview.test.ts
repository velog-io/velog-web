import { afterEach, expect, spyOn, test } from 'bun:test';
import { handleRequest } from '../../server';
import { applyRateLimit, createMemoryRateLimitStore, createRedisRateLimitStore } from './rateLimit';

const originalFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = originalFetch; });

const post = {
  title: 'A & B "test" </title><script>alert(1)</script>', short_description: '소개 **내용**',
  thumbnail: 'https://images.velog.io/Group 9.png', url_slug: '글/1', user: { username: 'writer' },
  is_private: false, is_temp: false, body: 'never expose raw content',
};
const path = '/%40writer/' + encodeURIComponent(post.url_slug);
const slack = 'Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)';
const linkedin = 'LinkedInBot/1.0 (compatible; Mozilla/5.0; Apache-HttpClient +http://www.linkedin.com)';

function fixture(result: unknown = post, max = 100) {
  const calls: RequestInit[] = [];
  globalThis.fetch = (async (_url, init) => {
    calls.push(init!);
    return result instanceof Response ? result : Response.json({ data: { post: result } });
  }) as typeof fetch;
  const env = {
    TURNSTILE_GATE_MODE: 'enforce', TURNSTILE_GATE_COUNTRIES: '*', TURNSTILE_GATE_SECRET: 'secret',
    TURNSTILE_GATE_SITE_KEY: 'public', TURNSTILE_GATE_SECRET_KEY: 'key',
    NODE_ENV: 'production', RATE_LIMIT_MAX_REQUESTS: String(max), RATE_LIMIT_WINDOW_SECONDS: '60', RATE_LIMIT_STRIKE_LIMIT: '2',
  };
  let now = 0;
  const rateLimit = { store: createMemoryRateLimitStore(), now: () => now };
  const ssr = { fetch: async () => { throw Error('Unexpected SSR'); } };
  function run(agent = slack, url = path, method = 'GET', extra = {}) {
    const headers = {
      'user-agent': agent, 'x-forwarded-for': '192.0.2.1', cookie: 'access_token=secret',
      authorization: 'Bearer secret', ...extra,
    };
    return handleRequest(new Request('https://velog.io' + url, { method, headers }), false, ssr, { env, rateLimit, turnstile: { lookupCountry: () => 'US' } });
  }
  return { calls, run, advance: (ms: number) => { now += ms; } };
}

test('link crawlers receive escaped card metadata without cookies, article HTML or a challenge', async () => {
  const { calls, run } = fixture();
  const agents = [
    'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)',
    'FacebookExternalHit/1.1', 'Twitterbot/1.0', 'kakaotalk-scrap/1.0',
    'facebookexternalhit/1.1; kakaotalk-scrap/1.0; +https://devtalk.kakao.com/t/scrap/33984', slack,
    linkedin,
  ];
  for (const agent of agents) {
    const res = await run(agent, path + '?ref=share', 'GET', { range: 'bytes=0-524288' });
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('private, no-store');
    expect(res.headers.get('content-type')).toContain('text/html');
    expect(res.headers.has('set-cookie')).toBe(false);
    const html = await res.text();
    expect(html).toContain('property="og:title" content="A &amp; B &quot;test&quot; &lt;/title&gt;');
    expect(html).toContain('property="og:description" content="소개 내용"');
    expect(html).toContain('property="og:url" content="https://velog.io/@writer/%EA%B8%80%2F1"');
    expect(html).toContain('property="og:image" content="https://velog.velcdn.com/Group%209.png"');
    expect(html).toContain('name="twitter:card" content="summary_large_image"');
    expect(html).toContain('<body></body>');
    expect(html).not.toMatch(/never expose|<script|turnstile/i);
  }
  expect(calls).toHaveLength(agents.length);
  for (const call of calls) {
    expect(new Headers(call.headers).has('cookie')).toBe(false);
    expect(new Headers(call.headers).has('authorization')).toBe(false);
    const { variables, query } = JSON.parse(String(call.body));
    expect(variables.input).toEqual({ username: 'writer', url_slug: '글/1' });
    expect(query).not.toMatch(/\b(body|comments)\b/);
  }
});

test('missing, private, draft or incomplete visibility never produces a card', async () => {
  for (const result of [null, { ...post, is_private: true }, { ...post, is_temp: true }, { ...post, is_temp: null }]) {
    for (const agent of [slack, linkedin]) {
      const res = await fixture(result).run(agent);
      expect(res.status).toBe(404);
      expect(await res.text()).toBe('');
    }
  }
  const { run } = fixture(new Response(null, { status: 503 }));
  expect((await run()).status).toBe(502);
});

test('preview user agents grant no general exemption', async () => {
  const { calls, run } = fixture();
  for (const agent of ['Mozilla/5.0', 'FakeTwitterbot', 'Slackbot', 'Slackbot-LinkExpanding-extra', 'meta-externalagent/1.1',
    'FakeLinkedInBot/1.0', 'LinkedInBot-extra/1.0']) {
    expect((await run(agent)).status).toBe(403);
  }
  for (const url of ['/@writer/posts', '/write', '/graphql', path + '.md', '/@writer/series/example']) {
    for (const agent of [slack, linkedin]) expect((await run(agent, url)).status).toBe(403);
  }
  expect((await run(slack, '/graphql', 'POST')).status).toBe(403);
  expect((await run(slack, path, 'GET', { accept: 'text/markdown' })).status).toBe(403);
  expect((await run(slack, path, 'GET', { 'x-velog-pageview': '1' })).status).toBe(403);
  expect(calls).toHaveLength(0);
});

test('excess requests get only metadata, including during a temporary block, and log safe fields', async () => {
  const { calls, run, advance } = fixture(post, 1);
  const info = spyOn(console, 'info').mockImplementation(() => {});
  try {
    const head = await run(slack, '/@writer/post', 'HEAD');
    expect(head.status).toBe(200);
    expect(head.body).toBeNull();
    expect(info).not.toHaveBeenCalled();
    for (const [ua, crawler] of [
      ['Twitterbot/1.0', 'twitterbot'], ['facebookexternalhit/1.1', 'facebookexternalhit'],
      ['facebookexternalhit/1.1; kakaotalk-scrap/1.0', 'kakaotalk-scrap'], [slack, 'slackbot-linkexpanding'],
    ]) {
      const response = await run(ua + ' extra-data', path + '?token=secret', 'GET', { purpose: 'prefetch' });
      expect(response.status).toBe(200);
      const html = await response.text();
      expect(html).toContain('property="og:title"');
      expect(html).toContain('<body></body>');
      expect(html).not.toMatch(/never expose|<script|turnstile/i);
      expect(JSON.parse(info.mock.calls.at(-1)![0])).toEqual({
        event: 'link_preview_rate_limit_exceeded', crawler, method: 'GET', reason: 'window', status: 200,
      });
    }
    expect(info).toHaveBeenCalledTimes(4);
    advance(60_000);
    expect((await run()).status).toBe(200);
    expect(info).toHaveBeenCalledTimes(4);
    expect((await run()).status).toBe(200);
    expect(JSON.parse(info.mock.calls.at(-1)![0]).reason).toBe('temporary_block');
    expect((await run('Twitterbot/1.0', path, 'HEAD')).status).toBe(200);
    expect(JSON.parse(info.mock.calls.at(-1)![0]).method).toBe('HEAD');
    expect((await run('Mozilla/5.0')).status).toBe(403);
    expect(calls).toHaveLength(8);
  } finally {
    info.mockRestore();
  }
});

test('rate limit exceptions never disclose private metadata', async () => {
  const { run } = fixture({ ...post, is_private: true }, 1);
  const info = spyOn(console, 'info').mockImplementation(() => {});
  try {
    await run();
    const response = await run();
    expect(response.status).toBe(404);
    expect(await response.text()).toBe('');
    expect(JSON.parse(info.mock.calls[0][0]).status).toBe(404);
  } finally {
    info.mockRestore();
  }
});

test('preview traffic cannot clear browser challenges or cause browser IP bans', async () => {
  const request = new Request('https://velog.io/@writer/post', { headers: { 'x-forwarded-for': '192.0.2.1' } });
  const store = createMemoryRateLimitStore();
  const env = { RATE_LIMIT_ENABLED: 'true', RATE_LIMIT_MAX_REQUESTS: '1', RATE_LIMIT_STRIKE_LIMIT: '2' };
  const check = (preview: boolean) => applyRateLimit(request, { env, store, lookupCountry: () => 'US' },
    { enforce: true, preview });
  expect((await check(false)).limited).toBe(false);
  const challenge = await check(false);
  expect(challenge).toMatchObject({ limited: true, blocked: false });
  expect((await check(true)).limited).toBe(false);
  expect(await check(true)).toMatchObject({ limited: true, blocked: false });
  expect(await check(false)).toMatchObject({ limited: true, blocked: false, challenge: challenge.limited && challenge.challenge });
});

test('Redis isolates all preview counters from ordinary requests', async () => {
  const commands: string[][] = [];
  const store = createRedisRateLimitStore({}, () => ({
    async send(_, args) { commands.push(args); return [1, 1000, 0, '']; },
    async get() { return null; }, async set() {},
  }))!;
  const request = new Request('https://velog.io/@writer/post', { headers: { 'x-forwarded-for': '192.0.2.1' } });
  for (const preview of [true, false]) {
    await applyRateLimit(request, { env: { RATE_LIMIT_ENABLED: 'true' }, store }, { preview, enforce: true });
  }
  const keys = ['views', 'strikes', 'block', 'gate', 'observed'];
  expect(commands[0].slice(2, 7)).toEqual(keys.map(k => 'rl:{preview:192.0.2.1}:' + k));
  expect(commands[1].slice(2, 7)).toEqual(keys.map(k => 'rl:{192.0.2.1}:' + k));
  expect(commands.map(args => args[10])).toEqual(['0', '1']);
});

test('category previews share the feed metadata without SSR, post queries or tracking parameters', async () => {
  const { calls, run } = fixture();
  for (const [route, canonical, title] of [
    ['/', '/', '트렌딩'],
    ['/recent', '/recent', '최신 포스트'],
    ['/curated', '/curated', '추천 포스트'],
    ['/trending/day', '/trending/day', '오늘 트렌딩'],
    ['/trending/week', '/', '트렌딩'],
    ['/trending/month', '/trending/month', '이번 달 트렌딩'],
    ['/trending/year', '/trending/year', '올해 트렌딩'],
  ]) {
    const url = route + '?category=retrospective&utm_source=secret';
    const response = await run('facebookexternalhit/1.1', url);
    expect(response.status).toBe(200);
    const html = await response.text();
    const image = 'https://velog.io/og/categories/retrospective.png';
    expect(html).toContain('property="og:title" content="회고록 · ' + title + ' - velog"');
    expect(html).toContain('property="og:url" content="https://velog.io' + canonical + '?category=retrospective"');
    expect(html).toContain('property="og:image" content="' + image + '"');
    expect(html).toContain('name="twitter:image" content="' + image + '"');
    expect(html).toContain('<body></body>');
    expect(html).not.toMatch(/secret|<script|turnstile/i);
    const head = await run(slack, url, 'HEAD');
    expect(head.status).toBe(200);
    expect(head.body).toBeNull();
  }
  expect(calls).toHaveLength(0);
});

test('only known categories on public feed routes qualify for preview responses', async () => {
  const { run } = fixture();
  for (const url of ['/', '/?category=unknown', '/?category=x-4142', '/?category=ai&category=other',
    '/write?category=ai', '/graphql?category=ai', '/trending/bad?category=ai']) {
    expect((await run(slack, url)).status, url).toBe(403);
  }
  expect((await run('Mozilla/5.0', '/?category=retrospective')).status).toBe(403);
  expect((await run(slack, '/?category=ai', 'GET', { 'x-velog-pageview': '1' })).status).toBe(403);
  expect(await (await run('Twitterbot/1.0', '/?category=cs')).text()).toContain('/og/categories/computer-science.png');
  expect(await (await run(linkedin, '/?category=ai')).text()).toContain('property="og:image" content="https://velog.io/og/categories/ai.png"');
});

test('category cards remain available and log excess requests', async () => {
  const { calls, run } = fixture(post, 1);
  const info = spyOn(console, 'info').mockImplementation(() => {});
  try {
    await run();
    const res = await run('facebookexternalhit/1.1; kakaotalk-scrap/1.0', '/?category=retrospective');
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('회고록');
    expect(calls).toHaveLength(1);
    expect(JSON.parse(info.mock.calls[0][0])).toMatchObject({
      event: 'link_preview_rate_limit_exceeded', crawler: 'kakaotalk-scrap', status: 200,
    });
  } finally {
    info.mockRestore();
  }
});
