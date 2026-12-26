import { samplePolicy } from '../../test/trafficFixture';
import { trafficPolicy } from './trafficPolicy';
import { expect, test } from 'bun:test';
import { createCrawlerLookup } from './crawlerLookup';

const { feeds, env } = trafficPolicy({ TRAFFIC_POLICY: JSON.stringify(samplePolicy) });
const request = new Request('https://velog.io/@writer/post', { headers: { 'user-agent': 'ExampleBot' } });
const interval = 120_000;

test('refreshes independently, coalesces lookups and replaces stale ranges after recovery', async () => {
  let now = 0;
  let calls = 0;
  const lookup = createCrawlerLookup(feeds, env, async url => {
    calls++;
    if (String(url).endsWith('/other.json')) {
      return Response.json({ prefixes: [{ ipv6Prefix: now ? '2001:db8:1::/48' : '2001:db8::/48' }] });
    }
    if (now === interval) return new Response(null, { status: 503 });
    return Response.json({ prefixes: [{ ipv4Prefix: now ? '198.51.100.0/24' : '192.0.2.0/24' }] });
  }, () => now);
  const check = (ip: string) => lookup(request, ip);
  expect(await Promise.all([check('192.0.2.1'), check('2001:db8::1'), check('198.51.100.1')])).toEqual([true, true, false]);
  expect(calls).toBe(2);
  now = interval;
  expect(await check('192.0.2.1')).toBe(true);
  expect(await check('2001:db8:1::1')).toBe(true);
  expect(await check('2001:db8::1')).toBe(false);
  now += 14_999;
  expect(await check('192.0.2.1')).toBe(true);
  expect(calls).toBe(4);
  now++;
  expect(await check('192.0.2.1')).toBe(false);
  expect(await check('198.51.100.1')).toBe(true);
  expect(calls).toBe(5);
});

test('incomplete documents never replace valid ranges or extend the cache lifetime', async () => {
  let now = 0;
  const lookup = createCrawlerLookup(feeds, env, async url => {
    if (!now) return Response.json({ prefixes: [{ ipv4Prefix: '192.0.2.0/24' }] });
    const prefixes = String(url).endsWith('/public.json')
      ? [{ ipv4Prefix: '198.51.100.0/24' }, { ipv4Prefix: 'invalid' }] : [];
    return Response.json({ prefixes });
  }, () => now);
  expect(await lookup(request, '192.0.2.1')).toBe(true);
  now = 10 * interval - 1;
  expect(await lookup(request, '192.0.2.1')).toBe(true);
  expect(await lookup(request, '198.51.100.1')).toBe(false);
  now++;
  expect(await lookup(request, '192.0.2.1')).toBe(false);
});

function withAgent(userAgent: string) {
  return new Request(request.url, { headers: { 'user-agent': userAgent } });
}

test('Configured product tokens select only their own feed and never fall back to IP-only ranges', async () => {
  const calls: string[] = [];
  const ranges = new Map([
    ['https://example.org/alpha.json', '192.0.2.0/28'],
    ['https://example.org/bravo.json', '192.0.2.16/28'],
    ['https://example.org/charlie.json', '192.0.2.32/28'],
  ]);
  const lookup = createCrawlerLookup(feeds, env, async url => {
    calls.push(String(url));
    return Response.json({ prefixes: [{ ipv4Prefix: ranges.get(String(url)) ?? '198.51.100.0/24' }] });
  });
  const chat = withAgent('Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; alpha/1.0; +https://example.org/bot');
  expect(await lookup(chat, '192.0.2.15')).toBe(true);
  expect(await lookup(chat, '192.0.2.16')).toBe(false);
  expect(await lookup(chat, '198.51.100.1')).toBe(false);
  expect(await lookup(withAgent('alpha charlie'), '192.0.2.1')).toBe(false);
  expect(await lookup(withAgent('two'), 'unknown')).toBe(false);
  expect(calls).toEqual(['https://example.org/alpha.json']);
  expect(await lookup(withAgent('bravo/1.4'), '192.0.2.16')).toBe(true);
  expect(await lookup(withAgent('charlie'), '192.0.2.33')).toBe(true);
  expect(await lookup(withAgent('charlie'), '192.0.2.1')).toBe(false);
  expect(calls).toEqual([...ranges.keys()]);
  for (const agent of ['', 'Mozilla/5.0', 'fakealpha', 'alpha-extra', 'ExampleBot']) {
    expect(await lookup(withAgent(agent), '192.0.2.1')).toBe(false);
  }
  expect(await lookup(withAgent('Mozilla/5.0'), '198.51.100.1')).toBe(true);
  expect(calls).toHaveLength(5);
});

const sail = `
expires_after = 950
[[prefix_sets]]
name = "browser"
ipv4_prefixes = ["192.0.2.5"]
ipv6_prefixes = ["2001:db8::1"]
[[prefix_sets]]
name = "crawling"
ipv4_prefixes = ["198.51.100.0/24"]
[[prefix_sets]]
name = "web-fetch"
ipv6_prefixes = ["2001:db8:1::/48"]
[[services]]
name = "one"
prefix_sets = ["browser"]
[[services]]
name = "two"
prefix_sets = ["crawling", "web-fetch"]
[[services]]
name = "three"
prefix_sets = ["crawling"]
[[services]]
name = "four"
prefix_sets = ["crawling"]
`;

test('Service agents share a SAIL refresh but only use the sets assigned to each service', async () => {
  const calls: string[] = [];
  const lookup = createCrawlerLookup(feeds, env, async url => {
    calls.push(String(url));
    return new Response(sail);
  });
  const browser = withAgent('Mozilla/5.0 (KHTML, like Gecko; compatible; one/1.0) Chrome/154.0.0.0');
  expect(await lookup(browser, '192.0.2.5')).toBe(true);
  expect(await lookup(browser, '192.0.2.6')).toBe(false);
  expect(await lookup(browser, '2001:db8::1')).toBe(true);
  expect(await lookup(browser, '2001:db8::2')).toBe(false);
  expect(await lookup(browser, '198.51.100.1')).toBe(false);
  for (const agent of ['four', 'two', 'three']) {
    const req = withAgent(`Mozilla/5.0 (compatible; ${agent}/1.0)`);
    expect(await lookup(req, '198.51.100.1')).toBe(true);
    expect(await lookup(req, '192.0.2.5')).toBe(false);
    expect(await lookup(req, '2001:db8:1::5')).toBe(agent === 'two');
  }
  expect(calls).toEqual(['https://example.org/services']);
});

test('an expired or malformed SAIL feed grants no exemption and retries after backoff', async () => {
  let now = 0;
  let calls = 0;
  const lookup = createCrawlerLookup(feeds, env, async () => {
    calls++;
    const text = sail.replace('950', '600');
    return new Response(calls === 2 ? text.replace('192.0.2.5', '0.0.0.0/0') : text);
  }, () => now);
  const check = () => lookup(withAgent('one'), '192.0.2.5');
  expect(await check()).toBe(true);
  now = 600_000;
  expect(await check()).toBe(false);
  now += 14_999;
  expect(await check()).toBe(false);
  expect(calls).toBe(2);
  now++;
  expect(await check()).toBe(true);
});
