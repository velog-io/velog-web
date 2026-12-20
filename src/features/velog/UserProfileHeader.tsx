import { useId, useState } from 'react';
import { Link } from '@tanstack/react-router';
import userThumbnail from '@/assets/user-thumbnail.png';
import { followUser, unfollowUser, type UserFollowInfo } from '@/lib/graphql/v3';
import { EmailIcon, FacebookSquareIcon, GithubIcon, HomeIcon, TwitterIcon } from './SocialIcons';
import { buildSocialLinks, type SocialLinkKind } from './socialLinks';
import styles from './VelogProfile.module.css';

const socialIcons: Record<SocialLinkKind, typeof GithubIcon> = {
  github: GithubIcon,
  twitter: TwitterIcon,
  facebook: FacebookSquareIcon,
  url: HomeIcon,
  email: EmailIcon,
};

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

  const emailTooltipId = useId();
  const socialLinks = buildSocialLinks(userInfo?.profile.profile_links);
  const atUsername = '@' + username;

  return (
    <>
      <header className={styles.profileHead}>
        <img
          src={userInfo?.profile.thumbnail || userThumbnail}
          alt={userInfo?.profile.display_name || username}
          className={styles.avatar}
          width={128}
          height={128}
          loading="lazy"
          decoding="async"
        />
        <div className={styles.profileInfo}>
          <h1 className={styles.displayName}>
            {userInfo?.profile.display_name || username}
          </h1>
          {userInfo?.profile.short_bio && (
            <p className={styles.bio}>{userInfo.profile.short_bio}</p>
          )}
        </div>
      </header>

      <div className={styles.divider} />

      <div className={styles.metaRow}>
        <div className={styles.socialLinks}>
          {socialLinks.map((item) => {
            const Icon = socialIcons[item.kind];
            return (
              <a
                key={item.kind}
                href={item.href}
                className={styles.socialLink}
                aria-label={item.label}
                title={item.title}
                {...(item.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                {...(item.tooltip ? { 'aria-describedby': emailTooltipId } : {})}
              >
                <Icon />
                {item.tooltip ? (
                  <span id={emailTooltipId} className={styles.emailTooltip} role="tooltip">
                    {item.tooltip}
                  </span>
                ) : null}
              </a>
            );
          })}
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
        <nav className={styles.tabs} aria-label="블로그 메뉴">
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
