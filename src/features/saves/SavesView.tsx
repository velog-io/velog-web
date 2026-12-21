import { PostSkeletonLines } from '@/components/common/PostCard';
import { VirtualPostList } from '@/components/common/VirtualPostList';
import { usePostPagination } from '@/components/common/PostPagination';
import { POST_PAGE_SIZE, cursorPage } from '@/components/common/postPager';
import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { ConfirmModal } from '@/components/common/ConfirmModal';
import { getUserPosts } from '@/lib/graphql/v3';
import { removePost } from '@/lib/api/posts';
import type { PartialPost } from '@/lib/graphql/types';
import { DisplayDate } from '@/components/common/DisplayDate';
import styles from './SavesView.module.css';

export type SavesViewProps = {
  initialPosts: PartialPost[];
  authenticated: boolean;
  username: string | null;
};

export function SavesView({ initialPosts, authenticated, username }: SavesViewProps) {
  const [targetId, setTargetId] = useState<string | null>(null);
  const { posts, loading, pagination, remove } = usePostPagination(
    username ?? '',
    cursorPage(initialPosts),
    async cursor => {
      if (!username) return cursorPage([]);
      return cursorPage(await getUserPosts({ username, temp_only: true, cursor, limit: POST_PAGE_SIZE }));
    },
  );
  const [error, setError] = useState<string | null>(null);

  const handleConfirmDelete = async () => {
    if (!targetId) return;
    const id = targetId;
    setTargetId(null);
    setError(null);
    try {
      await removePost(id);
      remove(id);
    } catch {
      setError('임시 글을 삭제하지 못했습니다. 다시 시도해주세요.');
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
          <VirtualPostList
            list
            className={styles.list}
            rowClassName={styles.item}
            estimate={180}
            count={posts.length}
            skeleton={loading && <PostSkeletonLines />}
            renderItem={index => {
              const post = posts[index];
              return (
                <div key={post.id}>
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
                </div>
              );
            }}
          />
          {pagination}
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
