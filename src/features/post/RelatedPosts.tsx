import { ChallengeRequiredError } from '@/lib/api/challenge';
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { PostCardGrid } from '@/components/common/PostCardGrid';
import { getRecommendedPosts } from '@/lib/graphql/post';
import styles from './RelatedPosts.module.css';

type RelatedPostsProps = {
  postId: string;
  contained: boolean;
};

export function RelatedPosts(props: RelatedPostsProps) {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    // Start at the halfway point, including short pages and restored scroll positions.
    const check = () => {
      if ((window.scrollY + window.innerHeight) * 2 < document.documentElement.scrollHeight) return;
      setReady(true);
      stop();
    };
    function stop() {
      window.removeEventListener('scroll', check);
      window.removeEventListener('resize', check);
    }
    window.addEventListener('scroll', check, { passive: true });
    window.addEventListener('resize', check);
    check();
    return stop;
  }, []);

  return ready ? <RecommendationGrid {...props} /> : null;
}

function RecommendationGrid({ postId, contained }: RelatedPostsProps) {
  const { data } = useQuery({
    queryKey: ['recommendedPosts', postId],
    queryFn: ({ signal }) => getRecommendedPosts(postId, signal),
    staleTime: 5 * 60_000,
    retry: (count, error) => count < 1 && !(error instanceof ChallengeRequiredError),
  });
  if (!data?.length) return null;

  return (
    <section className={contained ? styles.contained : styles.wide} aria-labelledby="related-heading">
      <h2 className={styles.title} id="related-heading">관심 있을 만한 포스트</h2>
      <div className={styles.wrapper}>
        <PostCardGrid posts={data} forPost />
      </div>
    </section>
  );
}
