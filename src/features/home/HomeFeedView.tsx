import { useEffect, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { ChevronDown, Clock, MoreVertical, Rss, TrendingUp } from 'lucide-react';
import { PostCardGrid } from '@/components/common/PostCardGrid';
import { getTrendingPage, uniquePosts, type TrendingSource } from '@/lib/api/cachedApi';
import type { PartialPost } from '@/lib/graphql/types';
import { getFeedPosts, getRecentPosts, type TrendingTimeframe } from '@/lib/graphql/v3';
import styles from './HomeFeedView.module.css';

export type HomeTabMode = 'trending' | 'recent' | 'feed';

export type HomeFeedViewProps = {
  mode: HomeTabMode;
  timeframe?: TrendingTimeframe;
  initialPosts: PartialPost[];
  source?: TrendingSource;
  count?: number;
};

const TIMEFRAMES: Array<{ key: TrendingTimeframe; label: string }> = [
  { key: 'day', label: '오늘' },
  { key: 'week', label: '이번 주' },
  { key: 'month', label: '이번 달' },
  { key: 'year', label: '올해' },
];

const FEED_TITLES: Record<HomeTabMode, string> = {
  trending: '벨로그 트렌딩 포스트',
  recent: '벨로그 최신 포스트',
  feed: '벨로그 피드',
};

const PAGE_LIMIT = 20;

export function HomeFeedView({
  mode,
  timeframe = 'week',
  initialPosts,
  source,
  count = initialPosts.length,
}: HomeFeedViewProps) {
  const [posts, setPosts] = useState(() => uniquePosts(initialPosts));
  const [offset, setOffset] = useState(count);
  const [failed, setFailed] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(count >= PAGE_LIMIT);
  const [tfOpen, setTfOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);

  useEffect(() => {
    setPosts(uniquePosts(initialPosts));
    setFailed(false);
    setOffset(count);
    setHasMore(count >= PAGE_LIMIT);
  }, [initialPosts, mode, timeframe, count, source]);

  const currentTfLabel =
    TIMEFRAMES.find((item) => item.key === timeframe)?.label ?? '이번 주';

  const handleLoadMore = async () => {
    if (loadingMore || !hasMore) return;
    setFailed(false);
    setLoadingMore(true);
    try {
      let received: number | undefined;
      let next: PartialPost[] = [];
      if (mode === 'trending') {
        const page = await getTrendingPage({ timeframe, offset, limit: PAGE_LIMIT }, undefined, source);
        next = page.posts;
        received = page.count;
      } else if (mode === 'recent') {
        const cursor = posts[posts.length - 1]?.id;
        next = await getRecentPosts({ cursor, limit: PAGE_LIMIT });
      } else {
        next = await getFeedPosts({ offset, limit: PAGE_LIMIT });
      }
      setPosts((prev) => uniquePosts([...prev, ...next]));
      setOffset(offset + (received ?? next.length));
      setHasMore((received ?? next.length) >= PAGE_LIMIT);
    } catch {
      setFailed(true);
    } finally {
      setLoadingMore(false);
    }
  };

  return (
    <main className={styles.main}>
      <h1 className="sr-only">{FEED_TITLES[mode]}</h1>
      <div className={styles.topBar}>
        <div className={styles.leftNav}>
          <nav className={styles.tabs} aria-label="피드 탐색">
            <Link
              to="/"
              className={[styles.tab, mode === 'trending' ? styles.tabActive : ''].filter(Boolean).join(' ')}
            >
              <TrendingUp size={20} />
              트렌딩
            </Link>
            <Link
              to="/recent"
              className={[styles.tab, mode === 'recent' ? styles.tabActive : ''].filter(Boolean).join(' ')}
            >
              <Clock size={20} />
              최신
            </Link>
            <Link
              to="/feed"
              className={[styles.tab, mode === 'feed' ? styles.tabActive : ''].filter(Boolean).join(' ')}
            >
              <Rss size={20} />
              피드
            </Link>
          </nav>

          {mode === 'trending' && (
            <div className={styles.timeframeWrap}>
              <button
                type="button"
                className={styles.timeframeBtn}
                onClick={() => setTfOpen((v) => !v)}
              >
                <span>{currentTfLabel}</span>
                <ChevronDown size={16} />
              </button>
              {tfOpen && (
                <div className={styles.menu}>
                  {TIMEFRAMES.map((item) => (
                    <Link
                      key={item.key}
                      to="/trending/$timeframe"
                      params={{ timeframe: item.key }}
                      className={[
                        styles.menuItem,
                        item.key === timeframe ? styles.menuItemActive : '',
                      ]
                        .filter(Boolean)
                        .join(' ')}
                      onClick={() => setTfOpen(false)}
                    >
                      {item.label}
                    </Link>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div className={styles.rightActions}>
          <Link to="/trending-writers" className={styles.subLink}>
            트렌딩 작가
          </Link>
          <Link to="/tags" className={styles.subLink}>
            태그
          </Link>
          <button
            type="button"
            className={styles.moreIconBtn}
            aria-label="더 보기 메뉴"
            onClick={() => setMoreOpen((v) => !v)}
          >
            <MoreVertical size={20} />
          </button>
          {moreOpen && (
            <div className={styles.menu}>
              <Link to="/trending-writers" className={styles.menuItem} onClick={() => setMoreOpen(false)}>
                트렌딩 작가
              </Link>
              <Link to="/tags" className={styles.menuItem} onClick={() => setMoreOpen(false)}>
                태그 목록
              </Link>
              <Link to="/demo/post" className={styles.menuItem} onClick={() => setMoreOpen(false)}>
                포스트뷰 데모
              </Link>
              <Link
                to="/policy/$type"
                params={{ type: 'terms' }}
                className={styles.menuItem}
                onClick={() => setMoreOpen(false)}
              >
                서비스 정책
              </Link>
            </div>
          )}
        </div>
      </div>

      {posts.length === 0 ? (
        <div className={styles.empty}>
          {mode === 'feed'
            ? '팔로우한 작가의 포스트가 없거나 로그인이 필요합니다.'
            : '표시할 포스트가 없습니다.'}
        </div>
      ) : (
        <>
          <PostCardGrid posts={posts} forHome />
          {hasMore && (
            <div className={styles.moreWrap}>
              <button
                type="button"
                className={styles.moreButton}
                disabled={loadingMore}
                onClick={() => void handleLoadMore()}
              >
                {loadingMore ? '불러오는 중...' : failed ? '불러오기 실패 · 다시 시도' : '더 보기'}
              </button>
            </div>
          )}
        </>
      )}
    </main>
  );
}
