import { useEffect, useRef } from 'react';
import { useFollow } from '@/components/common/FollowButton';
import type { Post } from '@/lib/graphql/types';
import type { TocHeading } from '@/lib/markdown';
import { useViewer } from '@/lib/currentViewer';
import { FuseSideAd } from './FuseSideAd';
import { isPostAdEligible, sidebarContent } from './publift';
import { useSidebarViewportFits } from './useSidebarViewportFits';
import { LinkedPostList } from './LinkedPostList';
import { MarkdownView } from './MarkdownView';
import { PostAuthorProfile } from './PostAuthorProfile';
import { PostComments } from './PostComments';
import { PostHead } from './PostHead';
import { RelatedPosts } from './RelatedPosts';
import { recordPostView } from './recordPostView';
import styles from './PostViewer.module.css';

export type PostViewerProps = {
  enableAds?: boolean;
  post: Post;
  commentHtml?: string[];
  html: string;
  headings: TocHeading[];
  renderedAt: string;
};

export function PostViewer({ enableAds = false, post, html, headings, renderedAt, commentHtml }: PostViewerProps) {
  const viewer = useViewer();
  const demo = post.id.startsWith('demo-');
  const isAuthor = Boolean(viewer && viewer.id === post.user.id);
  const fits = useSidebarViewportFits();
  const eligible = enableAds && isPostAdEligible(post.released_at, renderedAt);
  const ads = eligible && (viewer === undefined ? null : viewer === null);
  const sidebar = sidebarContent(ads, fits);

  const { followed, onToggleFollow, pending, loginModal } = useFollow(post.user.id, !!post.user.is_followed, demo);
  const lastViewedId = useRef<string | null>(null);

  useEffect(() => {
    if (demo || lastViewedId.current === post.id) return;
    lastViewedId.current = post.id;
    void recordPostView(window.location.pathname, document.referrer);
  }, [demo, post.id]);

  return (
    <main>
      {sidebar === 'ad' && <FuseSideAd key={post.id} />}
      <article className={styles.viewer}>
        <PostHead
          post={post}
          headings={headings}
          renderedAt={renderedAt}
          followed={followed}
          onToggleFollow={onToggleFollow}
          followPending={pending}
          isAuthor={isAuthor}
          hideLikeShare={sidebar !== 'buttons'}
        />
        <div className={styles.body}>
          <MarkdownView key={post.id} html={html} nested ads={ads === true} />
        </div>
        <PostAuthorProfile
          user={post.user}
          followed={followed}
          onToggleFollow={onToggleFollow}
          followPending={pending}
        />
        <LinkedPostList linkedPosts={post.linked_posts} />
        <PostComments
          key={post.id}
          postId={post.id}
          viewerId={demo ? 'local-user' : viewer?.id}
          authorId={post.user.id}
          comments={post.comments}
          commentHtml={commentHtml}
          count={post.comments_count}
          renderedAt={renderedAt}
        />
      </article>
      {!demo && !post.is_temp && (
        <RelatedPosts key={`related-${post.id}`} postId={post.id} contained={ads !== false} />
      )}
      {loginModal}
    </main>
  );
}
