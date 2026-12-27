import { afterEach, expect, test } from 'bun:test';
import {
  getNotifications,
  markNotificationsNoticed,
  readAllNotifications,
  readNotifications,
  removeAllNotifications,
} from './notifications';

const originalFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = originalFetch; });

test('notification writes use separate 204 endpoints and only individual reads send IDs', async () => {
  const requests: unknown[] = [];
  globalThis.fetch = (async (url, init) => {
    requests.push([new URL(String(url)).pathname, init?.method, init?.body && JSON.parse(String(init.body))]);
    return new Response(null, { status: 204 });
  }) as typeof fetch;
  const id = 'cbcf8913-e8be-457b-a4d9-9d65bcbdc9e8';
  await markNotificationsNoticed();
  await readNotifications([id]);
  await readAllNotifications();
  await removeAllNotifications();
  expect(requests).toEqual([
    ['/api/notifications/v3/noticed', 'POST', undefined],
    ['/api/notifications/v3/read', 'POST', { notification_ids: [id] }],
    ['/api/notifications/v3/read-all', 'POST', undefined],
    ['/api/notifications/v3', 'DELETE', undefined],
  ]);
});

test('failed requests do not masquerade as empty pages or successful mutations', async () => {
  globalThis.fetch = (async (_url) => Response.json({ message: 'Invalid cursor' }, { status: 400 })) as typeof fetch;
  await expect(getNotifications({ cursor: 'missing' })).rejects.toMatchObject({ status: 400 });
  globalThis.fetch = (async (_url) => Response.json({}, { status: 401 })) as typeof fetch;
  await expect(readNotifications(['1'])).rejects.toMatchObject({ status: 401 });
  globalThis.fetch = (async (_url) => Response.json({})) as typeof fetch;
  await expect(getNotifications()).rejects.toThrow();
  await expect(removeAllNotifications()).rejects.toThrow();
});
