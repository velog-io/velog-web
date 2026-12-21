import { useMemo, useState } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp } from 'lucide-react';
import type { SeriesPost } from '@/lib/graphql/types';
import styles from './PostSeriesInfo.module.css';

type PostSeriesInfoProps = {
  name: string;
  urlSlug: string;
  username: string;
  postId: string;
  posts: NonNullable<SeriesPost['post']>[];
};

export function PostSeriesInfo({ name, urlSlug, username, postId, posts }: PostSeriesInfoProps) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const currentIndex = useMemo(
    () => posts.findIndex((post) => post.id === postId),
    [postId, posts],
  );
  const previous = currentIndex > 0 ? posts[currentIndex - 1] : null;
  const next = currentIndex >= 0 && currentIndex < posts.length - 1 ? posts[currentIndex + 1] : null;

  return (
    <section className={styles.card}>
      <h2>
        <Link to={`/@${username}/series/${urlSlug}` as string}>{name}</Link>
      </h2>
      <span className={styles.ribbon} aria-hidden="true" />
      {open && (
        <ol className={styles.list}>
          {posts.map((post) => (
            <li key={post.id}>
              <Link
                to="/$username/$urlSlug"
                params={{ username: `@${post.user.username}`, urlSlug: post.url_slug }}
                className={post.id === postId ? styles.current : undefined}
              >
                {post.title}
              </Link>
            </li>
          ))}
        </ol>
      )}
      <div className={styles.footer}>
        <button type="button" className={styles.fold} onClick={() => setOpen((value) => !value)}>
          {open ? <ChevronUp size={22} /> : <ChevronDown size={22} />}
          {open ? '숨기기' : '목록 보기'}
        </button>
        <div className={styles.right}>
          <span className={styles.counter}>
            {currentIndex >= 0 ? currentIndex + 1 : 0}/{posts.length}
          </span>
          <div className={styles.nav}>
            <button
              type="button"
              className={styles.navButton}
              disabled={!previous}
              aria-label="시리즈 이전 글"
              onClick={() => {
                if (!previous) return;
                void navigate({ to: "/$username/$urlSlug", params: { username: `@${previous.user.username}`, urlSlug: previous.url_slug } });
              }}
            >
              <ChevronLeft size={18} />
            </button>
            <button
              type="button"
              className={styles.navButton}
              disabled={!next}
              aria-label="시리즈 다음 글"
              onClick={() => {
                if (!next) return;
                void navigate({ to: "/$username/$urlSlug", params: { username: `@${next.user.username}`, urlSlug: next.url_slug } });
              }}
            >
              <ChevronRight size={18} />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
