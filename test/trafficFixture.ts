export const samplePolicy = {
  TURNSTILE_GATE_COUNTRIES: 'XA,XB,XC',
  TURNSTILE_GATE_TTL_SECONDS: 900,
  RATE_LIMIT_EXEMPT_COUNTRIES: 'XD',
  RATE_LIMIT_WINDOW_SECONDS: 30,
  RATE_LIMIT_MAX_REQUESTS: 32,
  RATE_LIMIT_STRIKE_LIMIT: 3,
  RATE_LIMIT_STRIKE_WINDOW_SECONDS: 600,
  RATE_LIMIT_BLOCK_SECONDS: 1800,
  CRAWLER_REFRESH_SECONDS: 120,
  CRAWLER_RETRY_SECONDS: 15,
  CRAWLER_MAX_AGE_SECONDS: 1200,
  CRAWLER_FEEDS: [
    { url: 'https://example.org/public.json', format: 'json' as const },
    { url: 'https://example.org/other.json', format: 'json' as const },
    ...['alpha', 'bravo', 'charlie', 'delta', 'echo'].map(token => ({
      url: 'https://example.org/' + token + '.json', format: 'json' as const, agents: [token],
    })),
    { url: 'https://example.org/services', format: 'sail' as const, agents: ['one', 'two', 'three', 'four'] },
  ],
};
