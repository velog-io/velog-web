import { useEffect, useState } from 'react';
import type { Post } from '@/lib/graphql/types';
import type { TocHeading } from '@/lib/markdown';
import { getBrowserViewer } from '@/lib/currentViewer';
import { FuseSideAd } from './FuseSideAd';
import { shouldShowAds, sidebarAdShown } from './publift';
import { useSidebarViewportFits } from './useSidebarViewportFits';
import { LinkedPostList } from './LinkedPostList';
import { MarkdownView } from './MarkdownView';
import { PostAuthorProfile } from './PostAuthorProfile';
import { PostComments } from './PostComments';
import { PostHead } from './PostHead';
import styles from './PostViewer.module.css';

export type PostViewerProps = {
  enableAds?: boolean;
  post: Post;
  html: string;
  headings: TocHeading[];
  renderedAt: string;
};

export function PostViewer({ enableAds = false, post, html, headings, renderedAt }: PostViewerProps) {
  const [guestPost, setGuestPost] = useState<string | null>(null);
  const fits = useSidebarViewportFits();
  const ads = enableAds && shouldShowAds(guestPost === post.id, post.released_at);
  const hideLikeShare = sidebarAdShown(ads, fits);

  useEffect(() => {
    setGuestPost(null);
    if (!enableAds) return;
    let active = true;
    getBrowserViewer().then(user => {
      if (active && user === null) setGuestPost(post.id);
    }).catch(() => {});
    return () => { active = false; };
  }, [enableAds, post.id]);

  const [followed, setFollowed] = useState(Boolean(post.user.is_followed));

  useEffect(() => {
    setFollowed(Boolean(post.user.is_followed));
  }, [post.id, post.user.is_followed]);

  return (
    <main>
      {ads && <FuseSideAd key={post.id} />}
      <article className={styles.viewer}>
        <PostHead
          post={post}
          headings={headings}
          renderedAt={renderedAt}
          followed={followed}
          onToggleFollow={() => setFollowed((value) => !value)}
          hideLikeShare={hideLikeShare}
        />
        <div className={styles.body}>
          <MarkdownView key={post.id} html={html} nested ads={ads} />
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
