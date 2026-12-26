import { expect, test } from 'bun:test';
import { anchorShift, currentHeading, observeHeadings, readingAnchor, readingProgress } from './observeHeadings';

test('reading progress excludes the cover and comments and follows late image growth', () => {
  expect(readingProgress(120, 2400, 800)).toBe(0);
  expect(readingProgress(-800, 2400, 800)).toBe(50);
  expect(readingProgress(-800, 2800, 800)).toBe(40);
  expect(readingProgress(-2000, 2800, 800)).toBe(100);
  expect(readingProgress(-2700, 2800, 800)).toBe(100);
});

test('a short post is complete when its end fits in the viewport', () => {
  expect(readingProgress(240, 600, 800)).toBe(0);
  expect(readingProgress(200, 600, 800)).toBe(100);
  expect(readingProgress(0, 800, 800)).toBe(100);
});

function heading(top: () => number) {
  return { isConnected: true, getBoundingClientRect: () => ({ top: top() }) } as HTMLElement;
}

test('rechecks live heading positions when a lazy image expands above a fragment', () => {
  let imageHeight = 0;
  const before = heading(() => -700);
  const target = heading(() => -546 + imageHeight);
  const next = heading(() => -202 + imageHeight);
  const elements = [before, target, next];

  expect(currentHeading(elements, 64)).toBe(next);
  imageHeight = 610;
  expect(currentHeading(elements, 64)).toBe(target);
  imageHeight = 940;
  expect(currentHeading(elements, 64)).toBe(before);
});

test('uses the scroll margin and tolerates fractional anchor positions in both directions', () => {
  let scrollY = 0;
  const first = heading(() => 100 - scrollY);
  const last = heading(() => 500.25 - scrollY);
  const elements = [first, last];

  expect(currentHeading([], 64)).toBeNull();
  expect(currentHeading(elements, 64)).toBeNull();
  scrollY = 436;
  expect(currentHeading(elements, 64)).toBe(last);
  expect(currentHeading(elements, 48)).toBe(first);
  scrollY = 430;
  expect(currentHeading(elements, 64)).toBe(first);
});

test('a large jump in a long post does not measure every heading', () => {
  let reads = 0;
  const elements = Array.from({ length: 1024 }, (_, i) => heading(() => {
    reads++;
    return (i - 890) * 100;
  }));
  expect(currentHeading(elements, 64)).toBe(elements[890]);
  expect(reads).toBeLessThanOrEqual(11);
});

test('preserves a partially read section as images above it settle in batches', () => {
  let top = -116;
  let scrollY = 4900;
  const section = heading(() => top);
  for (const growth of [610, 0, 1598, 1481]) {
    const anchor = readingAnchor(section, [], scrollY);
    top += growth;
    const shift = anchorShift(anchor, scrollY);
    scrollY += shift;
    top -= shift;
    expect(top).toBe(-116);
  }
});

test('only adjusts for images already passed within the current section', () => {
  const section = heading(() => -900);
  let above = -120;
  let below = 300;
  const images = [() => above, () => below].map(bottom => ({
    isConnected: true,
    getBoundingClientRect: () => ({ bottom: bottom() }),
  } as HTMLImageElement));
  const anchor = readingAnchor(section, images, 1200);
  below += 600;
  expect(anchorShift(anchor, 1200)).toBe(0);
  above += 400;
  expect(anchorShift(anchor, 1200)).toBe(400);
});

test('does not double-correct browser anchoring or undo a new scroll', () => {
  let top = 64;
  const section = heading(() => top);
  const anchor = readingAnchor(section, [], 4000);
  top += 610;
  expect(anchorShift(anchor, 4000)).toBe(610);
  expect(anchorShift(anchor, 4610)).toBe(0);
  expect(anchorShift(anchor, 4200)).toBe(0);
  expect(readingAnchor(section, [], 0)).toBeNull();
});

test('a queued scroll between consecutive image resizes keeps the reading anchor', () => {
  let resize!: () => void;
  let top = 64;
  const section = Object.assign(heading(() => top), { id: 'story' });
  const view = Object.assign(new EventTarget(), {
    scrollY: 4000,
    scrollBy(_: number, delta: number) {
      this.scrollY += delta;
      top -= delta;
    },
  });
  const article = Object.assign(new EventTarget() as HTMLElement, {
    querySelector: () => null,
    querySelectorAll: () => [],
  });
  const mocks = {
    window: view,
    document: { getElementById: () => section },
    getComputedStyle: () => ({ scrollMarginTop: '64px' }),
    ResizeObserver: class {
      constructor(callback: () => void) { resize = callback; }
      observe() {}
      disconnect() {}
    },
    cancelAnimationFrame: () => {},
  };
  const originals = Object.keys(mocks).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const);
  const changes: (string | null)[] = [];
  let stop: (() => void) | undefined;
  try {
    Object.assign(globalThis, mocks);
    stop = observeHeadings(article, [{ id: 'story', text: 'Story', level: 2 }], id => changes.push(id), null);
    top += 610;
    resize();
    top += 921;
    view.dispatchEvent(new Event('scroll'));
    resize();
    expect(top).toBe(64);
    expect(view.scrollY).toBe(5531);
    expect(changes).toEqual(['story']);
  } finally {
    stop?.();
    for (const [key, descriptor] of originals) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});
