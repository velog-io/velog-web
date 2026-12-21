import { createHmac } from 'node:crypto';
import { describe, expect, test } from 'bun:test';
import {
  CHALLENGE_VERIFY_PATH,
  PASS_COOKIE_NAME,
  TURNSTILE_GATE_ACTION,
  VERIFY_FAILED_MESSAGE,
  countryIsTargeted,
  handleTurnstileGate,
  isGraphqlPath,
  isPostDetailPath,
  isSafeBypassPath,
  renderChallengePage,
  resetTurnstileGateForTests,
  sanitizeReturnTo,
  signPassCookie,
  toIpNetwork,
  userAgentFingerprint,
  verifyPassCookie,
  verifyTurnstileWithCloudflare,
  type FetchLike,
} from './turnstileGate';

const SECRET = 'gate-secret';
const NOW = 1_700_000_000_000;
const NOW_SEC = 1_700_000_000;

function cookieValue(overrides: Partial<{ exp: number; ip: string; ua: string }> = {}, secret = SECRET) {
  return signPassCookie({
    exp: NOW_SEC + 60,
    ip: '1.2.3.0/24',
    ua: userAgentFingerprint('TestUA'),
    ...overrides,
  }, secret);
}

function baseEnv(extra: Record<string, string | undefined> = {}) {
  return {
    TURNSTILE_GATE_MODE: 'enforce',
    TURNSTILE_GATE_SECRET: SECRET,
    TURNSTILE_GATE_SECRET_KEY: 'ts-secret',
    TURNSTILE_GATE_SITE_KEY: 'site-key',
    TURNSTILE_GATE_COUNTRIES: 'SG,CN',
    ...extra,
  };
}

describe('pass cookie', () => {
  test('signs and verifies the v1 payload, including failure reasons', () => {
    expect(userAgentFingerprint('')).toBe('e3b0c44298fc1c14');
    expect(userAgentFingerprint(null)).toBe('e3b0c44298fc1c14');
    const token = cookieValue();
    expect(token.startsWith('v1.')).toBe(true);
    expect(token.split('.').length).toBe(3);
    const ok = verifyPassCookie(token, SECRET, { ip: '1.2.3.0/24', ua: userAgentFingerprint('TestUA'), nowSec: NOW_SEC, bindIp: true });
    expect(ok.ok).toBe(true);

    expect(verifyPassCookie(null, SECRET, { ip: '1.2.3.0/24', ua: 'abc', nowSec: NOW_SEC, bindIp: true }).ok).toBe(false);
    expect(verifyPassCookie(undefined, '', { ip: 'x', ua: 'y', nowSec: NOW_SEC, bindIp: true })).toEqual({ ok: false, reason: 'no_secret' });
    expect(verifyPassCookie(null, SECRET, { ip: 'x', ua: 'y', nowSec: NOW_SEC, bindIp: true })).toEqual({ ok: false, reason: 'missing' });
    expect(verifyPassCookie('nope', SECRET, { ip: 'x', ua: 'y', nowSec: NOW_SEC, bindIp: true })).toEqual({ ok: false, reason: 'malformed' });
    expect(verifyPassCookie('v1.only', SECRET, { ip: 'x', ua: 'y', nowSec: NOW_SEC, bindIp: true })).toEqual({ ok: false, reason: 'malformed' });
    expect(verifyPassCookie('v1..sig', SECRET, { ip: 'x', ua: 'y', nowSec: NOW_SEC, bindIp: true })).toEqual({ ok: false, reason: 'malformed' });

    const [version, payload, signature] = token.split('.');
    const flipped = `${version}.${payload}.${signature.slice(0, -1)}${signature.endsWith('A') ? 'B' : 'A'}`;
    expect(verifyPassCookie(flipped, SECRET, { ip: '1.2.3.0/24', ua: userAgentFingerprint('TestUA'), nowSec: NOW_SEC, bindIp: true })).toEqual({ ok: false, reason: 'bad_signature' });
    expect(verifyPassCookie(token, 'other-secret', { ip: '1.2.3.0/24', ua: userAgentFingerprint('TestUA'), nowSec: NOW_SEC, bindIp: true })).toEqual({ ok: false, reason: 'bad_signature' });
    expect(verifyPassCookie(cookieValue({ exp: NOW_SEC }), SECRET, { ip: '1.2.3.0/24', ua: userAgentFingerprint('TestUA'), nowSec: NOW_SEC, bindIp: true })).toEqual({ ok: false, reason: 'expired' });
    expect(verifyPassCookie(token, SECRET, { ip: '9.9.9.0/24', ua: userAgentFingerprint('TestUA'), nowSec: NOW_SEC, bindIp: true })).toEqual({ ok: false, reason: 'ip_mismatch' });
    expect(verifyPassCookie(token, SECRET, { ip: '9.9.9.0/24', ua: userAgentFingerprint('TestUA'), nowSec: NOW_SEC, bindIp: false }).ok).toBe(true);
    expect(verifyPassCookie(token, SECRET, { ip: '1.2.3.0/24', ua: userAgentFingerprint('Other'), nowSec: NOW_SEC, bindIp: true })).toEqual({ ok: false, reason: 'ua_mismatch' });

    const encoded = token.split('.')[1] ?? '';
    const junk = Buffer.from('{"exp":"nope"}', 'utf8').toString('base64url');
    const signedJunk = `v1.${junk}.${createHmac('sha256', SECRET).update(`v1.${junk}`).digest('base64url')}`;
    expect(verifyPassCookie(signedJunk, SECRET, { ip: '1.2.3.0/24', ua: 'x', nowSec: NOW_SEC, bindIp: true })).toEqual({ ok: false, reason: 'malformed' });
    expect(encoded.length).toBeGreaterThan(0);
  });
});

describe('network and return path', () => {
  test('builds IPv4 /24 and IPv6 /48 labels', () => {
    expect(toIpNetwork('::ffff:1.2.3.4')).toBe('1.2.3.0/24');
    expect(toIpNetwork('1.2.3.4')).toBe('1.2.3.0/24');
    expect(toIpNetwork('2001:db8:1:2:3:4:5:6')).toBe('2001:db8:1::/48');
    expect(toIpNetwork('2001:0db8:0001::')).toBe('2001:db8:1::/48');
    expect(toIpNetwork('::1')).toBe('0:0:0::/48');
  });

  test('sanitizeReturnTo allows only a same-origin relative path', () => {
    expect(sanitizeReturnTo('/@user/hello?x=1')).toBe('/@user/hello?x=1');
    expect(sanitizeReturnTo('https://evil.test')).toBe('/');
    expect(sanitizeReturnTo('//evil.test')).toBe('/');
    expect(sanitizeReturnTo('/\\evil')).toBe('/');
    expect(sanitizeReturnTo('/foo\\bar')).toBe('/');
    expect(sanitizeReturnTo('/ok\nid')).toBe('/');
    expect(sanitizeReturnTo(`/${'a'.repeat(2048)}`)).toBe('/');
    expect(sanitizeReturnTo('')).toBe('/');
    expect(sanitizeReturnTo(null)).toBe('/');
    expect(sanitizeReturnTo('/safe')).toBe('/safe');
  });

  test('matches post detail and graphql paths only', () => {
    expect(isPostDetailPath('/@user/hello')).toBe(true);
    expect(isPostDetailPath('/%40user/hello')).toBe(true);
    expect(isPostDetailPath('/%40user/posts')).toBe(false);
    expect(isPostDetailPath('/@user/hello/')).toBe(true);
    expect(isPostDetailPath('/@user/posts')).toBe(false);
    expect(isPostDetailPath('/@user/posts/')).toBe(false);
    expect(isPostDetailPath('/@user/series')).toBe(false);
    expect(isPostDetailPath('/@user/about')).toBe(false);
    expect(isPostDetailPath('/@user/followers')).toBe(false);
    expect(isPostDetailPath('/@user/followings')).toBe(false);
    expect(isPostDetailPath('/@user/series/slug')).toBe(false);
    expect(isPostDetailPath('/user/hello')).toBe(false);
    expect(isGraphqlPath('/graphql')).toBe(true);
    expect(isGraphqlPath('/graphql/')).toBe(true);
    expect(isGraphqlPath('/graphql/extra')).toBe(false);
    expect(countryIsTargeted(null, ['SG'])).toBe(false);
    expect(countryIsTargeted('XX', ['SG', 'CN'])).toBe(false);
    expect(countryIsTargeted(null, ['*'])).toBe(true);
    expect(countryIsTargeted('US', ['*'])).toBe(true);
    expect(countryIsTargeted('sg', ['SG', 'CN'])).toBe(true);
  });
});

describe('challenge page', () => {
  test('is standalone turnstile HTML with no post body', () => {
    const html = renderChallengePage({ siteKey: 'site-key', returnTo: '/@user/hello', error: '<script>alert(1)</script>' });
    expect(html).toContain('https://challenges.cloudflare.com/turnstile/v0/api.js');
    expect(html).toContain('site-key');
    expect(html).toContain(TURNSTILE_GATE_ACTION);
    expect(html).toContain('noindex');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).not.toContain('SECRET_POST_BODY');
  });
});

const targeted = { env: baseEnv(), now: () => NOW, lookupCountry: () => 'SG' };

describe('gate middleware', () => {
  const post = (headers: HeadersInit = {}, path = '/@user/hello') => new Request(`http://localhost${path}`, { headers });

  test('default countries include VN, ID and TH and respect an explicit override', async () => {
    const env = baseEnv({ TURNSTILE_GATE_COUNTRIES: undefined });
    for (const country of ['SG', 'CN', 'VN', 'ID', 'TH']) {
      expect((await handleTurnstileGate(post(), { env, lookupCountry: () => country }))?.status).toBe(403);
    }
    expect((await handleTurnstileGate(post({}, '/%40user/hello'), { env, lookupCountry: () => 'ID' }))?.status).toBe(403);
    expect(await handleTurnstileGate(post(), { env, lookupCountry: () => 'KR' })).toBeNull();
    expect(await handleTurnstileGate(post(), { env: baseEnv(), lookupCountry: () => 'VN' })).toBeNull();
    expect((await handleTurnstileGate(post(), {
      env: baseEnv({ TURNSTILE_GATE_COUNTRIES: ' , ' }), lookupCountry: () => 'TH',
    }))?.status).toBe(403);
  });

  test('stays off unless enforce and only challenges targeted countries', async () => {
    const open = await handleTurnstileGate(post(), {
      env: { TURNSTILE_GATE_MODE: 'off' }, lookupCountry: () => { throw Error('unexpected lookup'); },
    });
    expect(open).toBeNull();

    const unitedStates = await handleTurnstileGate(post(), { env: baseEnv(), lookupCountry: () => 'US' });
    expect(unitedStates).toBeNull();

    const unknown = await handleTurnstileGate(post(), { env: baseEnv(), lookupCountry: () => null });
    expect(unknown).toBeNull();

    const blocked = await handleTurnstileGate(post({ 'user-agent': 'TestUA' }), targeted);
    expect(blocked?.status).toBe(403);
    expect(blocked?.headers.get('Cache-Control')).toBe('private, no-store');
    expect(blocked?.headers.get('X-Robots-Tag')).toBe('noindex');
    const html = await blocked?.text();
    expect(html).toContain('https://challenges.cloudflare.com/turnstile/v0/api.js');
    expect(html).toContain('value="/@user/hello"');
    expect(html).not.toContain('SECRET_POST_BODY');

    const head = await handleTurnstileGate(new Request('http://localhost/@user/hello', {
      method: 'HEAD',
    }), targeted);
    expect(head?.status).toBe(403);
    expect(await head?.text()).toBe('');
    expect(head?.headers.get('X-Robots-Tag')).toBe('noindex');
  });

  test('shadow mode logs and allows, and enforce without secrets degrades to log', async () => {
    const notes: string[] = [];
    const original = console.info;
    console.info = (...args: unknown[]) => {
      notes.push(args.map(String).join(' '));
    };
    try {
      const shadow = await handleTurnstileGate(post(), {
        lookupCountry: () => 'SG',
        env: baseEnv({ TURNSTILE_GATE_MODE: 'shadow' }),
        now: () => NOW,
      });
      expect(shadow).toBeNull();
      expect(notes.some((line) => line.includes('reason=missing'))).toBe(true);
    } finally {
      console.info = original;
    }

    resetTurnstileGateForTests();
    const warnings: string[] = [];
    const originalWarn = console.warn;
    console.warn = (...args: unknown[]) => {
      warnings.push(args.map(String).join(' '));
    };
    try {
      const degraded = await handleTurnstileGate(post(), {
        lookupCountry: () => 'SG',
        env: { TURNSTILE_GATE_MODE: 'enforce', TURNSTILE_GATE_COUNTRIES: 'SG' },
        now: () => NOW,
      });
      expect(degraded).toBeNull();
      expect(warnings.some((line) => line.includes('degrading to log'))).toBe(true);
    } finally {
      console.warn = originalWarn;
      resetTurnstileGateForTests();
    }
  });

  test('accepts a valid cookie, binds IP and user agent, and honors bypasses', async () => {
    const headers = {
      'user-agent': 'TestUA',
      'x-forwarded-for': '1.2.3.4',
      cookie: `${PASS_COOKIE_NAME}=${signPassCookie({ iat: NOW_SEC, exp: NOW_SEC + 60, ip: '1.2.3.0/24', ua: userAgentFingerprint('TestUA') }, SECRET)}`,
    };
    expect(await handleTurnstileGate(post(headers), targeted)).toBeNull();

    const otherIp = await handleTurnstileGate(post({ ...headers, 'x-forwarded-for': '9.9.9.9' }), targeted);
    expect(otherIp?.status).toBe(403);
    const unbound = await handleTurnstileGate(post({ ...headers, 'x-forwarded-for': '9.9.9.9' }), {
      lookupCountry: targeted.lookupCountry,
      env: baseEnv({ TURNSTILE_GATE_BIND_IP: 'false' }),
      now: () => NOW,
    });
    expect(unbound).toBeNull();

    const crawler = await handleTurnstileGate(post(), {
      ...targeted,
      isVerifiedCrawler: () => true,
    });
    expect(crawler).toBeNull();

    const loggedOut = await handleTurnstileGate(post({ cookie: 'access_token=abc' }), targeted);
    expect(loggedOut?.status).toBe(403);
    const loggedIn = await handleTurnstileGate(post({ cookie: 'access_token=abc' }), {
      lookupCountry: targeted.lookupCountry,
      env: baseEnv({ TURNSTILE_GATE_ALLOW_LOGGED_IN: 'yes' }),
      now: () => NOW,
    });
    expect(loggedIn?.status).toBe(403);

    const everyone = await handleTurnstileGate(post(), {
      lookupCountry: () => 'US',
      env: baseEnv({ TURNSTILE_GATE_COUNTRIES: '*' }),
      now: () => NOW,
    });
    expect(everyone?.status).toBe(403);
    const starUnknown = await handleTurnstileGate(post(), {
      env: baseEnv({ TURNSTILE_GATE_COUNTRIES: '*' }),
      now: () => NOW,
      lookupCountry: () => null,
    });
    expect(starUnknown?.status).toBe(403);
  });

  test('country checks leave non-page requests and challenge assets available', async () => {
    for (const path of ['/healthz', '/ads.txt', '/assets/app.js', '/favicon.ico', '/favicons/favicon-96x96.png',
      '/sitemap/sitemap.xml', '/api/stats', '/_serverFn/example']) {
      expect(await handleTurnstileGate(post({}, path), targeted), path).toBeNull();
    }
    expect(await handleTurnstileGate(new Request('http://localhost/search', { method: 'POST' }), targeted)).toBeNull();
    expect(await handleTurnstileGate(post({}, '/graphql'), {
      ...targeted, env: baseEnv({ TURNSTILE_GATE_PROTECT_GRAPHQL_PROXY: '0' }),
    })).toBeNull();
  });

  test('graphql challenge is JSON and can be disabled', async () => {
    const blocked = await handleTurnstileGate(new Request('http://localhost/graphql', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{"query":"{ __typename }"}',
    }), targeted);
    expect(blocked?.status).toBe(403);
    expect(await blocked?.json()).toEqual({
      errors: [{ message: 'Challenge required', extensions: { code: 'CHALLENGE_REQUIRED' } }],
    });

    const allowed = await handleTurnstileGate(new Request('http://localhost/graphql/', {
      method: 'POST',
    }), { ...targeted, env: baseEnv({ TURNSTILE_GATE_PROTECT_GRAPHQL_PROXY: '0' }) });
    expect(allowed).toBeNull();
  });
});

describe('POST /__challenge/verify', () => {
  test('rejects the wrong method and a disabled gate', async () => {
    const getOff = await handleTurnstileGate(new Request(`http://localhost${CHALLENGE_VERIFY_PATH}`), {
      env: { TURNSTILE_GATE_MODE: 'off' },
    });
    expect(getOff?.status).toBe(405);
    expect(getOff?.headers.get('Cache-Control')).toBe('private, no-store');

    const postOff = await handleTurnstileGate(new Request(`http://localhost${CHALLENGE_VERIFY_PATH}`, { method: 'POST' }), {
      env: baseEnv({ TURNSTILE_GATE_MODE: 'off' }),
    });
    expect(postOff?.status).toBe(404);

    const missing = await handleTurnstileGate(new Request(`http://localhost${CHALLENGE_VERIFY_PATH}`, { method: 'POST' }), {
      env: { TURNSTILE_GATE_MODE: 'enforce' },
    });
    expect(missing?.status).toBe(404);
  });

  test('sets vl_clear for JSON and redirects form submits', async () => {
    const verifier = async (input: { token: string; secret: string; ip: string }) => {
      expect(input).toEqual({ token: 'tok', secret: 'ts-secret', ip: '1.2.3.4' });
      return { success: true, action: TURNSTILE_GATE_ACTION };
    };
    const json = await handleTurnstileGate(new Request(`http://localhost${CHALLENGE_VERIFY_PATH}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-forwarded-for': '1.2.3.4',
        'user-agent': 'TestUA',
      },
      body: JSON.stringify({ token: 'tok', returnTo: 'https://evil.test' }),
    }), { env: baseEnv(), verifier, now: () => NOW });
    expect(json?.status).toBe(200);
    expect(await json?.json()).toEqual({ ok: true, returnTo: '/' });
    const cookie = json?.headers.get('set-cookie') ?? '';
    expect(cookie).toContain(`${PASS_COOKIE_NAME}=v1.`);
    expect(cookie).toContain('Path=/');
    expect(cookie).toContain('Max-Age=3600');
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Lax');
    expect(cookie).not.toContain('Domain=');
    expect(cookie).not.toContain('Secure');

    const issued = cookie.split(';')[0]?.slice(`${PASS_COOKIE_NAME}=`.length) ?? '';
    const passed = await handleTurnstileGate(new Request('http://localhost/@user/hello', {
      headers: {
        'x-forwarded-for': '1.2.3.9',
        'user-agent': 'TestUA',
        cookie: `${PASS_COOKIE_NAME}=${issued}`,
      },
    }), targeted);
    expect(passed).toBeNull();

    const form = await handleTurnstileGate(new Request(`http://localhost${CHALLENGE_VERIFY_PATH}`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', 'user-agent': 'TestUA' },
      body: 'token=tok&returnTo=%2F%40user%2Fhello',
    }), { env: baseEnv(), verifier: async () => ({ success: true }), now: () => NOW });
    expect(form?.status).toBe(302);
    expect(form?.headers.get('location')).toBe('/@user/hello');
    expect(form?.headers.get('set-cookie')).toContain('HttpOnly');

    const failed = await handleTurnstileGate(new Request(`http://localhost${CHALLENGE_VERIFY_PATH}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token: 'tok', returnTo: '/back' }),
    }), { env: baseEnv(), verifier: async () => ({ success: true, action: 'other' }), now: () => NOW });
    expect(failed?.status).toBe(403);
    expect(await failed?.json()).toEqual({ ok: false });
    expect(failed?.headers.get('set-cookie')).toBeNull();

    const formFailed = await handleTurnstileGate(new Request(`http://localhost${CHALLENGE_VERIFY_PATH}`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: 'token=&returnTo=/back',
    }), targeted);
    expect(formFailed?.status).toBe(403);
    expect(await formFailed?.text()).toContain(VERIFY_FAILED_MESSAGE);

    const production = await handleTurnstileGate(new Request(`http://localhost${CHALLENGE_VERIFY_PATH}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token: 'tok', returnTo: '/\\evil' }),
    }), {
      env: baseEnv({ NODE_ENV: 'production', TURNSTILE_GATE_TTL_SECONDS: '10' }),
      verifier: async () => ({ success: true, action: TURNSTILE_GATE_ACTION }),
      now: () => NOW,
    });
    const productionCookie = production?.headers.get('set-cookie') ?? '';
    expect(productionCookie).toContain('Domain=.velog.io');
    expect(productionCookie).toContain('Secure');
    expect(productionCookie).toContain('Max-Age=300');
    expect(await production?.json()).toEqual({ ok: true, returnTo: '/' });

    const cleared = await handleTurnstileGate(new Request(`http://localhost${CHALLENGE_VERIFY_PATH}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token: 'tok' }),
    }), {
      env: baseEnv({
        NODE_ENV: 'production',
        TURNSTILE_GATE_COOKIE_DOMAIN: '',
        TURNSTILE_GATE_COOKIE_SECURE: 'off',
        TURNSTILE_GATE_TTL_SECONDS: '99999999',
      }),
      verifier: async () => ({ success: true }),
      now: () => NOW,
    });
    const clearedCookie = cleared?.headers.get('set-cookie') ?? '';
    expect(clearedCookie).not.toContain('Domain=');
    expect(clearedCookie).not.toContain('Secure');
    expect(clearedCookie).toContain('Max-Age=604800');
  });

  test('rejects oversized bodies and calls siteverify with a 10s timeout', async () => {
    const oversized = await handleTurnstileGate(new Request(`http://localhost${CHALLENGE_VERIFY_PATH}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'content-length': '8193' },
      body: JSON.stringify({ token: 'tok' }),
    }), { env: baseEnv(), verifier: async () => ({ success: true }), now: () => NOW });
    expect(oversized?.status).toBe(400);

    const calls: Array<{ url: string; body: string; timeout: boolean }> = [];
    const fetchImpl: FetchLike = async (input, init) => {
      calls.push({
        url: String(input),
        body: String(init?.body),
        timeout: init?.signal !== undefined,
      });
      return Response.json({ success: true });
    };
    const verified = await verifyTurnstileWithCloudflare('tok', 'ts-secret', '1.2.3.4', fetchImpl);
    expect(verified).toEqual({ success: true, action: undefined });
    expect(calls[0]?.url).toBe('https://challenges.cloudflare.com/turnstile/v0/siteverify');
    expect(calls[0]?.body).toContain('secret=ts-secret');
    expect(calls[0]?.body).toContain('response=tok');
    expect(calls[0]?.body).toContain('remoteip=1.2.3.4');
    expect(calls[0]?.timeout).toBe(true);

    const failedFetch: FetchLike = async () => {
      throw new Error('network');
    };
    expect(await verifyTurnstileWithCloudflare('tok', 'ts-secret', 'unknown', failedFetch)).toEqual({ success: false });
  });
});

test('IPv6 cookie matches the fixture generated by both reference services', () => {
  const fixture = 'v1.eyJleHAiOjE3MDAwMDAwNjAsImlwIjoiMjAwMTpkYjg6MDo6LzQ4IiwidWEiOiJkNTEzY2M0N2JkN2MxZWIzIn0.vqbkAUUI37jFv4Yxe18o5gyY1961AR8O1p6Y4BE1Ut8';
  expect(toIpNetwork('fe80::1%eth0')).toBe('fe80:0:0::/48');
  expect(cookieValue({ ip: toIpNetwork('2001:DB8::1') })).toBe(fixture);
  expect(verifyPassCookie(fixture, SECRET, {
    nowSec: NOW_SEC, ip: toIpNetwork('2001:db8:0:1234::1'), ua: userAgentFingerprint('TestUA'), bindIp: true,
  }).ok).toBe(true);
});

test('page challenges and verification use only the dedicated gate widget', async () => {
  const env = baseEnv({
    VITE_TURNSTILE_SITE_KEY: 'publish-site', TURNSTILE_SITE_KEY: 'legacy-site', TURNSTILE_SECRET_KEY: 'publish-secret',
    TURNSTILE_GATE_SITE_KEY: ' gate-site ', TURNSTILE_GATE_SECRET_KEY: ' gate-widget-secret ',
  });
  const response = await handleTurnstileGate(new Request('https://example.com/@a/b'), { ...targeted, env });
  const html = await response?.text();
  expect(html).toContain('sitekey: "gate-site"');
  expect(html).not.toContain('gate-widget-secret');
  expect(html).not.toContain('publish-site');
  const verified = await handleTurnstileGate(new Request('https://example.com' + CHALLENGE_VERIFY_PATH, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: 'tok' }),
  }), {
    env,
    fetchImpl: async (_, init) => Response.json({
      success: (init?.body as URLSearchParams).get('secret') === 'gate-widget-secret', action: TURNSTILE_GATE_ACTION,
    }),
  });
  expect(verified?.status).toBe(200);
  expect(verified?.headers.get('set-cookie')).toContain(PASS_COOKIE_NAME);
});

test('verification rejects read errors, malformed JSON, overflow and excessive tokens locally', async () => {
  let calls = 0;
  const post = (body: BodyInit) => handleTurnstileGate(new Request('https://example.com' + CHALLENGE_VERIFY_PATH, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body,
  }), { env: baseEnv(), verifier: async () => { calls++; return { success: true }; } });
  for (const body of [
    '{', JSON.stringify({ token: 'x'.repeat(4097) }),
    new ReadableStream({ start(c) { c.error(new Error('disconnect')); } }),
    new ReadableStream({ start(c) { c.enqueue(Buffer.alloc(8000)); c.enqueue(Buffer.alloc(193)); c.close(); } }),
  ]) {
    const response = await post(body);
    expect(response?.status).toBe(400);
    expect(response?.headers.get('cache-control')).toBe('private, no-store');
    expect(response?.headers.has('set-cookie')).toBe(false);
  }
  expect(calls).toBe(0);
  expect((await post(JSON.stringify({ token: 'x'.repeat(4096) })))?.status).toBe(200);
  expect(calls).toBe(1);
});

test('siteverify aborts both delayed headers and delayed body reads', async () => {
  for (const phase of ['headers', 'body']) {
    let aborted = false;
    const delayed: FetchLike = async (_, init) => {
      const signal = init!.signal!;
      signal.addEventListener('abort', () => { aborted = true; });
      if (phase === 'headers') return new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)));
      return new Response(new ReadableStream({
        start(c) { signal.addEventListener('abort', () => c.error(signal.reason)); },
      }));
    };
    expect(await verifyTurnstileWithCloudflare('t', 's', 'unknown', delayed, 10)).toEqual({ success: false });
    expect(aborted).toBe(true);
  }
});

test('direct verification and pass checking share the normalized transport IP', async () => {
  const env = baseEnv();
  const issued = await handleTurnstileGate(Object.assign(new Request('https://example.com' + CHALLENGE_VERIFY_PATH, {
    method: 'POST', body: 'token=ok', headers: { 'x-forwarded-for': ' , ' },
  }), { ip: '::ffff:192.0.2.3' }), { env, now: () => NOW, verifier: async ({ ip }) => ({ success: ip === '192.0.2.3' }) });
  expect(issued?.status).toBe(302);
  const cookie = issued!.headers.get('set-cookie')!.split(';')[0];
  const check = (ip: string) => handleTurnstileGate(Object.assign(new Request('https://example.com/@a/b', {
    headers: { cookie },
  }), { ip }), { ...targeted, env });
  expect(await check('192.0.2.4')).toBeNull();
  expect((await check('192.0.3.4'))?.status).toBe(403);
});

test('discovery files always bypass the gate', async () => {
  for (const path of ['/robots.txt', '/llms.txt']) {
    expect(isSafeBypassPath(path)).toBe(true);
    const request = new Request('https://velog.io' + path);
    expect(await handleTurnstileGate(request, targeted)).toBeNull();
  }
});
