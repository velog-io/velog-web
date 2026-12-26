import { ArrowUp, List } from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { TocHeading } from '@/lib/markdown';
import { observeHeadings } from './observeHeadings';
import { positionHighlight } from './tocHighlight';
import styles from './PostToc.module.css';

type PostTocProps = {
  headings: TocHeading[];
};

// Keep the overview readable even for posts with hundreds of headings.
function SectionMarks({ headings, activeId, baseLevel }: PostTocProps & {
  activeId: string | null;
  baseLevel: number;
}) {
  const count = Math.min(headings.length, 24);
  const active = headings.findIndex(heading => heading.id === activeId);
  const current = active < 0 ? -1 : Math.floor(active * count / headings.length);
  return (
    <span className={styles.marks} aria-hidden style={{ height: count * 12 }}>
      {Array.from({ length: count }, (_, index) => {
        const heading = headings[Math.floor(index * headings.length / count)];
        return (
          <span
            key={index}
            className={styles.mark}
            data-passed={index < current || undefined}
            style={{ width: 20 - (heading.level - baseLevel) * 5 }}
          />
        );
      })}
      {current >= 0 && (
        <span
          className={styles.cursor}
          style={{ height: `${100 / count}%`, transform: `translateY(${current * 100}%)` }}
        />
      )}
    </span>
  );
}

export function PostToc({ headings }: PostTocProps) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const [mode, setMode] = useState<'hover' | 'expanded' | null>(null);
  const open = mode !== null;
  const panelId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const percent = useRef<HTMLSpanElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const list = listRef.current;
    const article = list?.closest('article');
    if (!list || !article) return;

    let stop: (() => void) | undefined;
    const observer = new ResizeObserver(() => {
      if (list.clientWidth) {
        stop ??= observeHeadings(article, headings, setActiveId, percent.current);
        positionHighlight(list, false);
      } else {
        stop?.();
        stop = undefined;
      }
      if (!trigger.current?.clientWidth) setMode(null);
    });
    observer.observe(list);
    return () => {
      observer.disconnect();
      stop?.();
    };
  }, [headings]);

  useLayoutEffect(() => {
    if (listRef.current) positionHighlight(listRef.current, true);
  }, [activeId]);

  useEffect(() => {
    if (!open) return;
    const button = trigger.current;
    const dock = button?.parentElement;
    function dismiss(event: PointerEvent) {
      if (!dock?.contains(event.target as Node)) setMode(null);
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      if (dock?.contains(document.activeElement)) button?.focus({ preventScroll: true });
      setMode(null);
    }
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  if (headings.length === 0) return null;
  const baseLevel = headings.reduce((min, heading) => Math.min(min, heading.level), 3);

  return (
    <nav className={styles.rail} aria-label="목차">
      <div
        className={styles.dock}
        data-open={open || undefined}
        onPointerLeave={event => {
          if (event.pointerType === 'mouse' && !event.currentTarget.matches(':has(:focus-visible)')) setMode(null);
        }}
        onBlur={event => {
          if (!event.currentTarget.contains(event.relatedTarget)) setMode(null);
        }}
      >
        <button
          type="button"
          className={styles.compact}
          ref={trigger}
          aria-expanded={open}
          aria-controls={panelId}
          onPointerEnter={event => {
            if (event.pointerType === 'mouse' && !open) setMode('hover');
          }}
          onClick={() => setMode(mode === 'expanded' ? null : 'expanded')}
        >
          <span className="sr-only">목차, 읽기 진행률 </span>
          <span className={styles.percent} ref={percent}>0%</span>
          <SectionMarks headings={headings} activeId={activeId} baseLevel={baseLevel} />
        </button>
        <div className={styles.toc} id={panelId}>
          <div className={styles.header}>
            <List size={16} aria-hidden />
            목차
            <button
              className={styles.top}
              type="button"
              aria-label="맨 위로"
              title="맨 위로"
              onClick={() => {
                setMode(null);
                window.scrollTo({
                  top: 0,
                  behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
                });
              }}
            >
              <svg className={styles.progress} viewBox="0 0 32 32" aria-hidden>
                <circle cx="16" cy="16" r="15" pathLength="1" />
              </svg>
              <ArrowUp size={16} aria-hidden />
            </button>
          </div>
          <div className={styles.list} ref={listRef}>
            <span className={styles.highlight} data-highlight="" aria-hidden />
            {headings.map(({ id, level, text }) => (
              <a
                key={id}
                className={styles.item}
                href={`#${id}`}
                onClick={() => setMode(null)}
                aria-current={activeId === id ? 'location' : undefined}
                style={{ paddingLeft: 16 + (level - baseLevel) * 14 }}
              >
                {text}
              </a>
            ))}
          </div>
        </div>
      </div>
    </nav>
  );
}
