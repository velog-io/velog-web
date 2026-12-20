import { useEffect, useState } from 'react';
import type { Post } from '@/lib/graphql/types';
import type { TocHeading } from '@/lib/markdown';
import { LinkedPostList } from './LinkedPostList';
import { MarkdownView } from './MarkdownView';
import { PostAuthorProfile } from './PostAuthorProfile';
import { PostComments } from './PostComments';
import { PostHead } from './PostHead';
import styles from './PostViewer.module.css';

export type PostViewerProps = {
  post: Post;
  html: string;
  headings: TocHeading[];
  renderedAt: string;
};

export function PostViewer({ post, html, headings, renderedAt }: PostViewerProps) {
  const [followed, setFollowed] = useState(Boolean(post.user.is_followed));

  useEffect(() => {
    setFollowed(Boolean(post.user.is_followed));
  }, [post.id, post.user.is_followed]);

  return (
    <main>
      <article className={styles.viewer}>
        <PostHead
          post={post}
          headings={headings}
          renderedAt={renderedAt}
          followed={followed}
          onToggleFollow={() => setFollowed((value) => !value)}
        />
        <div className={styles.body}>
          <MarkdownView html={html} nested />
        </div>
        <PostAuthorProfile
          user={post.user}
          followed={followed}
          onToggleFollow={() => setFollowed((value) => !value)}
        />
        <LinkedPostList linkedPosts={post.linked_posts} />
        <PostComments
          key={post.id}
          postId={post.id}
          comments={post.comments}
          count={post.comments_count}
          renderedAt={renderedAt}
        />
      </article>
    </main>
  );
}
