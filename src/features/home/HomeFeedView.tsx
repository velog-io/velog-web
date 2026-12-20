import { useEffect, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { ChevronDown, Clock, MoreVertical, Rss, TrendingUp } from 'lucide-react';
import { PostCardGrid } from '@/components/common/PostCardGrid';
import { getTrendingPostsWithCache } from '@/lib/api/cachedApi';
import type { PartialPost } from '@/lib/graphql/types';
import { getFeedPosts, getRecentPosts, type TrendingTimeframe } from '@/lib/graphql/v3';
import styles from './HomeFeedView.module.css';

export type HomeTabMode = 'trending' | 'recent' | 'feed';

export type HomeFeedViewProps = {
  mode: HomeTabMode;
  timeframe?: TrendingTimeframe;
  initialPosts: PartialPost[];
};

const TIMEFRAMES: Array<{ key: TrendingTimeframe; label: string }> = [
  { key: 'day', label: '오늘' },
  { key: 'week', label: '이번 주' },
  { key: 'month', label: '이번 달' },
  { key: 'year', label: '올해' },
];

const PAGE_LIMIT = 20;

export function HomeFeedView({
  mode,
  timeframe = 'week',
  initialPosts,
}: HomeFeedViewProps) {
  const [posts, setPosts] = useState<PartialPost[]>(initialPosts);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(initialPosts.length >= PAGE_LIMIT);
  const [tfOpen, setTfOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);

  useEffect(() => {
    setPosts(initialPosts);
    setHasMore(initialPosts.length >= PAGE_LIMIT);
  }, [initialPosts, mode, timeframe]);

  const currentTfLabel =
    TIMEFRAMES.find((item) => item.key === timeframe)?.label ?? '이번 주';

  const handleLoadMore = async () => {
    if (loadingMore || !hasMore) return;
    setLoadingMore(true);
    try {
      let next: PartialPost[] = [];
      if (mode === 'trending') {
        next = await getTrendingPostsWithCache({ timeframe, offset: posts.length, limit: PAGE_LIMIT });
      } else if (mode === 'recent') {
        const cursor = posts[posts.length - 1]?.id;
        next = await getRecentPosts({ cursor, limit: PAGE_LIMIT });
      } else {
        next = await getFeedPosts({ offset: posts.length, limit: PAGE_LIMIT });
      }
      setPosts((prev) => [...prev, ...next]);
      setHasMore(next.length >= PAGE_LIMIT);
    } catch {
      setHasMore(false);
    } finally {
      setLoadingMore(false);
    }
  };

  return (
    <main className={styles.main}>
      <div className={styles.topBar}>
        <div className={styles.leftNav}>
          <nav className={styles.tabs} aria-label="홈 피드 탭">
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
                {loadingMore ? '불러오는 중...' : '더 보기'}
              </button>
            </div>
          )}
        </>
      )}
    </main>
  );
}
