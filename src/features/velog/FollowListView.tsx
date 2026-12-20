import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import userThumbnail from '@/assets/user-thumbnail.png';
import { followUser, unfollowUser, type FollowUserItem } from '@/lib/graphql/v3';
import styles from './VelogProfile.module.css';

export type FollowListViewProps = {
  title: string;
  initialUsers: FollowUserItem[];
};

export function FollowListView({ title, initialUsers }: FollowListViewProps) {
  const [users, setUsers] = useState<FollowUserItem[]>(initialUsers);

  const toggleFollow = async (target: FollowUserItem) => {
    const prev = target.is_followed;
    setUsers((list) =>
      list.map((u) => (u.userId === target.userId ? { ...u, is_followed: !prev } : u)),
    );
    try {
      if (prev) {
        await unfollowUser(target.userId);
      } else {
        await followUser(target.userId);
      }
    } catch {
      setUsers((list) =>
        list.map((u) => (u.userId === target.userId ? { ...u, is_followed: prev } : u)),
      );
    }
  };

  return (
    <section>
      <h2 className={styles.displayName} style={{ margin: '2rem 0 1rem' }}>
        {title}
      </h2>
      {users.length === 0 ? (
        <div className={styles.empty}>표시할 사용자가 없습니다.</div>
      ) : (
        <div className={styles.followList}>
          {users.map((u) => (
            <div key={u.id} className={styles.followItem}>
              <Link
                to="/$username/posts"
                params={{ username: '@' + u.username }}
                className={styles.followUserLink}
              >
                <img
                  src={u.profile.thumbnail || userThumbnail}
                  alt={u.profile.display_name}
                  className={styles.followAvatar}
                />
                <div style={{ minWidth: 0 }}>
                  <div className={styles.followName}>{u.profile.display_name}</div>
                  {u.profile.short_bio && <div className={styles.followBio}>{u.profile.short_bio}</div>}
                </div>
              </Link>
              <button
                type="button"
                className={[styles.followBtn, u.is_followed ? styles.followBtnActive : '']
                  .filter(Boolean)
                  .join(' ')}
                onClick={() => void toggleFollow(u)}
              >
                {u.is_followed ? '팔로잉' : '팔로우'}
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
