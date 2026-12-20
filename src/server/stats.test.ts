import { expect, test } from 'bun:test';
import { createStatsCache } from './statsCache';
import { statsApi } from './stats';
import { buildReports, parseReports, type Scope } from './analytics';

const user = { id: 'u1', username: 'kim', profile: { thumbnail: null } };
const post = { id: 'p1', url_slug: '한글', title: 'my post', user };
function fixture(viewer: typeof user | null = user) {
  const calls: Scope[] = [];
  const deps = {
    enabled: true,
    requestViewer: async () => viewer,
    findPost: async () => post,
    read: createStatsCache(async (scope: Scope) => {
      calls.push(scope);
      return { daily: [], pages: [], sources: [], totals: { views: 123, users: 4 } };
    }),
  };
  return {
    calls, deps,
    get: (query = '') => statsApi(new Request('https://velog.io/api/stats?' + query), deps),
  };
}

test('disabled stats skip session lookup and reporting', async () => {
  const owner = fixture();
  owner.deps.enabled = false;
  owner.deps.requestViewer = async () => { throw new Error('Unexpected session lookup'); };
  const response = await owner.get('view=summary');
  expect(response.status).toBe(404);
  expect(await response.json()).toEqual({ error: 'STATS_DISABLED' });
  expect(response.headers.get('cache-control')).toBe('private, no-store');
  expect(owner.calls).toHaveLength(0);
});

test('guest, spoofed selectors and another account cannot query a private report', async () => {
  expect((await fixture(null).get()).status).toBe(401);
  const other = fixture({ ...user, id: 'u2', username: 'kim2' });
  for (const query of ['postId=p1', 'slug=한글']) {
    const result = await other.get(query);
    expect(result.status).toBe(404);
    expect(result.headers.get('cache-control')).toBe('private, no-store');
    expect(await result.text()).not.toContain('my post');
  }
  expect(other.calls).toHaveLength(0);
  const owner = fixture();
  for (const query of ['view=posts&postId=p1', 'view=other', 'username=kim2', 'path=/@kim2/a', 'slug=..%2Ftest', 'days=999',
    'days=7&days=90', 'postId=p1&slug=test', 'postId=', 'slug=']) {
    expect((await owner.get(query)).status).toBe(400);
  }
  expect((await owner.get('postId=missing')).status).toBe(404);
  expect(owner.calls).toHaveLength(0);
});

test('only the active account and the canonical post can determine report scope', async () => {
  const owner = fixture();
  for (const query of ['', 'postId=p1&days=7', 'slug=한글&days=90']) {
    const response = await owner.get(query);
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(response.headers.get('vary')).toBe('Cookie');
  }
  expect(owner.calls).toEqual([
    { username: 'kim', days: 30, slug: undefined },
    { username: 'kim', days: 7, slug: '한글' },
    { username: 'kim', days: 90, slug: '한글' },
  ]);
  owner.deps.requestViewer = async () => { throw new Error('secret'); };
  const error = await owner.get();
  expect(error.status).toBe(503);
  expect(await error.text()).not.toContain('secret');
  expect(owner.calls.length).toBe(3);
});

test('GA filters respect username boundaries, slug encoding and Seoul dates', () => {
  const scope = { username: 'kim', days: 7 } as const;
  const { dates, requests } = buildReports(scope, Date.parse('2026-01-01T15:00:00Z'));
  expect(dates.at(-1)).toBe('2026-01-02');
  expect(dates[0]).toBe('2025-12-27');
  for (const report of requests) {
    for (const { filter: { stringFilter: f } } of report.dimensionFilter.orGroup.expressions) {
      expect(f.caseSensitive).toBe(true);
      expect(f.value).toMatch(f.matchType === 'EXACT' ? /^\/(?:@|%40)kim$/ : /^\/(?:@|%40)kim\/$/);
    }
  }
  const detail = buildReports({ ...scope, slug: post.url_slug });
  expect(detail.requests).toHaveLength(3);
  const filters = detail.requests[0].dimensionFilter.orGroup.expressions.map(e => e.filter.stringFilter);
  expect(filters.every(f => f.matchType === 'EXACT')).toBe(true);
  expect(filters.map(f => f.value)).toContain('/%40kim/' + encodeURIComponent(post.url_slug));
});

test('reports keep distinct totals, fill gaps, discard foreign paths and strip referrer details', () => {
  const row = (value: string, views: number, users = 0) => ({
    dimensionValues: [{ value }], metricValues: [{ value: String(views) }, { value: String(users) }],
  });
  const scope = { username: 'kim', days: 7 } as const;
  const { dates } = buildReports(scope, Date.parse('2026-01-07'));
  const result = parseReports(scope, dates, [
    { rows: [row('', 8, 2)] },
    { rows: [row('20260101', 4, 2), row('20260103', 4, 2)] },
    { rows: [row('https://example.com/private?data=abc', 3), row('https://example.com/', 2)] },
    { rows: [row('/@kim2/x', 8), row('/@kim/about', 5), row('/@kim/한글', 3), row('/%40kim/' + encodeURIComponent('한글'), 1)] },
  ]);
  expect(result.totals.users).toBe(2);
  expect(result.daily).toHaveLength(7);
  expect(result.daily[1].views).toBe(0);
  expect(result.pages).toEqual([{ slug: '한글', views: 4, users: null }]);
  expect(result.sources).toEqual([{ name: 'example.com', views: 5 }]);
});

test('post breakdown keeps the long tail and orders by views with visitor counts', async () => {
  const owner = fixture();
  expect((await owner.get('view=posts')).status).toBe(200);
  const scope = owner.calls[0];
  expect(scope.view).toBe('posts');
  const { dates, requests } = buildReports(scope);
  expect(requests.at(-1)?.metrics.map(m => m.name)).toEqual(['screenPageViews', 'totalUsers']);
  const rows = Array.from({ length: 72 }, (_, i) => ({
    dimensionValues: [{ value: '/@kim/post-' + i }],
    metricValues: [{ value: String(i * 3) }, { value: String(i) }],
  }));
  const reports = [{}, {}, {}, { rows }];
  const { pages } = parseReports(scope, dates, reports);
  expect(pages.length).toBe(72);
  expect(pages[0]).toEqual({ slug: 'post-71', views: 213, users: 71 });
  expect(parseReports({ ...scope, view: undefined }, dates, reports).pages.length).toBe(10);
});

test('cached reports still require current ownership and an authenticated viewer', async () => {
  const owner = fixture();
  expect((await owner.get('postId=p1')).status).toBe(200);
  expect((await owner.get('slug=한글')).status).toBe(200);
  owner.deps.findPost = async () => ({ ...post, user: { ...user, id: 'u2' } });
  expect((await owner.get('postId=p1')).status).toBe(404);
  owner.deps.requestViewer = async () => null;
  expect((await owner.get('postId=p1')).status).toBe(401);
  expect(owner.calls).toHaveLength(1);
});

test('cache coalesces, separates accounts, posts, views, dates and refreshes stale data', async () => {
  let clock = Date.parse('2026-01-01T12:00:00Z');
  let calls = 0;
  const read = createStatsCache(async () => ({
    totals: { views: ++calls, users: 1 }, pages: [], sources: [], daily: [],
  }), () => clock);
  const scope = { username: 'kim', days: 30 } as const;
  const owner = { viewerId: 'u1' };
  const run = () => read(owner, scope);
  await Promise.all([run(), run(), run()]);
  expect(calls).toBe(1);
  clock += 299_000;
  expect((await run()).report.totals.views).toBe(1);
  clock += 1_000;
  expect((await run()).report.totals.views).toBe(1);
  await Bun.sleep(0);
  expect((await run()).report.totals.views).toBe(2);
  await read({ viewerId: 'u2' }, scope);
  await read({ ...owner, postId: 'p1' }, { ...scope, slug: 'a' });
  await read({ ...owner, postId: 'p2' }, { ...scope, slug: 'a' });
  await read(owner, { ...scope, days: 7 });
  await read(owner, { ...scope, view: 'summary' });
  expect(calls).toBe(7);
  clock = Date.parse('2026-01-01T14:59:59Z');
  expect((await run()).report.totals.views).toBe(8);
  clock += 1000;
  expect((await run()).report.totals.views).toBe(9);
});

test('custom periods are inclusive across leap days and cached by both dates', async () => {
  const owner = fixture();
  const first = 'startDate=2024-02-28&endDate=2024-03-01';
  for (const query of [first, first, 'startDate=2024-02-29&endDate=2024-03-01',
    'startDate=2024-02-29&endDate=2024-02-29']) {
    expect((await owner.get(query)).status).toBe(200);
  }
  expect(owner.calls.length).toBe(3);
  const { dates, requests } = buildReports(owner.calls[0]);
  expect(dates).toEqual(['2024-02-28', '2024-02-29', '2024-03-01']);
  for (const report of requests) {
    expect(report.dateRanges).toEqual([{ startDate: '2024-02-28', endDate: '2024-03-01' }]);
  }
  expect(buildReports(owner.calls[2]).dates).toEqual(['2024-02-29']);
  expect((await owner.get(first + '&view=posts')).status).toBe(200);
  expect((await owner.get(first + '&postId=p1')).status).toBe(200);
  expect(owner.calls.at(-1)?.slug).toBe('한글');
  const other = fixture({ ...user, id: 'other' });
  expect((await other.get(first + '&postId=p1')).status).toBe(404);
  expect(other.calls).toHaveLength(0);
});

test('rejects incomplete, ambiguous, invalid, reversed, future and oversized date ranges before GA', async () => {
  const owner = fixture();
  for (const query of [
    'startDate=2024-01-01', 'endDate=2024-01-02', 'startDate=&endDate=',
    'startDate=2024-01-01&endDate=2024-02-01&days=30',
    'startDate=2023-02-29&endDate=2023-03-01', 'startDate=2024-1-1&endDate=2024-01-02',
    'startDate=2024-01-03&endDate=2024-01-02', 'startDate=2999-01-01&endDate=2999-01-02',
    'startDate=2022-01-01&endDate=2024-01-02', 'startDate=2022-01-01&endDate=2022-01-02&endDate=2022-01-03',
  ]) {
    expect((await owner.get(query)).status, query).toBe(400);
  }
  expect(owner.calls).toHaveLength(0);
  expect((await owner.get('startDate=2022-01-01&endDate=2024-01-01')).status).toBe(200);
  expect(buildReports(owner.calls[0]).dates).toHaveLength(731);
});
