import { sign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { seoulToday, shiftDay, dayCount, type StatsPeriod, type StatsReport } from '../features/stats/model';

export type Scope = StatsPeriod & { username: string; slug?: string; view?: 'summary' | 'rankings' | 'posts' };
type Row = { dimensionValues?: { value: string }[]; metricValues: { value: string }[] };
type Report = { rows?: Row[]; rowCount?: number };

const oauthUrl = 'https://oauth2.googleapis.com/token';
let token: { email: string; expires: number; value: Promise<string> } | undefined;

// Only the service account credential is shared. Reports never enter a shared cache.
async function authorize(email: string, key: string) {
  const now = Math.floor(Date.now() / 1000);
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const assertion = encode({ alg: 'RS256', typ: 'JWT' }) + '.' + encode({
    iss: email, scope: 'https://www.googleapis.com/auth/analytics.readonly',
    aud: oauthUrl, iat: now, exp: now + 3600,
  });
  const signature = sign('RSA-SHA256', Buffer.from(assertion), key.replace(/\\n/g, '\n'));
  const response = await fetch(oauthUrl, {
    method: 'POST', signal: AbortSignal.timeout(10000),
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: assertion + '.' + signature.toString('base64url'),
    }),
  });
  if (!response.ok) throw new Error('Analytics authorization failed');
  const data = await response.json() as { access_token?: string };
  if (!data.access_token) throw new Error('No analytics token');
  return data.access_token;
}

function accessToken(email: string, key: string) {
  if (!token || token.email !== email || token.expires <= Date.now()) {
    const value = authorize(email, key);
    token = { email, value, expires: Date.now() + 50 * 60_000 };
    value.catch(() => { if (token?.value === value) token = undefined; });
  }
  return token.value;
}

function accountRoots(username: string) {
  return ['/@' + username, '/%40' + username];
}

function pathFilter({ username, slug }: Scope) {
  const expressions = [];
  for (const root of accountRoots(username)) {
    const matches = slug
      ? [...new Set([slug, encodeURIComponent(slug)])].flatMap(part => [root + '/' + part, root + '/' + part + '/'])
      : [root, root + '/'];
    for (const value of matches) {
      const matchType = !slug && value.endsWith('/') ? 'BEGINS_WITH' : 'EXACT';
      expressions.push({ filter: { fieldName: 'pagePath', stringFilter: { value, matchType, caseSensitive: true } } });
    }
  }
  return { orGroup: { expressions } };
}

export function buildReports(scope: Scope, now = Date.now()) {
  const endDate = scope.endDate ?? seoulToday(now);
  const startDate = scope.days ? shiftDay(endDate, 1 - scope.days) : scope.startDate;
  const dates = Array.from({ length: dayCount(startDate, endDate) }, (_, i) => shiftDay(startDate, i));
  const common = {
    dateRanges: [{ startDate, endDate }],
    dimensionFilter: pathFilter(scope),
    metrics: [{ name: 'screenPageViews' }, { name: 'totalUsers' }],
  };
  const ranking = (name: string) => ({
    ...common, dimensions: [{ name }], metrics: [{ name: 'screenPageViews' }],
    orderBys: [{ metric: { metricName: 'screenPageViews' }, desc: true }], limit: '500',
  });
  // A dimensionless report counts visitors once across the entire interval.
  const requests = [common, { ...common, dimensions: [{ name: 'date' }] }, ranking('pageReferrer')];
  const posts = { ...ranking('pagePath'), metrics: common.metrics, limit: scope.view === 'posts' ? '10000' : '500' };
  if (!scope.slug) requests.push(posts);
  return { dates, requests };
}

function counts(row?: Row) {
  return { views: Number(row?.metricValues[0].value ?? 0), users: Number(row?.metricValues[1]?.value ?? 0) };
}

function rank(rows: Row[], label: (raw: string) => string | null) {
  const values = new Map<string, number>();
  for (const row of rows) {
    const name = label(row.dimensionValues?.[0].value ?? '');
    if (name) values.set(name, (values.get(name) ?? 0) + counts(row).views);
  }
  return [...values].sort((a, b) => b[1] - a[1]).slice(0, 10);
}

function source(value: string) {
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' || url.protocol === 'http:') return url.hostname;
  } catch { /* Unattributed visit */ }
  return '직접 방문 및 기타';
}

function postSlug(path: string, username: string) {
  const root = accountRoots(username).find(prefix => path.startsWith(prefix + '/'));
  if (!root) return null;
  try {
    const slug = decodeURIComponent(path.slice(root.length + 1).replace(/\/$/, ''));
    return /[/\\?#]/.test(slug) || ['.', '..', 'about', 'series', 'posts', 'followers', 'followings'].includes(slug) ? null : slug;
  } catch { return null; }
}

function rankedPosts(paths: Report | undefined, scope: Scope): StatsReport['pages'] {
  const grouped = new Map<string, StatsReport['pages'][number]>();
  for (const row of paths?.rows ?? []) {
    const slug = postSlug(row.dimensionValues?.[0].value ?? '', scope.username);
    if (!slug) continue;
    const existing = grouped.get(slug);
    const { views, users } = counts(row);
    // URL variants can share visitors. Do not add distinct counts together.
    if (existing) {
      existing.views += views;
      existing.users = null;
    } else {
      grouped.set(slug, { slug, views, users });
    }
  }
  const sorted = [...grouped.values()].sort((a, b) => b.views - a.views);
  return scope.view === 'posts' ? sorted : sorted.slice(0, 10);
}

function dayCounts(report: Report, dates: string[]) {
  const daily = new Map(report.rows?.map(row => [row.dimensionValues?.[0].value, counts(row)]));
  return dates.map(day => ({ day, ...(daily.get(day.replaceAll('-', '')) ?? { views: 0, users: 0 }) }));
}

export function parseReports(scope: Scope, dates: string[], reports: Report[]): StatsReport {
  if (reports.length !== (scope.slug ? 3 : 4)) throw new Error('Incomplete analytics response');
  const [total, days, referrers, paths] = reports;
  return {
    totals: counts(total.rows?.[0]),
    daily: dayCounts(days, dates),
    sources: rank(referrers.rows ?? [], source).map(([name, views]) => ({ name, views })),
    pages: rankedPosts(paths, scope),
    truncated: (paths?.rowCount ?? 0) > (paths?.rows?.length ?? 0),
  };
}

function credentials() {
  const env = process.env;
  const file = env.VELOG_LOCAL_PROXY === '1' && env.VELOG_STATS_ENV_FILE;
  const source = file ? parseEnv(readFileSync(file, 'utf8')) : env;
  return { id: source.GA_PROPERTY_ID, email: source.GA_CLIENT_EMAIL, key: source.GA_PRIVATE_KEY };
}

async function batch(requests: object[], timeout = 45000): Promise<Report[]> {
  const { id, email, key } = credentials();
  if (!id || !/^\d+$/.test(id) || !email || !key) throw new Error('Missing analytics configuration');
  const response = await fetch('https://analyticsdata.googleapis.com/v1beta/properties/' + id + ':batchRunReports', {
    method: 'POST', signal: AbortSignal.timeout(timeout),
    headers: { Authorization: 'Bearer ' + await accessToken(email, key), 'Content-Type': 'application/json' },
    body: JSON.stringify({ requests }),
  });
  if (!response.ok) {
    if (response.status === 401) token = undefined;
    throw new Error('Analytics request failed ' + response.status);
  }
  const data = await response.json() as { reports: Report[] };
  return data.reports;
}

export async function fetchStats(scope: Scope): Promise<StatsReport> {
  const { dates, requests } = buildReports(scope);
  // Keep the slower path/referrer dimensions off the critical path for the chart.
  let reports: Report[];
  if (scope.view === 'summary') {
    reports = [...await batch(requests.slice(0, 2)), {}, ...(scope.slug ? [] : [{}])];
  } else if (scope.view === 'rankings') {
    reports = [{}, {}, ...await batch(requests.slice(2))];
  } else if (scope.view === 'posts') {
    reports = [{}, {}, {}, ...await batch(requests.slice(3))];
  } else {
    reports = await batch(requests);
  }
  const report = parseReports(scope, dates, reports);
  if (scope.view === 'posts' && dates.length > 1 && report.pages.length) {
    const top = report.pages.slice(0, 5);
    // Only fetch daily data for the five visible comparisons, never for the full table.
    const comparisons = top.map(({ slug }) => ({
      ...requests[0], dimensionFilter: pathFilter({ ...scope, slug }), dimensions: [{ name: 'date' }],
    }));
    try {
      const trends = await batch(comparisons, 15000);
      trends.forEach((trend, i) => {
        top[i].trend = dayCounts(trend, dates).map(day => day.views);
      });
    } catch {
      // The ranking remains usable if the optional comparison exceeds GA quota.
    }
  }
  return report;
}
