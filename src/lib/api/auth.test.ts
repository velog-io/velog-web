import { afterEach, describe, expect, test } from 'bun:test';
import {
  emailCodeLogin,
  getRegisterToken,
  getSocialProfile,
  getSocialRedirectUrl,
  localEmailRegister,
  logoutApi,
  sendAuthEmail,
  socialRegister,
} from './auth';

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
  delete (globalThis as { window?: unknown }).window;
});

function mockFetch(body: unknown, status = 200) {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  globalThis.fetch = (async (url: string, init: RequestInit = {}) => {
    calls.push({ url, init });
    return new Response(body == null ? '' : JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;
  return calls;
}

describe('auth api', () => {
  test('builds the v2 social redirect url', () => {
    expect(getSocialRedirectUrl('github')).toBe(
      'https://v2.velog.io/api/v2/auth/social/redirect/github',
    );
    expect(getSocialRedirectUrl('google', '/@velog/posts')).toBe(
      'https://v2.velog.io/api/v2/auth/social/redirect/google?next=%2F%40velog%2Fposts',
    );
  });

  test('sendAuthEmail posts to /api/v2/auth/sendmail', async () => {
    const calls = mockFetch({ registered: false });
    await expect(sendAuthEmail('user@velog.io', 'access_token=abc')).resolves.toEqual({
      registered: false,
    });
    expect(calls[0]?.url).toBe('https://v2.velog.io/api/v2/auth/sendmail');
    expect(calls[0]?.init.method).toBe('POST');
    expect(calls[0]?.init.credentials).toBe('omit');
    expect(JSON.parse(String(calls[0]?.init.body))).toEqual({ email: 'user@velog.io' });
    expect((calls[0]?.init.headers as Record<string, string>).Cookie).toBe('access_token=abc');
  });

  test('uses credentials include in the browser', async () => {
    (globalThis as { window?: unknown }).window = {};
    const calls = mockFetch({ registered: true });
    await sendAuthEmail('user@velog.io');
    expect(calls[0]?.init.credentials).toBe('include');
  });

  test('social signup uses the API host cookie for both profile and submission', async () => {
    (globalThis as { window?: unknown }).window = {};
    const calls = mockFetch({ email: 'user@example.com', name: '테스트' });
    const profile = await getSocialProfile();
    await socialRegister({ displayName: profile.name, username: 'tester', shortBio: '' });
    expect(calls.map(({ url, init }) => [url, init.method, init.credentials])).toEqual([
      ['https://v2.velog.io/api/v2/auth/social/profile', 'GET', 'include'],
      ['https://v2.velog.io/api/v2/auth/social/register', 'POST', 'include'],
    ]);
  });

  test('getRegisterToken and emailCodeLogin hit the code endpoint', async () => {
    const calls = mockFetch({ email: 'user@velog.io', register_token: 'token' });
    await expect(getRegisterToken('code 1')).resolves.toEqual({
      email: 'user@velog.io',
      register_token: 'token',
    });
    expect(calls[0]?.url).toBe('https://v2.velog.io/api/v2/auth/code/code%201');

    calls.length = 0;
    await emailCodeLogin('abc');
    expect(calls[0]?.url).toBe('https://v2.velog.io/api/v2/auth/code/abc');
    expect(calls[0]?.init.method).toBe('GET');
  });

  test('localEmailRegister and socialRegister send snake_case bodies', async () => {
    const calls = mockFetch({ id: '1' });
    await localEmailRegister({
      registerToken: 'reg',
      form: { displayName: '벨로그', username: 'velog', shortBio: 'hi' },
    });
    expect(calls[0]?.url).toBe('https://v2.velog.io/api/v2/auth/register/local');
    expect(JSON.parse(String(calls[0]?.init.body))).toEqual({
      register_token: 'reg',
      form: { display_name: '벨로그', username: 'velog', short_bio: 'hi' },
    });

    await socialRegister({ displayName: '벨로그', username: 'velog', shortBio: 'hi' }, 'cookie=1');
    expect(calls[1]?.url).toBe('https://v2.velog.io/api/v2/auth/social/register');
    expect(JSON.parse(String(calls[1]?.init.body))).toEqual({
      display_name: '벨로그',
      username: 'velog',
      short_bio: 'hi',
    });
  });

  test('logoutApi posts and accepts an empty body', async () => {
    const calls = mockFetch(null, 204);
    await expect(logoutApi()).resolves.toBeUndefined();
    expect(calls[0]?.url).toBe('https://v2.velog.io/api/v2/auth/logout');
    expect(calls[0]?.init.method).toBe('POST');
  });
});
