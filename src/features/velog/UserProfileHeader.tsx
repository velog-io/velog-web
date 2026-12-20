import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import userThumbnail from '@/assets/user-thumbnail.png';
import { followUser, unfollowUser, type UserFollowInfo } from '@/lib/graphql/v3';
import styles from './VelogProfile.module.css';

export type UserProfileHeaderProps = {
  username: string;
  userInfo: UserFollowInfo | null;
  activeTab?: 'posts' | 'series' | 'about';
  showTabs?: boolean;
};

export function UserProfileHeader({
  username,
  userInfo,
  activeTab = 'posts',
  showTabs = true,
}: UserProfileHeaderProps) {
  const [followed, setFollowed] = useState(Boolean(userInfo?.is_followed));
  const [followersCount, setFollowersCount] = useState(userInfo?.followers_count ?? 0);

  const handleToggleFollow = async () => {
    if (!userInfo) return;
    const prev = followed;
    setFollowed(!prev);
    setFollowersCount((c) => Math.max(0, c + (prev ? -1 : 1)));
    try {
      if (prev) {
        await unfollowUser(userInfo.id);
      } else {
        await followUser(userInfo.id);
      }
    } catch {
      setFollowed(prev);
      setFollowersCount((c) => Math.max(0, c + (prev ? 1 : -1)));
    }
  };

  const links = userInfo?.profile.profile_links ?? {};
  const atUsername = '@' + username;

  return (
    <>
      <section className={styles.profileHead}>
        <img
          src={userInfo?.profile.thumbnail || userThumbnail}
          alt={userInfo?.profile.display_name || username}
          className={styles.avatar}
        />
        <div className={styles.profileInfo}>
          <h1 className={styles.displayName}>
            {userInfo?.profile.display_name || username}
          </h1>
          {userInfo?.profile.short_bio && (
            <p className={styles.bio}>{userInfo.profile.short_bio}</p>
          )}
        </div>
      </section>

      <div className={styles.divider} />

      <div className={styles.metaRow}>
        <div className={styles.socialLinks}>
          {links.github && (
            <a
              href={'https://github.com/' + links.github}
              target="_blank"
              rel="noreferrer"
              className={styles.socialLink}
            >
              GitHub
            </a>
          )}
          {links.twitter && (
            <a
              href={'https://twitter.com/' + links.twitter}
              target="_blank"
              rel="noreferrer"
              className={styles.socialLink}
            >
              Twitter
            </a>
          )}
          {links.url && (
            <a href={links.url} target="_blank" rel="noreferrer" className={styles.socialLink}>
              Website
            </a>
          )}
          {links.email && (
            <a href={'mailto:' + links.email} className={styles.socialLink}>
              Email
            </a>
          )}
        </div>

        <div className={styles.followRow}>
          <Link
            to="/$username/followers"
            params={{ username: atUsername }}
            className={styles.followStat}
          >
            <b>{followersCount}</b>팔로워
          </Link>
          <Link
            to="/$username/followings"
            params={{ username: atUsername }}
            className={styles.followStat}
          >
            <b>{userInfo?.followings_count ?? 0}</b>팔로잉
          </Link>
          {userInfo && (
            <button
              type="button"
              className={[styles.followBtn, followed ? styles.followBtnActive : '']
                .filter(Boolean)
                .join(' ')}
              onClick={() => void handleToggleFollow()}
            >
              {followed ? '팔로잉' : '팔로우'}
            </button>
          )}
        </div>
      </div>

      {showTabs && (
        <nav className={styles.tabs} aria-label="유저 벨로그 탭">
          <Link
            to="/$username/posts"
            params={{ username: atUsername }}
            className={[styles.tab, activeTab === 'posts' ? styles.tabActive : ''].filter(Boolean).join(' ')}
          >
            글
          </Link>
          <Link
            to="/$username/series"
            params={{ username: atUsername }}
            className={[styles.tab, activeTab === 'series' ? styles.tabActive : ''].filter(Boolean).join(' ')}
          >
            시리즈
          </Link>
          <Link
            to="/$username/about"
            params={{ username: atUsername }}
            className={[styles.tab, activeTab === 'about' ? styles.tabActive : ''].filter(Boolean).join(' ')}
          >
            소개
          </Link>
        </nav>
      )}
    </>
  );
}
