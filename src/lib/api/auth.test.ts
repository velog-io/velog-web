import { afterEach, describe, expect, test } from 'bun:test';
import {
  redeemEmailCode,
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
    return new Response(body == null ? null : JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;
  return calls;
}

describe('auth api', () => {
  test('builds the v3 social redirect url', () => {
    expect(getSocialRedirectUrl('github')).toBe(
      'https://v3.velog.io/api/auth/v3/social/redirect/github',
    );
    expect(getSocialRedirectUrl('google', '/@velog/posts')).toBe(
      'https://v3.velog.io/api/auth/v3/social/redirect/google?next=%2F%40velog%2Fposts',
    );
  });

  test('sendAuthEmail posts to /api/auth/v3/sendmail', async () => {
    const calls = mockFetch({ registered: false });
    await expect(sendAuthEmail('user@velog.io', 'access_token=abc')).resolves.toEqual({
      registered: false,
    });
    expect(calls[0]?.url).toBe('https://v3.velog.io/api/auth/v3/sendmail');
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
    await socialRegister({ displayName: profile.name ?? '', username: 'tester', shortBio: '' });
    expect(calls.map(({ url, init }) => [url, init.method, init.credentials])).toEqual([
      ['https://v3.velog.io/api/auth/v3/social/profile', 'GET', 'include'],
      ['https://v3.velog.io/api/auth/v3/social/register', 'POST', 'include'],
    ]);
  });

  test('redeems either email link by response type and excludes login tokens from UI state', async () => {
    const signup = { type: 'register', email: 'user@velog.io', register_token: 'token' } as const;
    const calls = mockFetch(signup);
    await expect(redeemEmailCode('code 1')).resolves.toEqual(signup);
    expect(calls[0]?.url).toBe('https://v3.velog.io/api/auth/v3/code/code%201');
    expect(calls[0]?.init.method).toBe('GET');
    mockFetch({ type: 'login', tokens: { access_token: 'token' } });
    await expect(redeemEmailCode('abc')).resolves.toEqual({ type: 'login' });
    mockFetch({ type: 'register' });
    await expect(redeemEmailCode('bad')).rejects.toThrow();
    mockFetch({ name: 'EXPIRED_CODE', message: 'Expired' }, 410);
    await expect(redeemEmailCode('expired')).rejects.toMatchObject({ status: 410, body: { name: 'EXPIRED_CODE' } });
  });

  test('localEmailRegister and socialRegister send snake_case bodies', async () => {
    const calls = mockFetch({ id: '1' });
    await localEmailRegister({
      registerToken: 'reg',
      form: { displayName: '벨로그', username: 'velog', shortBio: 'hi' },
    });
    expect(calls[0]?.url).toBe('https://v3.velog.io/api/auth/v3/register/local');
    expect(JSON.parse(String(calls[0]?.init.body))).toEqual({
      register_token: 'reg',
      form: { display_name: '벨로그', username: 'velog', short_bio: 'hi' },
    });

    await socialRegister({ displayName: '벨로그', username: 'velog', shortBio: 'hi' });
    expect(calls[1]?.url).toBe('https://v3.velog.io/api/auth/v3/social/register');
    expect(JSON.parse(String(calls[1]?.init.body))).toEqual({
      display_name: '벨로그',
      username: 'velog',
      short_bio: 'hi',
    });
  });

  test('logoutApi posts and accepts an empty body', async () => {
    const calls = mockFetch(null, 204);
    await expect(logoutApi()).resolves.toBeUndefined();
    expect(calls[0]?.url).toBe('https://v3.velog.io/api/auth/v3/logout');
    expect(calls[0]?.init.method).toBe('POST');
  });
});
