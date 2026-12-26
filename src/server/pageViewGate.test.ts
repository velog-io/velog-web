import { expect, test } from 'bun:test';
import { runInNewContext } from 'node:vm';
import { handleRequest } from '../../server';
import { createMemoryRateLimitStore } from './rateLimit';

function fixture(overrides: Record<string, string> = {}, defaultCountry: string | null = 'XD') {
  const env = {
    TURNSTILE_GATE_COUNTRIES: 'XA,CN,XC', TURNSTILE_GATE_TTL_SECONDS: '900',
    RATE_LIMIT_WINDOW_SECONDS: '30', RATE_LIMIT_MAX_REQUESTS: '32', RATE_LIMIT_EXEMPT_COUNTRIES: 'XD',
    RATE_LIMIT_STRIKE_LIMIT: '3', RATE_LIMIT_STRIKE_WINDOW_SECONDS: '600', RATE_LIMIT_BLOCK_SECONDS: '1800',
    RATE_LIMIT_DEBUG: 'true',
    NODE_ENV: 'production', TURNSTILE_GATE_MODE: 'enforce', TURNSTILE_GATE_SECRET: 'test',
    TURNSTILE_GATE_SITE_KEY: 'public', TURNSTILE_GATE_SECRET_KEY: 'secret', ...overrides,
  };
  let now = 1_700_000_000_000;
  let cookie = '';
  let verifications = 0;
  const rateLimit = { store: createMemoryRateLimitStore(), now: () => now };
  const run = (path = '/recent', init: RequestInit = {}, ip = '198.51.100.1', country = defaultCountry) => {
    const headers = new Headers({ cookie, 'x-forwarded-for': '192.0.2.8, ' + ip });
    new Headers(init.headers).forEach((value, name) => headers.set(name, value));
    const request = Object.assign(new Request('https://velog.io' + path, { ...init, headers }), { ip: '10.0.0.1' });
    return handleRequest(request, false, { fetch: async () => new Response('ok') }, {
      env, rateLimit, turnstile: {
        lookupCountry: () => country,
        verifier: async ({ token }) => { verifications++; return { success: token === 'ok' }; },
      },
    });
  };
  async function verify(token = 'ok') {
    const response = await run('/__challenge/verify', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token }),
    });
    if (response.ok) cookie = response.headers.get('set-cookie')!.split(';')[0];
    return response;
  }
  return { run, verify, advance: (ms: number) => { now += ms; }, calls: () => verifications };
}

test('ALB appends the real address. The IP endpoint and rate limit use the same hop', async () => {
  const { run } = fixture({ RATE_LIMIT_MAX_REQUESTS: '1' });
  const response = await run('/api/ip');
  expect(response.headers.get('cache-control')).toBe('private, no-store');
  expect(await response.json()).toEqual({ ip: '198.51.100.1' });
  expect((await run('/api/ip', { method: 'POST' })).status).toBe(405);
  expect((await run('/api/ip', { method: 'HEAD' })).body).toBeNull();
  expect((await run()).status).toBe(200);
  expect((await run('/', { headers: { 'x-forwarded-for': '203.0.113.10, 198.51.100.1' } })).status).toBe(429);
  expect((await run('/', {}, '198.51.100.2')).status).toBe(200);
  for (const [hops, ip] of [['0', '10.0.0.1'], ['2', '192.0.2.8']]) {
    expect(await (await fixture({ RATE_LIMIT_TRUSTED_HOPS: hops }).run('/api/ip')).json()).toEqual({ ip });
  }
});

for (const country of ['XA', 'CN', 'XC', 'XD']) {
  test(`${country}: documents and SPA navigations across page types share one IP limit`, async () => {
    const { run, verify } = fixture({}, country);
    if (country !== 'XD') {
      expect((await run('/@writer/article')).status).toBe(403);
      expect((await verify()).status).toBe(200);
    }

    const paths = [
      '/', '/recent', '/trending/week', '/search?q=react', '/tags', '/tags/react',
      '/@writer', '/@writer/posts', '/%40writer/posts', '/@writer/posts?tag=react',
      '/@writer/about', '/@writer/followers', '/@writer/followings',
      '/@writer/series', '/@writer/series/example', '/@writer/article',
    ];
    const document = { headers: { 'sec-fetch-dest': 'document' } };
    const spa = { headers: { 'x-velog-pageview': '1', 'sec-fetch-dest': 'empty' } };
    for (let i = 0; i < 32; i++) {
      const path = paths[i % paths.length];
      const navigation = i < paths.length ? document : spa;
      const response = await run(path, navigation);
      expect(response.status, path).toBe(navigation === document ? 200 : 204);
      expect(response.headers.get('x-ratelimit-remaining'), path).toBeNull();
    }
    const limited = await run('/@writer/series/example', spa);
    expect(limited.status).toBe(429);
    expect(await limited.text()).toContain('rate_limit_challenge_shown');
  });
}

test('the page view limit includes SPA navigation, excludes API, prefetch and HEAD, and persists until verification', async () => {
  const { run, advance, verify } = fixture();
  for (let i = 0; i < 31; i++) expect((await run(i % 2 ? '/@writer/post' : '/')).status).toBe(200);
  for (const path of ['/api/stats', '/graphql', '/_serverFn/abc', '/api/ip']) {
    expect((await run(path)).status).toBe(200);
  }
  for (const init of [{ method: 'HEAD' }, { headers: { 'sec-purpose': 'prefetch' } },
    { headers: { 'sec-fetch-dest': 'empty' } }, { method: 'POST' }] as RequestInit[]) {
    expect((await run('/search', init)).status).toBe(200);
  }
  const spa = { headers: { 'x-velog-pageview': '1', 'sec-fetch-dest': 'empty' } };
  expect((await run('/search', spa)).status).toBe(204);
  const limited = await run('/@writer/posts', spa);
  expect(limited.status).toBe(429);
  expect(limited.headers.has('retry-after')).toBe(false);
  expect(await limited.text()).toContain('rate_limit_challenge_shown');
  advance(31_000);
  expect((await run()).status).toBe(429);
  expect((await verify('bad')).status).toBe(403);
  expect((await run()).status).toBe(429);
  expect((await verify()).status).toBe(200);
  expect((await run()).status).toBe(200);
  expect((await run('/', { headers: { cookie: '' } })).status).toBe(429);
});

test('repeated violations outside the gate group trigger a temporary block', async () => {
  const { run, advance, calls, verify } = fixture({ RATE_LIMIT_MAX_REQUESTS: '1' }, 'JP');
  for (let i = 1; i <= 2; i++) {
    expect((await run()).status).toBe(200);
    for (let j = 0; j < 8; j++) expect(await (await run()).text()).toContain('rate_limit_challenge_shown');
    expect((await verify()).status).toBe(200);
  }
  expect((await run()).status).toBe(200);
  const banned = await run();
  expect(banned.status).toBe(429);
  expect(banned.headers.get('Retry-After')).toBe('1800');
  for (const field of ['limit', 'remaining', 'reset']) {
    expect(banned.headers.has('x-ratelimit-' + field)).toBe(false);
  }
  const html = await banned.text();
  for (const copy of ['일시적으로 접속이 제한되었습니다', 'contact@velog.io', 'rate_limit_blocked']) expect(html).toContain(copy);
  for (const detail of ['cf-widget', '198.51.100.1', '시간', '3번', '한도', '해제 시각']) expect(html).not.toContain(detail);
  expect((await verify()).status).toBe(429);
  expect(calls()).toBe(2);
  const api = await run('/api/stats');
  expect(api.headers.get('retry-after')).toBe('1800');
  expect(await api.json()).toEqual({ errors: [{ message: 'Too Many Requests', extensions: { code: 'RATE_LIMIT_BLOCKED' } }] });
  expect(await (await run('/@a/b', { headers: { cookie: '' } }, '198.51.100.1', 'CN')).text()).toContain('rate_limit_blocked');
  advance(1_798_999);
  expect((await run()).headers.get('retry-after')).toBe('2');
  advance(1_000);
  const last = await run('/recent', { method: 'HEAD' });
  expect(last.status).toBe(429);
  expect(last.headers.get('retry-after')).toBe('1');
  advance(1);
  expect((await run()).status).toBe(200);
});

test('single-country exemption protects documents and SPA checks until verification', async () => {
  const policy = { TURNSTILE_GATE_COUNTRIES: '!XD' };
  const spa = { headers: { 'x-velog-pageview': '1' } };
  for (const country of ['XA', 'XY', 'XX', 'ZZ', 'T1', null]) {
    const { run, verify, advance } = fixture(policy, country);
    expect((await run()).status).toBe(403);
    expect((await run('/tags', spa)).status).toBe(403);
    expect((await verify()).status).toBe(200);
    expect((await run()).status).toBe(200);
    expect((await run('/tags', spa)).status).toBe(204);
    advance(900_000);
    expect((await run('/tags', spa)).status).toBe(403);
  }
  const { run } = fixture({ ...policy, RATE_LIMIT_MAX_REQUESTS: '2' }, 'xd');
  expect((await run()).status).toBe(200);
  expect((await run('/tags', spa)).status).toBe(204);
  const challenge = await run();
  expect(challenge.status).toBe(429);
  expect(challenge.headers.has('retry-after')).toBe(false);
});

test.each(['XA', 'XC'])('%s: one country pass covers all page routes and SPA checks until expiry', async country => {
  const { run, verify, advance, calls } = fixture({}, country);
  const paths = [
    '/', '/recent', '/trending/week', '/tags/react', '/search?q=react&sort=new',
    '/@writer', '/@writer/posts', '/%40writer/posts', '/@writer/about', '/@writer/followers',
    '/@writer/followings', '/@writer/series', '/@writer/series/example', '/@writer/article',
    '/write', '/setting', '/register', '/policy/terms',
  ];
  const spa = { headers: { 'x-velog-pageview': '1', 'sec-fetch-dest': 'empty' } };
  for (const path of paths) {
    const response = await run(path);
    expect(response.status, path).toBe(403);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(await response.text()).toContain('value="' + path.replaceAll('&', '&amp;') + '"');
  }
  expect((await run('/@writer/posts', spa)).status).toBe(403);
  expect((await run('/search', { headers: { 'sec-purpose': 'prefetch' } })).status).toBe(403);
  expect((await verify()).status).toBe(200);
  for (const path of paths) expect((await run(path)).status, path).toBe(200);
  expect((await run('/tags/react', spa)).status).toBe(204);
  advance(899_000);
  expect((await run('/recent')).status).toBe(200);
  expect(calls()).toBe(1);
  advance(1_000);
  expect((await run('/tags/react', spa)).status).toBe(403);
});

test('rolling window drops only the oldest strike', async () => {
  const { run, advance, verify } = fixture({ RATE_LIMIT_MAX_REQUESTS: '1' }, 'XA');
  expect((await verify()).status).toBe(200);
  for (let i = 0; i < 3; i++) {
    expect((await run()).status).toBe(200);
    expect(await (await run()).text()).toContain('rate_limit_challenge_shown');
    expect((await verify()).status).toBe(200);
    if (i < 2) advance(300_000);
  }
  expect((await run()).status).toBe(200);
  expect(await (await run()).text()).toContain('rate_limit_blocked');
});

test('country gate expires and its events distinguish China and verified success', async () => {
  const { run, advance, verify } = fixture();
  const china = () => run('/@writer/article?private=query', {}, '198.51.100.1', 'CN');
  const challenge = await china();
  expect(challenge.status).toBe(403);
  const html = await challenge.text();
  const scripts = Array.from(html.matchAll(/<script>([\s\S]*?)<\/script>/g), m => m[1]).join('\n');
  const queue: IArguments[] = [];
  let success = false;
  let callback!: (token: string) => Promise<void>;
  const context = {
    dataLayer: queue, location: { origin: 'https://velog.io', replace() {} },
    document: { getElementById: () => ({ elements: { returnTo: { value: '/' } } }) },
    turnstile: { reset() {}, render(_: string, options: { callback: typeof callback }) { callback = options.callback; } },
    fetch: async () => Response.json({ ok: success, returnTo: '/' }), setTimeout() {},
  };
  Object.assign(context, { window: context });
  runInNewContext(scripts + '\nwindow.onVelogTurnstile();', context);
  const events = () => queue.filter(args => args[0] === 'event').map(args => args[1]);
  expect(events()).toEqual(['country_challenge_shown']);
  expect(queue[2][2].gate_country).toBe('CN');
  expect(queue[1][2].send_page_view).toBe(false);
  await callback('bad');
  expect(events()).toHaveLength(1);
  success = true;
  await callback('ok');
  expect(events()).toEqual(['country_challenge_shown', 'country_challenge_passed']);
  expect(JSON.stringify(queue)).not.toContain('private=query');
  expect((await verify()).headers.get('set-cookie')).toContain('Max-Age=900');
  advance(899_000);
  expect((await china()).status).toBe(200);
  advance(1_000);
  expect((await china()).status).toBe(403);
});

test('exempt and unknown IPs can keep verifying, with one observation per interval', async () => {
  for (const country of ['XD', null, 'XX', 'T1']) {
    const { run, verify, advance } = fixture({ RATE_LIMIT_MAX_REQUESTS: '1' }, country);
    for (let strike = 1; strike <= 9; strike++) {
      if (strike === 7) {
        expect((await run()).status).toBe(200); // Return to the original page with the proof.
        advance(1_800_000);
      }
      expect((await run()).status).toBe(200);
      const response = await run('/', { headers: { 'cf-ipcountry': 'CN' } });
      expect(response.status).toBe(429);
      const html = await response.text();
      expect(html).toContain('rate_limit_challenge_shown');
      expect(html.includes('rate_limit_would_block')).toBe(strike === 3 || strike === 9);
      expect((await verify()).status).toBe(200);
    }
  }
});

test('the country challenge itself never counts toward repeat violations', async () => {
  const { run, verify } = fixture({ RATE_LIMIT_MAX_REQUESTS: '1' }, 'CN');
  for (let i = 0; i < 8; i++) expect((await run('/@a/b')).status).toBe(403);
  expect((await verify()).status).toBe(200);
  for (let i = 0; i < 2; i++) {
    expect((await run('/@a/b')).status).toBe(200);
    expect(await (await run('/@a/b')).text()).toContain('rate_limit_challenge_shown');
    expect((await verify()).status).toBe(200);
  }
  expect((await run('/@a/b')).status).toBe(200);
  expect(await (await run('/@a/b')).text()).toContain('rate_limit_blocked');
});

test('a tab can fetch only the public widget config and renew after expiry', async () => {
  const { run, verify, advance } = fixture({}, 'XA');
  expect((await verify()).status).toBe(200);
  advance(900_000);
  expect((await run('/graphql')).status).toBe(403);
  const config = await run('/__challenge/config');
  expect(config.status).toBe(200);
  expect(config.headers.get('cache-control')).toBe('private, no-store');
  expect(await config.json()).toEqual({ siteKey: 'public', action: 'post_gate' });
  expect(config.headers.has('set-cookie')).toBe(false);
  expect((await verify('bad')).status).toBe(403);
  expect((await run('/graphql')).status).toBe(403);
  expect((await verify()).status).toBe(200);
  expect((await run('/graphql')).status).toBe(200);
  expect((await fixture({ TURNSTILE_GATE_MODE: 'off' }).run('/__challenge/config')).status).toBe(404);
});
