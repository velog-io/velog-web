import { optimizeImage } from '@/lib/optimizeImage';
import { useEffect, useRef } from 'react';
import type { SponsoredFeed } from '@/lib/api/cachedApi';
import styles from '@/components/common/PostCard.module.css';
import { observeSponsor, trackSponsor } from './sponsorship';

export function SponsoredCard({ feed }: { feed: SponsoredFeed }) {
  const ref = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    if (ref.current) return observeSponsor(ref.current, feed);
  }, [feed]);

  return (
    <a
      ref={ref}
      href={feed.link}
      rel="sponsored"
      className={`${styles.card} ${styles.home} ${styles.adCard}`}
      onClick={() => trackSponsor('sponsored_click', feed)}
    >
      {feed.thumbnail && (
        <div className={styles.thumbnail}>
          <img src={optimizeImage(feed.thumbnail)} alt="" width={320} height={167} loading="lazy" />
        </div>
      )}
      <div className={styles.content}>
        <h2 className={styles.title}>{feed.title}</h2>
        <p className={`${styles.description} ${styles.clampAd}`}>
          {feed.shortDescription?.replace(/&#x3A;/g, ':')}
          {feed.shortDescription?.length === 150 && '...'}
        </p>
      </div>
      <span className={styles.sponsoredBadge}>Sponsored</span>
    </a>
  );
}
