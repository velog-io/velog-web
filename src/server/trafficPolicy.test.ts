import { expect, test } from 'bun:test';
import { samplePolicy } from '../../test/trafficFixture';
import { trafficPolicy } from './trafficPolicy';

const production = { NODE_ENV: 'production', TURNSTILE_GATE_MODE: 'enforce' };
const parse = (policy: unknown) => trafficPolicy({ ...production, TRAFFIC_POLICY: JSON.stringify(policy) });

test('production requires a policy, local development has no implicit crawler exceptions', () => {
  expect(() => trafficPolicy(production)).toThrow('requires TRAFFIC_POLICY');
  expect(trafficPolicy({}).feeds).toEqual([]);
  const { env, feeds } = parse(samplePolicy);
  expect(env.TRAFFIC_POLICY).toBeUndefined();
  expect(env.RATE_LIMIT_MAX_REQUESTS).toBe(String(samplePolicy.RATE_LIMIT_MAX_REQUESTS));
  expect(feeds).toEqual(samplePolicy.CRAWLER_FEEDS);
});

test('rejects incomplete or unsafe policies without printing them', () => {
  const feed = samplePolicy.CRAWLER_FEEDS[0];
  for (const override of [
    { TURNSTILE_GATE_MODE: 'off' }, { RATE_LIMIT_MAX_REQUESTS: undefined },
    { RATE_LIMIT_STRIKE_LIMIT: 1 }, { RATE_LIMIT_BLOCK_SECONDS: -1 },
    { TURNSTILE_GATE_COUNTRIES: 'invalid' }, { RATE_LIMIT_EXEMPT_COUNTRIES: '*' },
    { TURNSTILE_GATE_COUNTRIES: '!XA,XB' }, { TURNSTILE_GATE_COUNTRIES: '!XA,!XB' },
    { TURNSTILE_GATE_COUNTRIES: '!XX' }, { TURNSTILE_GATE_COUNTRIES: '!ZZ' },
    { TURNSTILE_GATE_COUNTRIES: '!*' }, { RATE_LIMIT_EXEMPT_COUNTRIES: '!XA' },
    { CRAWLER_FEEDS: [{ ...feed, url: 'http://example.org' }] },
    { CRAWLER_FEEDS: [{ ...feed, format: 'sail' }] },
    { CRAWLER_FEEDS: [{ ...feed, agents: ['demo', 'demo'] }] },
    { CRAWLER_FEEDS: [{ ...feed, url: 'https://user@example.org' }] },
  ]) expect(() => parse({ ...samplePolicy, ...override })).toThrow(/^Invalid TRAFFIC_POLICY$/);
  expect(() => trafficPolicy({ TRAFFIC_POLICY: 'private input' })).toThrow(/^Invalid TRAFFIC_POLICY$/);
});
