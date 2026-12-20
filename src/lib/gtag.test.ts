import { expect, test } from 'bun:test';
import { runInNewContext } from 'node:vm';
import { gaBootstrap, gtag, measurementId, resolveMeasurementId, subscribePageViews } from './gtag';

test('GA uses the first valid ID and rejects inline script injection', () => {
  expect(resolveMeasurementId('G-SERVER', 'G-VITE')).toBe('G-SERVER');
  expect(resolveMeasurementId(undefined, 'G-VITE')).toBe('G-VITE');
  expect(resolveMeasurementId('invalid', 'G-VITE')).toBe('G-VITE');
  const attack = 'G-X"</script><script>alert(1)';
  expect(resolveMeasurementId(attack)).toBe('G-8D0MD2S4PK');
  expect(gaBootstrap(attack)).not.toContain('<');
});

test('bootstrap preserves the queue and installs global gtag with the SSR ID', () => {
  const queue: IArguments[] = [];
  const browser: Partial<Window> = { dataLayer: queue };
  Object.assign(browser, { window: browser });
  runInNewContext(gaBootstrap('G-TEST'), browser);
  expect(browser.__VELOG_GA_ID__).toBe('G-TEST');
  expect(typeof browser.gtag).toBe('function');
  expect(queue[0][0]).toBe('js');
  expect(Array.from(queue[1])).toEqual(['config', 'G-TEST']);
  expect(queue).toHaveLength(2);
});

test('gtag tolerates SSR and missing scripts, then forwards browser calls', () => {
  gtag('event', 'ssr');
  try {
    Object.assign(globalThis, { window: { __VELOG_GA_ID__: 'G-SSR' } });
    expect(measurementId()).toBe('G-SSR');
    gtag('event', 'missing');
    const calls: unknown[] = [];
    window.gtag = (...args) => calls.push(args);
    gtag('set', { user_id: 'viewer' });
    expect(calls).toEqual([['set', { user_id: 'viewer' }]]);
  } finally {
    Reflect.deleteProperty(globalThis, 'window');
  }
});

test('route tracking skips hydration and hash changes, counts path and query changes', () => {
  const calls: unknown[] = [];
  const location = { pathname: '/', searchStr: '', hash: '' };
  let resolve: ((event: { toLocation: typeof location }) => void) | undefined;
  const page = { title: 'Home', location: new URL('https://velog.io/') };
  try {
    Object.assign(globalThis, { window: { gtag: (...args: unknown[]) => calls.push(args) } });
    const stop = subscribePageViews({
      state: { location },
      subscribe(event, listener) {
        expect(event).toBe('onResolved');
        resolve = listener;
        return () => { resolve = undefined; };
      },
    }, page);
    const visit = (pathname: string, searchStr = '', hash = '') => {
      page.location.href = 'https://velog.io' + pathname + searchStr + hash;
      resolve?.({ toLocation: { pathname, searchStr, hash } });
    };
    visit('/');
    visit('/', '', '#top');
    expect(calls).toHaveLength(0);
    page.title = 'Search';
    visit('/search');
    visit('/search', '?q=test');
    visit('/search', '?q=test', '#results');
    stop();
    visit('/');
    expect(calls).toHaveLength(2);
    expect(calls[1]).toEqual(['event', 'page_view', {
      page_path: '/search?q=test', page_location: 'https://velog.io/search?q=test', page_title: 'Search',
    }]);
  } finally {
    Reflect.deleteProperty(globalThis, 'window');
  }
});
