import { Fragment, useCallback, useImperativeHandle, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { defaultRangeExtractor, useWindowVirtualizer, type Range, type VirtualItem } from '@tanstack/react-virtual';

export type ListMeasurements = { width: number; rows: VirtualItem[] };

type Props = {
  count: number;
  skeleton?: ReactNode;
  renderItem: (index: number) => ReactNode;
  estimate: number;
  className?: string;
  rowClassName?: string;
  grid?: boolean;
  list?: boolean;
  pinnedIndex?: number;
  initialMeasurements?: ListMeasurements;
  snapshotRef?: RefObject<(() => ListMeasurements) | null>;
};

function columnCount(container: HTMLElement) {
  // Use the card's actual flex width so CSS remains the source of the breakpoints.
  const card = container.firstElementChild?.firstElementChild;
  if (!card) return 1;
  const style = getComputedStyle(card);
  const width = parseFloat(style.width) + parseFloat(style.marginLeft) + parseFloat(style.marginRight);
  return width ? Math.max(1, Math.floor((container.clientWidth + 0.5) / width)) : 1;
}

export function VirtualPostList({
  count: itemCount, skeleton, renderItem, estimate, className, rowClassName, grid, list,
  pinnedIndex, initialMeasurements, snapshotRef,
}: Props) {
  const Container = list ? 'ul' : 'div';
  const Row = list ? 'li' : 'div';
  const container = useRef<HTMLElement | null>(null);
  const setContainer = useCallback((node: HTMLElement | null) => { container.current = node; }, []);
  const [layout, setLayout] = useState<{ width: number; top: number; columns: number; mobile: boolean } | null>(null);
  const [focused, setFocused] = useState<number | null>(null);
  // Only allocate rows for the placeholders that will actually be shown.
  const count = itemCount + (skeleton ? (layout?.mobile ? 1 : 4) : 0);
  const columns = layout?.columns ?? (grid ? Math.max(1, count) : 1);
  const rowCount = Math.ceil(count / columns);

  // Keep keyboard focus and the single sponsored impression alive while scrolling.
  const rangeExtractor = useCallback((range: Range) => {
    const rows = defaultRangeExtractor(range);
    const pinned = pinnedIndex === undefined ? null : Math.floor(pinnedIndex / columns);
    for (const index of [focused, pinned]) {
      if (index !== null && index < range.count && !rows.includes(index)) rows.push(index);
    }
    return rows.sort((a, b) => a - b);
  }, [columns, focused, pinnedIndex]);

  const virtual = useWindowVirtualizer<HTMLElement>({
    enabled: !!layout,
    count: rowCount,
    scrollMargin: layout?.top ?? 0,
    estimateSize: () => estimate,
    overscan: 3,
    rangeExtractor,
    initialMeasurementsCache: layout && initialMeasurements?.width === layout.width
      ? initialMeasurements.rows : [],
  });

  useLayoutEffect(() => {
    if (typeof ResizeObserver === 'undefined') return;
    const element = container.current!;
    const measure = () => {
      const width = element.clientWidth;
      const top = element.getBoundingClientRect().top + window.scrollY;
      const columns = grid ? columnCount(element) : 1;
      const mobile = window.innerWidth < 768;
      setLayout(prev => prev?.width === width && prev.top === top && prev.columns === columns && prev.mobile === mobile
        ? prev : { width, top, columns, mobile });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [grid]);

  const previousLayout = useRef<typeof layout>(null);
  useLayoutEffect(() => {
    if (!layout) return;
    const previous = previousLayout.current;
    if (previous && (previous.width !== layout.width || previous.columns !== layout.columns)) {
      virtual.measure();
      virtual.elementsCache.forEach(element => virtual.measureElement(element));
    }
    previousLayout.current = layout;
  }, [layout, virtual]);

  useImperativeHandle(snapshotRef, () => () => ({
    width: layout?.width ?? 0,
    rows: virtual.takeSnapshot(),
  }), [layout, virtual]);

  // SSR and the first hydration render contain the entire initial page in normal flow.
  // On history restore, only a single card is needed to measure the grid before paint.
  const restoring = !layout && grid && initialMeasurements && typeof ResizeObserver !== 'undefined';
  const rows = layout
    ? virtual.getVirtualItems()
    : Array.from({ length: rowCount }, (_, index) => ({ index, start: 0 }));
  return (
    <Container
      ref={setContainer}
      className={className}
      style={layout ? { position: 'relative', height: virtual.getTotalSize(), overflowAnchor: 'none' } : undefined}
    >
      {rows.map(({ index, start }) => (
        <Row
          key={index}
          className={rowClassName}
          data-index={index}
          ref={layout ? virtual.measureElement : undefined}
          onFocusCapture={() => setFocused(index)}
          onBlurCapture={() => setFocused(null)}
          style={layout ? { position: 'absolute', width: '100%', top: start - layout.top } : undefined}
        >
          {Array.from(
            { length: restoring ? 1 : Math.min(columns, count - index * columns) },
            (_, i) => {
              const slot = index * columns + i;
              return slot < itemCount ? renderItem(slot) : <Fragment key={`loading-${slot}`}>{skeleton}</Fragment>;
            },
          )}
        </Row>
      ))}
    </Container>
  );
}
