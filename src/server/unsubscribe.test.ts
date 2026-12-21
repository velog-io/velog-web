import { afterEach, expect, test } from 'bun:test';
import { unsubscribeNotifications } from './unsubscribe';

const originalFetch = globalThis.fetch;
const cookie = 'access_token=test-session';
afterEach(() => { globalThis.fetch = originalFetch; });

function mockSettings(currentUser: unknown, result?: unknown) {
  const mutations: unknown[] = [];
  globalThis.fetch = (async (url, init) => {
    expect(String(url)).toEndWith('/graphql');
    expect(new Headers(init?.headers).get('cookie')).toBe(cookie);
    const { query, variables } = JSON.parse(String(init?.body));
    if (query.includes('query currentUser')) return Response.json({ data: { currentUser } });
    expect(query).toContain('mutation updateEmailRules');
    mutations.push(variables.input);
    return Response.json({ data: { updateEmailRules: result } });
  }) as typeof fetch;
  return mutations;
}

test('unsubscribe disables only comment mail for the account that confirmed', async () => {
  for (const promotion of [true, false]) {
    const rules = { email_notification: true, email_promotion: promotion };
    const mutations = mockSettings({ id: 'a', user_meta: rules }, { ...rules, email_notification: false });
    expect(await unsubscribeNotifications('a', cookie)).toBe('unsubscribed');
    expect(mutations).toEqual([{ notification: false, promotion }]);
  }
});

test('missing or changed sessions and disabled notifications cause no writes', async () => {
  const mutations = mockSettings({ id: 'other', user_meta: { email_notification: false } });
  expect(await unsubscribeNotifications('a', undefined)).toBe('session-changed');
  expect(await unsubscribeNotifications('a', cookie)).toBe('session-changed');
  expect(await unsubscribeNotifications('other', cookie)).toBe('already-off');
  expect(mutations).toEqual([]);
});

test('unsubscribe never guesses missing settings or reports an unconfirmed update as successful', async () => {
  const mutations = mockSettings({ id: 'a', user_meta: null });
  await expect(unsubscribeNotifications('a', cookie)).rejects.toThrow('Missing email preferences');
  expect(mutations).toEqual([]);
  mockSettings({ id: 'a', user_meta: { email_notification: true, email_promotion: true } }, null);
  await expect(unsubscribeNotifications('a', cookie)).rejects.toThrow('Failed to disable');
});
