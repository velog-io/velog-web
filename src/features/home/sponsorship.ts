import { getSponsoredFeeds, getTrendingPage, type SponsoredFeed } from '@/lib/api/cachedApi';
import type { PartialPost } from '@/lib/graphql/types';
import type { TrendingTimeframe } from '@/lib/graphql/v3';

function velogPostPath(link: string) {
  try {
    const { hostname, pathname, protocol } = new URL(link);
    if (protocol !== 'https:' || !/(^|\.)velog\.io$/.test(hostname)) return null;
    const match = pathname.match(/^\/@([^/]+)\/([^/]+)\/?$/);
    return match ? decodeURIComponent(match[1] + '/' + match[2]) : null;
  } catch {
    return null;
  }
}

export function selectSponsorship(feeds: SponsoredFeed[]) {
  if (!feeds.length) return null;
  const paths = feeds.map(feed => velogPostPath(feed.link)).filter(path => path !== null);
  return { feed: feeds[Math.floor(Math.random() * feeds.length)], paths };
}

export type Sponsorship = ReturnType<typeof selectSponsorship>;

export function excludeSponsored(posts: PartialPost[], sponsorship?: Sponsorship) {
  if (!sponsorship?.paths.length) return posts;
  return posts.filter(post => !sponsorship.paths.includes(`${post.user?.username}/${post.url_slug}`));
}

export async function getInitialTrendingPage(timeframe: TrendingTimeframe) {
  const [page, feeds] = await Promise.all([
    getTrendingPage({ timeframe, limit: 20, offset: 0 }),
    getSponsoredFeeds(),
  ]);
  const sponsorship = selectSponsorship(feeds);
  return { ...page, posts: excludeSponsored(page.posts, sponsorship), sponsorship };
}

declare global {
  interface Window {
    gtag?: (command: 'event', event: string, params: Record<string, string>) => void;
  }
}

export function trackSponsor(event: 'sponsored_view' | 'sponsored_click', feed: SponsoredFeed) {
  if (typeof window.gtag === 'function') {
    window.gtag('event', event, { sponsored_id: feed.id, sponsored_link: feed.link });
  }
}

export function observeSponsor(element: Element, feed: SponsoredFeed) {
  if (typeof IntersectionObserver === 'undefined') return;
  let viewed = false;
  const observer = new IntersectionObserver(entries => {
    if (viewed || !entries.some(entry => entry.isIntersecting && entry.intersectionRatio >= 0.5)) return;
    viewed = true;
    observer.disconnect();
    trackSponsor('sponsored_view', feed);
  }, { threshold: 0.5 });
  observer.observe(element);
  return () => observer.disconnect();
}
