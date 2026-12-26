import { Link, useLocation } from '@tanstack/react-router';
import { ChevronDown } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';
import type { TrendingTimeframe } from '@/lib/graphql/v3';
import { gtag } from '@/lib/gtag';
import { categoryName, categoryOrder } from './categories';
import type { HomeTabMode } from './HomeFeedView';
import styles from './CategoryPicker.module.css';

function updateEdges(row: HTMLElement) {
  row.toggleAttribute('data-left', row.scrollLeft > 1);
  row.toggleAttribute('data-end', row.scrollLeft + row.clientWidth >= row.scrollWidth - 1);
}

function reveal(row: HTMLElement, link: HTMLElement) {
  const bounds = row.getBoundingClientRect();
  const item = link.getBoundingClientRect();
  // Move only the horizontal strip. scrollIntoView can undo page restoration.
  if (item.left < bounds.left + 16 || item.right > bounds.right - 16) {
    row.scrollLeft += item.left - bounds.left - (bounds.width - item.width) / 2;
  }
}

type CategoryPickerProps = {
  names?: string[];
  mode: Exclude<HomeTabMode, 'feed'>;
  timeframe?: TrendingTimeframe;
};

export function CategoryPicker({ names, mode, timeframe }: CategoryPickerProps) {
  const category = useLocation({ select: location => location.search.category });
  const row = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const [expanded, setExpanded] = useState(false);
  const ids = categoryOrder(names);
  // Reserve the control in SSR. The weekly list exceeds even the widest home grid.
  const [overflow, setOverflow] = useState(ids.length > 0);

  useLayoutEffect(() => {
    const strip = row.current!;
    const nav = strip.parentElement!;
    function measure() {
      // Compare with the full row, independently of the button and wrapping.
      let overflows = strip.scrollWidth > nav.clientWidth;
      if (expanded) {
        const gap = parseFloat(getComputedStyle(strip).columnGap);
        const width = Array.from(strip.children).reduce(
          (sum, item) => sum + item.getBoundingClientRect().width + gap, -gap,
        );
        overflows = width > nav.getBoundingClientRect().width;
      }
      setOverflow(overflows);
      if (!overflows) setExpanded(false);
      if (!expanded) {
        const active = strip.querySelector<HTMLElement>('[aria-current="page"]');
        if (active) reveal(strip, active);
        updateEdges(strip);
      }
    }
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(nav);
    for (const item of strip.children) observer.observe(item);
    return () => observer.disconnect();
  }, [names, expanded, category, overflow]);

  useLayoutEffect(() => {
    setExpanded(false);
  }, [category]);

  function renderLink(id: string) {
    const selected = id === (category ?? 'all');
    const label = id === 'all' ? '전체' : categoryName(id);
    return (
      <Link
        key={id}
        to="."
        search={{ category: id === 'all' ? undefined : id }}
        activeOptions={{ exact: true, explicitUndefined: true }}
        className={styles.chip}
        aria-current={selected ? 'page' : undefined}
        onClick={() => {
          gtag('event', 'home_category_click', {
            category_slug: id,
            category_name: label,
            home_tab: mode,
            ...(mode === 'trending' && { timeframe }),
          });
          if (selected) setExpanded(false);
        }}
      >
        {label}
      </Link>
    );
  }

  return (
    <nav aria-label="카테고리" className={styles.nav} onKeyDown={event => {
      if (event.key === 'Escape' && expanded) {
        setExpanded(false);
        toggle.current?.focus({ preventScroll: true });
      }
    }}>
      {overflow && (
        <button ref={toggle} type="button" className={styles.toggle}
          aria-controls="home-category-links" aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}>
          <span>{expanded ? '접기' : '더 보기'}</span>
          <ChevronDown size={16} aria-hidden="true" />
        </button>
      )}
      <div id="home-category-links" ref={row} className={styles.row}
        data-expanded={expanded} data-overflow={overflow}
        onScroll={event => updateEdges(event.currentTarget)}
        onFocus={event => {
          if (!expanded && event.target.matches(':focus-visible')) reveal(event.currentTarget, event.target);
        }}>
        {renderLink('all')}
        {ids.map(renderLink)}
      </div>
    </nav>
  );
}
