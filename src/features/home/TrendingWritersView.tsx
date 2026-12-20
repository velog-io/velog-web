import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import userThumbnail from '@/assets/user-thumbnail.png';
import { followUser, unfollowUser, type TrendingWriter } from '@/lib/graphql/v3';
import styles from './TrendingWritersView.module.css';

export type TrendingWritersViewProps = {
  initialWriters: TrendingWriter[];
};

export function TrendingWritersView({ initialWriters }: TrendingWritersViewProps) {
  const [followedMap, setFollowedMap] = useState<Record<string, boolean>>({});

  const toggleFollow = async (userId: string) => {
    const currentlyFollowed = Boolean(followedMap[userId]);
    setFollowedMap((prev) => ({ ...prev, [userId]: !currentlyFollowed }));
    try {
      if (currentlyFollowed) {
        await unfollowUser(userId);
      } else {
        await followUser(userId);
      }
    } catch {
      setFollowedMap((prev) => ({ ...prev, [userId]: currentlyFollowed }));
    }
  };

  return (
    <main className={styles.main}>
      <h1 className={styles.heading}>트렌딩 작가</h1>
      <p className={styles.sub}>지금 벨로그에서 주목받고 있는 개발자 작가들을 만나보세요.</p>

      {initialWriters.length === 0 ? (
        <div className={styles.empty}>표시할 트렌딩 작가가 없습니다.</div>
      ) : (
        <div className={styles.grid}>
          {initialWriters.map((writer) => {
            const isFollowed = Boolean(followedMap[writer.user.id]);
            return (
              <article key={writer.id} className={styles.card}>
                <div className={styles.cardHead}>
                  <Link
                    to={('/@' + writer.user.username + '/posts') as string}
                    className={styles.userLink}
                  >
                    <img
                      src={writer.user.profile.thumbnail || userThumbnail}
                      alt={writer.user.profile.display_name}
                      className={styles.avatar}
                    />
                    <div style={{ minWidth: 0 }}>
                      <div className={styles.name}>{writer.user.profile.display_name}</div>
                      <div className={styles.username}>@{writer.user.username}</div>
                    </div>
                  </Link>
                  <button
                    type="button"
                    className={[styles.followBtn, isFollowed ? styles.followBtnActive : '']
                      .filter(Boolean)
                      .join(' ')}
                    onClick={() => void toggleFollow(writer.user.id)}
                  >
                    {isFollowed ? '팔로잉' : '팔로우'}
                  </button>
                </div>

                {writer.posts.length > 0 && (
                  <ul className={styles.postList}>
                    {writer.posts.map((post) => (
                      <li key={post.url_slug}>
                        <Link
                          to="/$username/$urlSlug"
                          params={{ username: '@' + writer.user.username, urlSlug: post.url_slug }}
                          className={styles.postLink}
                        >
                          {post.title}
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </article>
            );
          })}
        </div>
      )}
    </main>
  );
}
