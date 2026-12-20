import { expect, test } from 'bun:test';
import { createCrawlerLookup } from './crawlerLookup';

const request = new Request('https://velog.io/@writer/post', { headers: { 'user-agent': 'Googlebot' } });
const hour = 3_600_000;

test('refreshes independently, coalesces lookups and replaces stale ranges after recovery', async () => {
  let now = 0;
  let calls = 0;
  const lookup = createCrawlerLookup(async url => {
    calls++;
    if (String(url).endsWith('/user-triggered-fetchers-google.json')) {
      return Response.json({ prefixes: [{ ipv6Prefix: now ? '2001:db8:1::/48' : '2001:db8::/48' }] });
    }
    if (now === hour) return new Response(null, { status: 503 });
    return Response.json({ prefixes: [{ ipv4Prefix: now ? '198.51.100.0/24' : '192.0.2.0/24' }] });
  }, () => now);
  const check = (ip: string) => lookup(request, ip);
  expect(await Promise.all([check('192.0.2.1'), check('2001:db8::1'), check('198.51.100.1')])).toEqual([true, true, false]);
  expect(calls).toBe(2);
  now = hour;
  expect(await check('192.0.2.1')).toBe(true);
  expect(await check('2001:db8:1::1')).toBe(true);
  expect(await check('2001:db8::1')).toBe(false);
  now += 59_999;
  expect(await check('192.0.2.1')).toBe(true);
  expect(calls).toBe(4);
  now++;
  expect(await check('192.0.2.1')).toBe(false);
  expect(await check('198.51.100.1')).toBe(true);
  expect(calls).toBe(5);
});

test('incomplete documents never replace valid ranges or extend the 24 hour safety limit', async () => {
  let now = 0;
  const lookup = createCrawlerLookup(async url => {
    if (!now) return Response.json({ prefixes: [{ ipv4Prefix: '192.0.2.0/24' }] });
    const prefixes = String(url).endsWith('/common-crawlers.json')
      ? [{ ipv4Prefix: '198.51.100.0/24' }, { ipv4Prefix: 'invalid' }] : [];
    return Response.json({ prefixes });
  }, () => now);
  expect(await lookup(request, '192.0.2.1')).toBe(true);
  now = 24 * hour - 1;
  expect(await lookup(request, '192.0.2.1')).toBe(true);
  expect(await lookup(request, '198.51.100.1')).toBe(false);
  now++;
  expect(await lookup(request, '192.0.2.1')).toBe(false);
});
