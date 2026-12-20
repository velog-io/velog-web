import { expect, test } from 'bun:test';
import { mapCachedTrendingPost } from '@/lib/api/cachedApi';
import { excludeSponsored, getInitialTrendingPage, observeSponsor, selectSponsorship, trackSponsor } from './sponsorship';

const feed = {
  id: 'ad', link: 'https://velog.io/@a/글?utm=1', title: 'Sponsor', shortDescription: '',
  thumbnail: null, userThumbnail: null, displayName: '', startsAt: '', endsAt: '', isDisabled: false,
};
const row = { id: '1', user: { username: 'a' }, urlSlug: '글' };

test('all sponsored Velog paths are excluded even on later pages', () => {
  const sponsorship = selectSponsorship([
    feed,
    { ...feed, link: 'https://www.velog.io/@a/second/' },
    { ...feed, link: 'https://fakevelog.io/@a/third' },
    { ...feed, link: 'https://velog.io.example.org/@a/third' },
  ]);
  const posts = ['글', 'second', 'third'].map(urlSlug => mapCachedTrendingPost({ ...row, urlSlug }));
  expect(excludeSponsored(posts, sponsorship)).toEqual([posts[2]]);
  expect(selectSponsorship([])).toBeNull();
});

test('SSR picks a separate sponsor without changing the raw offset', async () => {
  const original = globalThis.fetch;
  try {
    globalThis.fetch = (async (input: RequestInfo | URL) =>
      Response.json(String(input).endsWith('sponsored-feeds') ? [feed] : [row, row])) as typeof fetch;
    const page = await getInitialTrendingPage('week');
    expect(page.posts).toEqual([]);
    expect(page.count).toBe(2);
    expect(page.sponsorship?.feed).toEqual(feed);
  } finally {
    globalThis.fetch = original;
  }
});

test('only one view at half visibility, clicks use the same attribution and GA is optional', () => {
  const events: unknown[] = [];
  let notify: (entries: { isIntersecting: boolean; intersectionRatio: number }[]) => void;
  class Observer {
    constructor(callback: typeof notify) { notify = callback; }
    observe() {}
    disconnect() {}
  }
  try {
    Object.assign(globalThis, { window: {}, IntersectionObserver: Observer });
    trackSponsor('sponsored_click', feed);
    window.gtag = (...args) => events.push(args);
    const cleanup = observeSponsor({} as Element, feed);
    notify!([{ isIntersecting: true, intersectionRatio: 0.49 }]);
    expect(events).toHaveLength(0);
    notify!([{ isIntersecting: true, intersectionRatio: 0.5 }]);
    notify!([{ isIntersecting: true, intersectionRatio: 1 }]);
    trackSponsor('sponsored_click', feed);
    const params = { sponsored_id: feed.id, sponsored_link: feed.link };
    expect(events).toEqual([['event', 'sponsored_view', params], ['event', 'sponsored_click', params]]);
    cleanup?.();
  } finally {
    Reflect.deleteProperty(globalThis, 'window');
    Reflect.deleteProperty(globalThis, 'IntersectionObserver');
  }
});
