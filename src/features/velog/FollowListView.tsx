import { optimizeImage } from '@/lib/optimizeImage';
import { FollowButton } from '@/components/common/FollowButton';
import { Link } from '@tanstack/react-router';
import userThumbnail from '@/assets/user-thumbnail.png';
import type { FollowUserItem } from '@/lib/graphql/v3';
import styles from './VelogProfile.module.css';

export type FollowListViewProps = {
  title: string;
  initialUsers: FollowUserItem[];
};

export function FollowListView({ title, initialUsers }: FollowListViewProps) {
  return (
    <section>
      <h2 className={styles.displayName} style={{ margin: '2rem 0 1rem' }}>
        {title}
      </h2>
      {initialUsers.length === 0 ? (
        <div className={styles.empty}>표시할 사용자가 없습니다.</div>
      ) : (
        <div className={styles.followList}>
          {initialUsers.map((u) => (
            <div key={u.id} className={styles.followItem}>
              <Link
                to="/$username/posts"
                params={{ username: '@' + u.username }}
                className={styles.followUserLink}
              >
                <img
                  src={optimizeImage(u.profile.thumbnail) || userThumbnail}
                  alt={u.profile.display_name}
                  className={styles.followAvatar}
                />
                <div style={{ minWidth: 0 }}>
                  <div className={styles.followName}>{u.profile.display_name}</div>
                  {u.profile.short_bio && <div className={styles.followBio}>{u.profile.short_bio}</div>}
                </div>
              </Link>
              <FollowButton
                userId={u.userId}
                initialFollowed={u.is_followed}
                className={styles.followBtn}
                activeClassName={styles.followBtnActive}
              />
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
