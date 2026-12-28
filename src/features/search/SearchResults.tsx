import { memo, useMemo, useState, type ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { LockKeyhole, MessageCircle } from 'lucide-react';
import userThumbnail from '@/assets/user-thumbnail.png';
import { DisplayDate } from '@/components/common/DisplayDate';
import { LikeIcon } from '@/components/common/PostIcons';
import { VirtualPostList } from '@/components/common/VirtualPostList';
import type { PartialPost } from '@/lib/graphql/types';
import { optimizeImage } from '@/lib/optimizeImage';
import { createSearchMatcher } from './highlight';
import styles from './SearchResults.module.css';

type Matcher = ReturnType<typeof createSearchMatcher>;

function highlight(text: string, matches: ReturnType<Matcher>, excerpt = false) {
  if (!matches.length) return text;
  const nodes: ReactNode[] = [];
  let offset = 0;
  // Bring late matches into the first two lines of a long description.
  if (excerpt && matches[0].start > 32) {
    const before = text.slice(0, matches[0].start);
    const context = [...before].slice(-12).join('').replace(/^\S*\s+/, '');
    offset = before.length - context.length;
    nodes.push('…');
  }
  for (const { start, end } of matches) {
    nodes.push(text.slice(offset, start), <mark key={start}>{text.slice(start, end)}</mark>);
    offset = end;
  }
  nodes.push(text.slice(offset));
  return nodes;
}

function Thumbnail({ src, index }: { src: string | null; index: number }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return <div className={`${styles.thumbnail} ${styles.placeholder}`} aria-hidden="true" />;
  }
  return (
    <div className={styles.thumbnail}>
      <img
        src={optimizeImage(src)}
        alt=""
        loading={index < 3 ? 'eager' : 'lazy'}
        decoding="async"
        onError={() => setFailed(true)}
      />
    </div>
  );
}

type ResultProps = { post: PartialPost; index: number; hideUser: boolean; match: Matcher };

const SearchResult = memo(function SearchResult({ post, index, hideUser, match }: ResultProps) {
  const { username, profile } = post.user;
  const title = post.title || post.url_slug;
  const description = post.short_description.replace(/&#x3A;/g, ':');
  const titleHits = match(title);
  const descriptionHits = match(description);
  const tags = post.tags.map(tag => ({ tag, matches: match(tag) }))
    .sort((a, b) => Number(!!b.matches.length) - Number(!!a.matches.length))
    .slice(0, 2);
  // Narrow screens omit the tag links. Preserve a tag-only hit in the excerpt.
  const tagHit = !titleHits.length && !descriptionHits.length && tags.find(item => item.matches.length);

  return (
    <article className={styles.result}>
      <Link to={`/@${username}/${post.url_slug}` as string} className={styles.post} aria-label={title} title={title}>
        <Thumbnail key={post.thumbnail} src={post.thumbnail} index={index} />
        <div className={styles.text}>
          <h2>{highlight(title, titleHits)}</h2>
          {(description || tagHit) && (
            <p>
              {tagHit && <span className={styles.tagHit}>#{highlight(tagHit.tag, tagHit.matches)} </span>}
              {highlight(description, descriptionHits, true)}
            </p>
          )}
        </div>
      </Link>
      <div className={styles.meta}>
        {!hideUser && (
          <Link to={`/@${username}/posts` as string} rel="author" className={styles.author}>
            <img src={optimizeImage(profile.thumbnail) || userThumbnail} width={18} height={18} alt="" loading="lazy" />
            <span>{profile.display_name || username}</span>
          </Link>
        )}
        <DisplayDate value={post.released_at} />
        <span className={styles.stat}>
          <LikeIcon size={13} /><span className="sr-only">좋아요 </span>{post.likes.toLocaleString('ko-KR')}
        </span>
        <span className={styles.stat}>
          <MessageCircle size={14} aria-hidden /><span className="sr-only">댓글 </span>{post.comments_count}
        </span>
        {post.is_private && (
          <span className={styles.stat}><LockKeyhole size={13} aria-hidden /><span className="sr-only">비공개</span></span>
        )}
        <div className={styles.tags}>
          {tags.map(({ tag, matches }) => (
            <Link key={tag} to="/tags/$tag" params={{ tag }}>#{highlight(tag, matches)}</Link>
          ))}
        </div>
      </div>
    </article>
  );
});

type SearchResultsProps = { posts: PartialPost[]; query: string; loading: boolean; hideUser: boolean };

export const SearchResults = memo(function SearchResults({ posts, query, loading, hideUser }: SearchResultsProps) {
  const match = useMemo(() => createSearchMatcher(query), [query]);
  return (
    <VirtualPostList
      count={posts.length}
      estimate={145}
      skeleton={loading && (
        <div className={styles.result} aria-hidden="true">
          <div className={styles.thumbnail} />
          <div className={styles.skeleton}><span /><span /><span /></div>
        </div>
      )}
      renderItem={index => (
        <SearchResult key={posts[index].id} post={posts[index]} index={index} match={match} hideUser={hideUser} />
      )}
    />
  );
});
