import type { ListMeasurements } from '@/components/common/VirtualPostList';
import { usePostPagination } from '@/components/common/PostPagination';
import { POST_PAGE_SIZE, offsetPage } from '@/components/common/postPager';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation } from '@tanstack/react-router';
import { PostCardGrid } from '@/components/common/PostCardGrid';
import { useViewer } from '@/lib/currentViewer';
import { getCachedCuratedPosts, getCachedRecentPosts, getTrendingPage, type TrendingSource } from '@/lib/api/cachedApi';
import type { PartialPost } from '@/lib/graphql/types';
import { getFeedPosts, type TrendingTimeframe } from '@/lib/graphql/v3';
import { readFeed, saveFeed, type FeedKey, type SavedFeed } from './feedHistory';
import { excludeSponsored, type Sponsorship } from './sponsorship';
import { TrendingIcon, CardsStarIcon, RecentIcon, FeedIcon, ArrowDropDownIcon, MoreVertIcon } from './HomeTabIcons';
import { SponsoredCard } from './SponsoredCard';
import styles from './HomeFeedView.module.css';
import { categoryName } from './categories';
import { CategoryPicker } from './CategoryPicker';

export type HomeTabMode = 'trending' | 'curated' | 'recent' | 'feed';

export type HomeFeedViewProps = {
  mode: HomeTabMode;
  timeframe?: TrendingTimeframe;
  initialPosts: PartialPost[];
  source?: TrendingSource;
  count?: number;
  sponsorship?: Sponsorship;
  category?: string;
  categories?: string[];
};

const TIMEFRAMES: Array<{ key: TrendingTimeframe; label: string }> = [
  { key: 'day', label: '오늘' },
  { key: 'week', label: '이번 주' },
  { key: 'month', label: '이번 달' },
  { key: 'year', label: '올해' },
];

const FEED_TITLES: Record<HomeTabMode, string> = {
  trending: '벨로그 트렌딩 포스트',
  curated: '벨로그 추천 포스트',
  recent: '벨로그 최신 포스트',
  feed: '벨로그 피드',
};

export function HomeFeedView({
  mode,
  timeframe = 'week',
  initialPosts,
  source,
  count = initialPosts.length,
  sponsorship,
  category,
  categories,
}: HomeFeedViewProps) {
  const viewer = useViewer();
  const selected = categoryName(category);
  const cursorMode = mode === 'curated' || mode === 'recent';
  const entry = useLocation({ select: location => location.state.__TSR_key });
  const switching = useLocation({ select: location => location.search.category !== category });
  const listKey: FeedKey = mode === 'trending' ? `trending:${timeframe}:${source}:${category ?? 'all'}`
    : mode === 'feed' ? `feed:${viewer?.id}`
    : category ? `${mode}:${category}` : mode;
  const [restored, setRestored] = useState<{ entry: string; listKey: FeedKey; page: SavedFeed } | null>(null);
  const saved = restored?.listKey === listKey && restored.entry === entry ? restored.page : null;
  const snapshot = useRef<(() => ListMeasurements) | null>(null);
  useLayoutEffect(() => {
    if (!entry) return;
    const page = readFeed(entry, listKey);
    if (page) setRestored({ entry, listKey, page });
  }, [entry, listKey]);

  useEffect(() => {
    if (!saved) return;
    // Let the longer grid commit and the router finish its own restoration first.
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => window.scrollTo(0, saved.scroll));
    });
    return () => cancelAnimationFrame(frame);
  }, [saved]);

  const { posts, next, loading, pagination } = usePostPagination<string | number>(
    listKey,
    saved ?? (cursorMode
      ? { posts: initialPosts, next: initialPosts.at(-1)?.id ?? null }
      : offsetPage(initialPosts, 0, count)),
    async key => {
      if (typeof key === 'string') {
        const fetchPage = mode === 'recent' ? getCachedRecentPosts : getCachedCuratedPosts;
        const page = await fetchPage({ cursor: key, category: selected });
        return { posts: page.posts, next: page.cursor };
      }
      const input = { offset: key, limit: POST_PAGE_SIZE };
      if (mode === 'trending') {
        const page = await getTrendingPage({ ...input, timeframe, category: selected }, undefined, source);
        return offsetPage(excludeSponsored(page.posts, sponsorship), key, page.count);
      }
      return offsetPage(await getFeedPosts(input), key);
    },
  );

  return (
    <main className={styles.main} aria-busy={switching || undefined}>
      <h1 className="sr-only">{selected && selected + ' · '}{FEED_TITLES[mode]}</h1>
      <div className={styles.topBar}>
        <nav className={styles.tabs} aria-label="피드 탐색">
          <Link
            to="/"
            activeOptions={{ exact: true }}
            aria-current={mode === 'trending' ? 'page' : undefined}
            search={{ category }}
            className={[styles.tab, mode === 'trending' ? styles.tabActive : ''].filter(Boolean).join(' ')}
          >
            <TrendingIcon />
            트렌딩
          </Link>
          <Link
            to="/curated"
            search={{ category }}
            className={[styles.tab, mode === 'curated' ? styles.tabActive : ''].filter(Boolean).join(' ')}
          >
            <CardsStarIcon />
            추천
          </Link>
          <Link
            to="/recent"
            search={{ category }}
            className={[styles.tab, mode === 'recent' ? styles.tabActive : ''].filter(Boolean).join(' ')}
          >
            <RecentIcon />
            최신
          </Link>
          {viewer && (
            <Link
              to="/feed"
              className={[styles.tab, mode === 'feed' ? styles.tabActive : ''].filter(Boolean).join(' ')}
            >
              <FeedIcon />
              피드
            </Link>
          )}
        </nav>
        <HomeActions timeframe={mode === 'trending' ? timeframe : undefined} category={category} />
      </div>
      {mode !== 'feed' && <CategoryPicker names={categories} mode={mode} timeframe={timeframe} />}

      {posts.length === 0 && !sponsorship ? (
        <div className={styles.empty}>
          {mode === 'feed'
            ? '팔로우한 작가의 포스트가 없습니다.'
            : '표시할 포스트가 없습니다.'}
        </div>
      ) : (
        <>
          <PostCardGrid
            loading={loading}
            key={listKey + (saved ? ':restored' : ':initial')}
            posts={posts}
            snapshotRef={snapshot}
            initialMeasurements={saved?.measurements}
            forHome
            sponsoredCard={sponsorship && <SponsoredCard key="sponsored" feed={sponsorship.feed} />}
            onPostClick={() => {
              if (!entry || (mode === 'feed' && !viewer)) return;
              saveFeed(entry, listKey, { posts, next, scroll: window.scrollY, measurements: snapshot.current?.() });
            }}
          />
          {pagination}
        </>
      )}
    </main>
  );
}

function HomeActions({ timeframe, category }: { timeframe?: TrendingTimeframe; category?: string }) {
  const [open, setOpen] = useState<'period' | 'more' | null>(null);
  const actions = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const outside = (event: Event) => {
      if (event.target instanceof Node && !actions.current?.contains(event.target)) setOpen(null);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      actions.current?.querySelector<HTMLButtonElement>('button[aria-expanded="true"]')?.focus();
      setOpen(null);
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('focusin', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  return (
    <div ref={actions} className={styles.rightActions}>
      {timeframe && (
        <>
          <button
            type="button"
            className={styles.timeframeBtn}
            aria-expanded={open === 'period'}
            onClick={() => setOpen(open === 'period' ? null : 'period')}
          >
            {TIMEFRAMES.find((item) => item.key === timeframe)?.label}
            <ArrowDropDownIcon />
          </button>
          {open === 'period' && (
            <div className={styles.menu}>
              {TIMEFRAMES.map(({ key, label }) => key === 'week' ? (
                <Link key={key} to="/" activeOptions={{ exact: true }} search={{ category }} className={styles.menuItem}
                  aria-current={key === timeframe ? 'page' : undefined} onClick={() => setOpen(null)}>{label}</Link>
              ) : (
                <Link
                  key={key}
                  to="/trending/$timeframe"
                  params={{ timeframe: key }}
                  search={{ category }}
                  className={styles.menuItem}
                  aria-current={key === timeframe ? 'page' : undefined}
                  onClick={() => setOpen(null)}
                >
                  {label}
                </Link>
              ))}
            </div>
          )}
        </>
      )}
      <button
        type="button"
        className={styles.moreIconBtn}
        aria-label="더 보기 메뉴"
        aria-expanded={open === 'more'}
        onClick={() => setOpen(open === 'more' ? null : 'more')}
      >
        <MoreVertIcon />
      </button>
      {open === 'more' && (
        <div className={`${styles.menu} ${styles.moreMenu}`}>
          <Link to="/$username" params={{ username: '@velog' }} className={styles.menuItem} onClick={() => setOpen(null)}>
            공지사항
          </Link>
          <Link to="/policy/$type" params={{ type: 'terms' }} className={styles.menuItem} onClick={() => setOpen(null)}>
            서비스 정책
          </Link>
          <div className={styles.contact}>
            <strong>문의</strong>
            <a href="mailto:contact@velog.io">contact@velog.io</a>
          </div>
        </div>
      )}
    </div>
  );
}
