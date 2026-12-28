import { optimizeImage } from '@/lib/optimizeImage';
import { useId } from 'react';
import { useFollow } from '@/components/common/FollowButton';
import { Link } from '@tanstack/react-router';
import userThumbnail from '@/assets/user-thumbnail.png';
import type { UserFollowInfo } from '@/lib/graphql/v3';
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
  const initialFollowed = !!userInfo?.is_followed;
  const { followed, pending, onToggleFollow, loginModal } = useFollow(userInfo?.id, initialFollowed);
  const followersCount = Math.max(0, (userInfo?.followers_count ?? 0) + Number(followed) - Number(initialFollowed));
  const emailTooltipId = useId();
  const socialLinks = buildSocialLinks(userInfo?.profile.profile_links);
  const socialRel = userInfo?.is_trusted_writer === false ? 'ugc nofollow noopener noreferrer' : 'noopener noreferrer';
  const atUsername = '@' + username;

  return (
    <>
      <header className={styles.profileHead}>
        <img
          src={optimizeImage(userInfo?.profile.thumbnail) || userThumbnail}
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
                {...(item.external ? { target: '_blank', rel: socialRel } : {})}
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
          {onToggleFollow && (
            <button
              type="button"
              className={[styles.followBtn, followed ? styles.followBtnActive : '']
                .filter(Boolean)
                .join(' ')}
              onClick={onToggleFollow}
              disabled={pending}
            >
              {followed ? '팔로잉' : '팔로우'}
            </button>
          )}
        </div>
      </div>

      {loginModal}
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
