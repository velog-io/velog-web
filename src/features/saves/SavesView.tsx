import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { ConfirmModal } from '@/components/common/ConfirmModal';
import { getPostList, removePost } from '@/lib/graphql/post';
import type { PartialPost } from '@/lib/graphql/types';
import { DisplayDate } from '@/components/common/DisplayDate';
import styles from './SavesView.module.css';

export type SavesViewProps = {
  initialPosts: PartialPost[];
  authenticated: boolean;
  username: string | null;
};

const PAGE_LIMIT = 20;

export function SavesView({ initialPosts, authenticated, username }: SavesViewProps) {
  const [posts, setPosts] = useState<PartialPost[]>(initialPosts);
  const [targetId, setTargetId] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(initialPosts.length >= PAGE_LIMIT);
  const [error, setError] = useState<string | null>(null);

  const handleConfirmDelete = async () => {
    if (!targetId) return;
    const id = targetId;
    setTargetId(null);
    setError(null);
    try {
      await removePost(id);
      setPosts((prev) => prev.filter((item) => item.id !== id));
    } catch {
      setError('임시 글을 삭제하지 못했습니다. 다시 시도해주세요.');
    }
  };

  const handleLoadMore = async () => {
    if (loadingMore || !hasMore || !username) return;
    const cursor = posts[posts.length - 1]?.id;
    if (!cursor) return;
    setLoadingMore(true);
    try {
      const next = await getPostList({
        username,
        temp_only: true,
        cursor,
        limit: PAGE_LIMIT,
      });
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
      <h1 className={styles.heading}>임시 글 목록</h1>
      {error && <p className={styles.description}>{error}</p>}
      {!authenticated ? (
        <div className={styles.empty}>로그인 후 임시 저장한 글을 확인할 수 있습니다.</div>
      ) : posts.length === 0 ? (
        <div className={styles.empty}>임시 저장한 글이 없습니다.</div>
      ) : (
        <>
          <ul className={styles.list}>
            {posts.map((post) => (
              <li key={post.id} className={styles.item}>
                <Link to="/write" search={{ id: post.id }} className={styles.title}>
                  {post.title || '제목 없음'}
                </Link>
                {post.short_description && (
                  <p className={styles.description}>{post.short_description}</p>
                )}
                <div className={styles.footer}>
                  <span><DisplayDate value={post.updated_at || post.released_at} /></span>
                  <button
                    type="button"
                    className={styles.deleteButton}
                    onClick={() => setTargetId(post.id)}
                  >
                    삭제
                  </button>
                </div>
              </li>
            ))}
          </ul>
          {hasMore && (
            <div className={styles.moreWrap}>
              <button
                type="button"
                className={styles.moreButton}
                disabled={loadingMore}
                onClick={handleLoadMore}
              >
                {loadingMore ? '불러오는 중...' : '더 보기'}
              </button>
            </div>
          )}
        </>
      )}

      <ConfirmModal
        visible={targetId !== null}
        title="임시 글 삭제"
        message="임시 저장한 글을 삭제하시겠습니까? 삭제한 글은 복구할 수 없습니다."
        confirmLabel="확인"
        cancelLabel="취소"
        destructive
        onCancel={() => setTargetId(null)}
        onConfirm={() => void handleConfirmDelete()}
      />
    </main>
  );
}
