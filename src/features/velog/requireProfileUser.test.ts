import { afterEach, expect, test } from 'bun:test';
import { existsSync } from 'node:fs';
import { notFound } from '@tanstack/react-router';
import { requireProfileUser } from './requireProfileUser';

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
});

function mockGraphql(body: unknown) {
  globalThis.fetch = (async (_input: RequestInfo | URL) => Response.json(body)) as typeof fetch;
}

test('a missing profile triggers the router 404', async () => {
  mockGraphql({ data: { user: null } });
  await expect(requireProfileUser('missing')).rejects.toEqual(notFound());
});

test('an existing user can have an empty profile', async () => {
  const user = {
    id: '1',
    username: 'empty',
    is_trusted_writer: false,
    profile: { id: '2', display_name: 'Empty', short_bio: '', thumbnail: null, profile_links: null },
    followers_count: 0,
    followings_count: 0,
    is_followed: false,
  };
  mockGraphql({ data: { user } });
  expect(await requireProfileUser('empty')).toEqual(user);
});

test('failed or malformed profile lookups are errors, not missing users', async () => {
  mockGraphql({ data: { user: null }, errors: [{ message: 'Service unavailable' }] });
  await expect(requireProfileUser('velopert')).rejects.toThrow('Service unavailable');

  mockGraphql({ data: {} });
  await expect(requireProfileUser('velopert')).rejects.toThrow('Invalid GraphQL user field');

  mockGraphql({ data: { user: {} } });
  await expect(requireProfileUser('velopert')).rejects.toThrow('Invalid GraphQL user field');
});

const serverEntry = import.meta.dir + '/../../../dist/server/server.js';
test.skipIf(!existsSync(serverEntry))('missing profile tabs return HTTP 404 without profile metadata', async () => {
  const { default: handler } = await import(serverEntry);
  mockGraphql({ data: { user: null } });
  for (const tab of ['posts', 'posts?tag=react', 'series', 'about', 'followers', 'followings']) {
    const response = await handler.fetch(new Request(`https://velog.io/@missing/${tab}`));
    const html = await response.text();
    expect(response.status).toBe(404);
    expect(html).not.toContain('missing.log');
  }
});
