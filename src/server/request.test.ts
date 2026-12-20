import { expect, test } from 'bun:test';
import { handleRequest, serverConfig } from '../../server';

test('proxy mode defaults to loopback and honors explicit HOST', () => {
  expect(serverConfig({}).hostname).toBe('0.0.0.0');
  expect(serverConfig({ VELOG_LOCAL_PROXY: '1' }).hostname).toBe('127.0.0.1');
  expect(serverConfig({ VELOG_LOCAL_PROXY: '1', HOST: 'localhost' }).hostname).toBe('localhost');
});

test('bad URL escapes and disabled proxy requests stop before SSR', async () => {
  const ssr = { fetch: async () => new Response('unexpected') };
  for (const [path, status] of [['/%zz', 400], ['/proxy/v3/graphql', 404], ['/proxy/unknown', 404]] as const) {
    const response = await handleRequest(new Request('http://localhost' + path), false, ssr);
    expect(response.status).toBe(status);
  }
});
