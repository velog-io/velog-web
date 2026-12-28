import { optimizeImage } from '@/lib/optimizeImage';
import { useState } from 'react';
import { Facebook, Github, House, Mail, Twitter } from 'lucide-react';
import { Link } from '@tanstack/react-router';
import type { PostUser } from '@/lib/graphql/types';
import styles from './PostAuthorProfile.module.css';

type PostAuthorProfileProps = {
  user: PostUser;
  followed: boolean;
  onToggleFollow?: () => void;
  followPending?: boolean;
};

function withProtocol(url: string) {
  return /^https?:\/\//.test(url) ? url : `https://${url}`;
}

function socialId(value: string) {
  return value.split('/').filter(Boolean).pop() ?? value;
}

function Avatar({ src, name }: { src: string | null; name: string }) {
  if (src) {
    return <img src={optimizeImage(src)} alt={name} width={128} height={128} loading="lazy" decoding="async" />;
  }
  const letter = name.trim().charAt(0).toUpperCase() || 'V';
  return (
    <span className={styles.fallback} aria-hidden="true">
      {letter}
    </span>
  );
}

export function PostAuthorProfile({ user, followed, onToggleFollow, followPending }: PostAuthorProfileProps) {
  const links = user.profile.profile_links ?? {};
  const socialRel = user.is_trusted_writer === false ? 'ugc nofollow noreferrer' : 'noreferrer';
  const displayName = user.profile.display_name || user.username;
  const profileUrl = `/@${user.username}/posts`;
  const [hovering, setHovering] = useState(false);
  const followLabel = !followed ? '팔로우' : hovering ? '언팔로우' : '팔로잉';

  return (
    <section className={styles.profile}>
      <div className={styles.row}>
        <div className={styles.identity}>
          <Link rel="author" to={profileUrl as string} className={styles.avatarLink} aria-label={`${displayName} 프로필`}>
            <Avatar src={user.profile.thumbnail} name={displayName} />
          </Link>
          <div>
            <div className={styles.name}>
              <Link rel="author" to={profileUrl as string}>{displayName}</Link>
            </div>
            {user.profile.short_bio && <p className={styles.bio}>{user.profile.short_bio}</p>}
          </div>
        </div>
        {onToggleFollow && (
          <button
            type="button"
            className={followed ? styles.following : styles.follow}
            onClick={onToggleFollow}
            disabled={followPending}
            onMouseEnter={() => setHovering(true)}
            onMouseLeave={() => setHovering(false)}
          >
            {followLabel}
          </button>
        )}
      </div>
      <div className={styles.divider} />
      <div className={styles.links}>
        {links.github && (
          <a href={`https://github.com/${socialId(links.github)}`} target="_blank" rel={socialRel} aria-label="GitHub">
            <Github size={28} strokeWidth={1.75} />
          </a>
        )}
        {links.twitter && (
          <a href={`https://twitter.com/${socialId(links.twitter)}`} target="_blank" rel={socialRel} aria-label="Twitter">
            <Twitter size={28} strokeWidth={1.75} />
          </a>
        )}
        {links.facebook && (
          <a
            href={`https://facebook.com/${socialId(links.facebook)}`}
            target="_blank"
            rel={socialRel}
            aria-label="Facebook"
          >
            <Facebook size={28} strokeWidth={1.75} />
          </a>
        )}
        {links.url && (
          <a href={withProtocol(links.url)} target="_blank" rel={socialRel} aria-label="웹사이트">
            <House size={28} strokeWidth={1.75} />
          </a>
        )}
        {links.email && (
          <a href={`mailto:${links.email}`} aria-label={links.email}>
            <Mail size={28} strokeWidth={1.75} />
          </a>
        )}
      </div>
    </section>
  );
}
