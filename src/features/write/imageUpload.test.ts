import { describe, expect, test } from 'bun:test';
import { getConfiguredUploadUrl, selectUploadHost } from './imageUpload';

describe('selectUploadHost', () => {
  test('prefers explicit hosts and otherwise uses the proxy host', () => {
    expect(
      selectUploadHost({
        viteApiV2Host: 'https://vite.example/',
        apiV2Host: 'https://api.example',
        proxyHost: 'http://127.0.0.1:3100/proxy/v2',
      }),
    ).toBe('https://vite.example');
    expect(selectUploadHost({ apiV2Host: 'https://api.example/' })).toBe('https://api.example');
    expect(selectUploadHost({ viteApiHost: 'https://files.example' })).toBe('https://files.example');
    expect(selectUploadHost({ proxyHost: 'http://127.0.0.1:3100/proxy/v2/' })).toBe(
      'http://127.0.0.1:3100/proxy/v2',
    );
    expect(selectUploadHost({})).toBeNull();
  });

  test('stays unset when proxy mode is off and no host is configured', () => {
    expect(getConfiguredUploadUrl()).toBeNull();
  });
});
