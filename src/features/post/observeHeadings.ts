import type { TocHeading } from '@/lib/markdown';

// Allow for subpixel rounding when the browser jumps to a fragment.
const tolerance = 1;

type ReadingAnchor = {
  element: HTMLElement;
  edge: 'top' | 'bottom';
  position: number;
  scrollY: number;
};

// Read live positions, even on large jumps past several lazy images.
function lastPassed(elements: HTMLElement[], offset: number, edge: ReadingAnchor['edge']): HTMLElement | null {
  let start = 0;
  let end = elements.length;
  while (start < end) {
    const mid = Math.floor((start + end) / 2);
    if (elements[mid].getBoundingClientRect()[edge] <= offset) start = mid + 1;
    else end = mid;
  }
  return elements[start - 1] ?? null;
}

export function currentHeading(elements: HTMLElement[], offset: number) {
  return lastPassed(elements, offset + tolerance, 'top');
}

export function readingAnchor(
  heading: HTMLElement | null,
  images: HTMLImageElement[],
  scrollY: number,
): ReadingAnchor | null {
  if (!scrollY) return null;
  // An image inside the current section can grow without moving its heading.
  // Only use its bottom once it has passed above the viewport.
  const top = heading?.getBoundingClientRect().top ?? -Infinity;
  const image = top < 0 ? lastPassed(images, 0, 'bottom') : null;
  if (image) {
    const bottom = image.getBoundingClientRect().bottom;
    if (bottom > top) return { element: image, edge: 'bottom', position: bottom, scrollY };
  }
  return heading ? { element: heading, edge: 'top', position: top, scrollY } : null;
}

export function anchorShift(anchor: ReadingAnchor | null, scrollY: number) {
  // Native scroll anchoring or a new user scroll may already have moved the viewport.
  if (!anchor || anchor.scrollY !== scrollY || !anchor.element.isConnected) return 0;
  const shift = anchor.element.getBoundingClientRect()[anchor.edge] - anchor.position;
  return Math.abs(shift) > tolerance ? shift : 0;
}

export function readingProgress(top: number, height: number, viewportHeight: number) {
  const range = height - viewportHeight;
  if (range <= 0) return top + height <= viewportHeight ? 100 : 0;
  return Math.round(100 * Math.min(1, Math.max(0, -top / range)));
}

export function observeHeadings(
  article: HTMLElement,
  headings: TocHeading[],
  onChange: (id: string | null) => void,
  percent: HTMLElement | null,
) {
  const body = article.querySelector('.velog-typography');
  const images = Array.from(article.querySelectorAll<HTMLImageElement>(':scope > header img, .velog-typography img'));
  let elements: HTMLElement[] = [];
  let offset = 0;
  let active: HTMLElement | null | undefined;
  let anchor: ReadingAnchor | null = null;
  let frame = 0;

  const update = () => {
    // A scroll event from the previous correction can arrive after the next image
    // grows, before ResizeObserver runs. Reconcile before replacing the anchor.
    const shift = anchorShift(anchor, window.scrollY);
    if (shift) window.scrollBy(0, shift);
    const current = currentHeading(elements, offset);
    anchor = readingAnchor(current, images, window.scrollY);
    if (percent?.offsetWidth && body) {
      const { top, height } = body.getBoundingClientRect();
      const label = readingProgress(top, height, window.innerHeight) + '%';
      if (percent.textContent !== label) percent.textContent = label;
    }
    if (active !== current) {
      active = current;
      onChange(current?.id ?? null);
    }
  };

  const measure = () => {
    if (!elements[0]?.isConnected) {
      elements = headings.flatMap(({ id }) => document.getElementById(id) ?? []);
    }
    if (elements.length) offset = parseFloat(getComputedStyle(elements[0]).scrollMarginTop) || 0;
    update();
  };

  // Lazy images can finish long after window.load. Reconcile on the next layout
  // after each batch, including the last image, even if total height is unchanged.
  const onImageSettled = (event: Event) => {
    if (frame || !(event.target instanceof HTMLImageElement) || !images.includes(event.target)) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      measure();
    });
  };

  measure();
  window.addEventListener('scroll', update, { passive: true });
  article.addEventListener('load', onImageSettled, true);
  article.addEventListener('error', onImageSettled, true);
  const observer = new ResizeObserver(measure);
  observer.observe(article);
  if (percent) observer.observe(percent);
  window.addEventListener('resize', measure);
  for (const image of images) observer.observe(image);
  return () => {
    window.removeEventListener('scroll', update);
    window.removeEventListener('resize', measure);
    article.removeEventListener('load', onImageSettled, true);
    article.removeEventListener('error', onImageSettled, true);
    cancelAnimationFrame(frame);
    observer.disconnect();
  };
}
