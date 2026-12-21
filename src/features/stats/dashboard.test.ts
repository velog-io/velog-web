import { expect, test } from 'bun:test';
import { dashboardHeight, dashboardUrl, sendDashboardTheme } from './dashboard';

const origin = 'https://analytics.velog.io';

test('dashboard receives only the initial theme and optional post ID', () => {
  expect(dashboardUrl('light')).toBe(origin + '/dashboard?theme=light');
  const postId = 'post+id&theme=light#fragment';
  const url = new URL(dashboardUrl('dark', postId));
  expect(url.origin + url.pathname).toBe(origin + '/dashboard');
  expect([...url.searchParams]).toEqual([['theme', 'dark'], ['postId', postId]]);
});

test('only the active dashboard can grow or shrink the iframe', () => {
  const source = {} as Window;
  const message = (height: unknown) => ({
    source, origin, data: { type: 'velog-analytics:resize', height },
  });
  expect(dashboardHeight(message(2400.2), source)).toBe(2401);
  expect(dashboardHeight(message(360), source)).toBe(360);
  for (const height of [0, -1, NaN, Infinity, 1e12, '250', null, undefined]) {
    expect(dashboardHeight(message(height), source)).toBeNull();
  }
  const event = message(640);
  expect(dashboardHeight(event, {} as Window)).toBeNull();
  expect(dashboardHeight({ ...event, source: null }, null)).toBeNull();
  expect(dashboardHeight({ ...event, origin: origin + '.example.org' }, source)).toBeNull();
  expect(dashboardHeight({ ...event, data: null }, source)).toBeNull();
  expect(dashboardHeight({ ...event, data: { type: 'resize', height: 640 } }, source)).toBeNull();
});

test('theme changes target only the analytics origin', () => {
  const calls: unknown[][] = [];
  const frame = { postMessage: (...args: unknown[]) => calls.push(args) } as unknown as Window;
  sendDashboardTheme(frame, 'dark');
  sendDashboardTheme(frame, 'light');
  expect(calls).toEqual([
    [{ type: 'velog-analytics:theme', theme: 'dark' }, origin],
    [{ type: 'velog-analytics:theme', theme: 'light' }, origin],
  ]);
});
