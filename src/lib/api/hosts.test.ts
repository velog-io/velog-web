import { describe, expect, test } from 'bun:test';
import { getApiCacheHost, getApiV3Host, proxyBootstrapValue, resolveApiHost } from './client';

describe('resolveApiHost', () => {
  test('keeps the production hosts when proxy mode is off', () => {
    expect(resolveApiHost({ endpoint: 'v3', env: {} })).toBe('https://v3.velog.io');
    expect(resolveApiHost({ endpoint: 'cache', env: {} })).toBe('https://cache.velcdn.com');
    expect(getApiV3Host()).toBe('https://v3.velog.io');
    expect(getApiCacheHost()).toBe('https://cache.velcdn.com');
    expect(proxyBootstrapValue()).toBe(0);
  });

  test('uses the local proxy on the server when VELOG_LOCAL_PROXY=1', () => {
    expect(resolveApiHost({ endpoint: 'v3', env: { VELOG_LOCAL_PROXY: '1' } })).toBe(
      'http://127.0.0.1:3100/proxy/v3',
    );
    expect(resolveApiHost({ endpoint: 'v3', env: { VELOG_LOCAL_PROXY: '1', PORT: '3200' } })).toBe(
      'http://127.0.0.1:3200/proxy/v3',
    );
    expect(resolveApiHost({ endpoint: 'cache', env: { VELOG_LOCAL_PROXY: '1' } })).toBe(
      'http://127.0.0.1:3100/proxy/cache',
    );
    expect(resolveApiHost({ endpoint: 'cache', env: { VELOG_LOCAL_PROXY: '1', PORT: '3200' } })).toBe(
      'http://127.0.0.1:3200/proxy/cache',
    );
  });

  test('SSR and browser use the actual Vite listener even when the default port is busy', () => {
    const env = { VELOG_LOCAL_PROXY: '1', VELOG_DEV_PROXY_ORIGIN: 'http://[::1]:3001', PORT: '3000' };
    const browser = { hostname: 'localhost', origin: 'http://localhost:3001', proxyFlag: 1 };
    for (const endpoint of ['v3', 'cache'] as const) {
      expect(resolveApiHost({ endpoint, env })).toBe(`http://[::1]:3001/proxy/${endpoint}`);
      expect(resolveApiHost({ endpoint, browser })).toBe(`http://localhost:3001/proxy/${endpoint}`);
    }
    expect(resolveApiHost({ endpoint: 'v3', env: { ...env, VELOG_LOCAL_PROXY: '0' } })).toBe('https://v3.velog.io');
  });

  test('explicit API host overrides win over proxy mode', () => {
    expect(
      resolveApiHost({
        endpoint: 'v3',
        env: { VELOG_LOCAL_PROXY: '1', API_V3_HOST: 'https://custom.example/v3/' },
      }),
    ).toBe('https://custom.example/v3');
    expect(
      resolveApiHost({
        endpoint: 'v3',
        env: { VELOG_LOCAL_PROXY: '1' },
        viteEnv: { VITE_API_V3_HOST: 'https://v3.example' },
        browser: { hostname: 'localhost', origin: 'http://localhost:3100', proxyFlag: 1 },
      }),
    ).toBe('https://v3.example');
    expect(
      resolveApiHost({
        endpoint: 'cache',
        env: { VELOG_LOCAL_PROXY: '1', API_CACHE_HOST: 'https://cache.example/root/' },
      }),
    ).toBe('https://cache.example/root');
    expect(
      resolveApiHost({
        endpoint: 'cache',
        env: { VELOG_LOCAL_PROXY: '1' },
        viteEnv: { VITE_API_CACHE_HOST: 'https://cache.vite.example' },
      }),
    ).toBe('https://cache.vite.example');
  });

  test('browser localhost uses the page origin only when proxy mode is enabled', () => {
    expect(
      resolveApiHost({
        endpoint: 'v3',
        env: {},
        browser: { hostname: 'localhost', origin: 'http://localhost:3100', proxyFlag: 1 },
      }),
    ).toBe('http://localhost:3100/proxy/v3');
    expect(
      resolveApiHost({
        endpoint: 'v3',
        env: { VELOG_LOCAL_PROXY: '1' },
        viteEnv: { VITE_VELOG_LOCAL_PROXY: '1' },
        browser: { hostname: '127.0.0.1', origin: 'http://127.0.0.1:3000/' },
      }),
    ).toBe('http://127.0.0.1:3000/proxy/v3');
    expect(
      resolveApiHost({
        endpoint: 'cache',
        browser: { hostname: 'localhost', origin: 'http://localhost:3100', proxyFlag: 1 },
      }),
    ).toBe('http://localhost:3100/proxy/cache');
    expect(
      resolveApiHost({
        endpoint: 'v3',
        browser: { hostname: 'localhost', origin: 'http://localhost:3100' },
      }),
    ).toBe('https://v3.velog.io');
    expect(
      resolveApiHost({
        endpoint: 'v3',
        viteEnv: { VITE_VELOG_LOCAL_PROXY: '1' },
        browser: { hostname: 'velog.io', origin: 'https://velog.io', proxyFlag: 1 },
      }),
    ).toBe('https://v3.velog.io');
  });
});
