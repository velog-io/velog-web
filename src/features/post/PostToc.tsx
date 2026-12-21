import { useEffect, useState } from 'react';
import type { TocHeading } from '@/lib/markdown';
import styles from './PostToc.module.css';

type PostTocProps = {
  headings: TocHeading[];
};

type HeadingPosition = {
  id: string;
  top: number;
};

function scrollTop() {
  return window.scrollY || document.documentElement.scrollTop || 0;
}

export function PostToc({ headings }: PostTocProps) {
  const [activeId, setActiveId] = useState<string | null>(null);

  useEffect(() => {
    if (headings.length === 0) return;

    let positions: HeadingPosition[] = [];

    const updateActive = () => {
      const top = scrollTop();
      const current = [...positions].reverse().find((item) => top >= item.top - 4);
      setActiveId(current?.id ?? null);
    };

    const measure = () => {
      const top = scrollTop();
      positions = headings.map((heading) => {
        const element = document.getElementById(heading.id);
        if (!element) return { id: heading.id, top: 0 };
        const margin = parseFloat(getComputedStyle(element).scrollMarginTop) || 0;
        return {
          id: heading.id,
          top: element.getBoundingClientRect().top + top - margin,
        };
      });
      updateActive();
    };

    measure();
    window.addEventListener('scroll', updateActive, { passive: true });
    window.addEventListener('resize', measure);

    const observer = new ResizeObserver(measure);
    observer.observe(document.body);

    return () => {
      window.removeEventListener('scroll', updateActive);
      window.removeEventListener('resize', measure);
      observer.disconnect();
    };
  }, [headings]);

  if (headings.length === 0) return null;

  return (
    <div className={styles.rail}>
      <nav className={styles.toc} aria-label="목차">
        {headings.map((heading) => (
          <div
            key={heading.id}
            className={activeId === heading.id ? styles.itemActive : styles.item}
            style={{ marginLeft: heading.level * 12 }}
          >
            <a href={`#${heading.id}`}>{heading.text}</a>
          </div>
        ))}
      </nav>
    </div>
  );
}
