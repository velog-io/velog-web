import { expect, test } from 'bun:test';
import { adPositions, insertArticleAds, isPostAdEligible, sidebarContent, sidebarFixed, sidebarVisible } from './publift';

function blocks(length: number, ...headings: number[]) {
  return Array.from({ length }, (_, i) => ({
    tagName: headings.includes(i) ? 'H2' : 'P',
    dataset: {} as { heading?: string },
  }));
}

test('slots require a tenth block and at least forty blocks for a second', () => {
  expect(adPositions(blocks(9))).toEqual([]);
  expect(adPositions(blocks(10))).toEqual([9]);
  expect(adPositions(blocks(39, 35))).toEqual([9]);
  expect(adPositions(blocks(40))).toEqual([9, 34]);
});

test('first eligible heading wins in each legacy search window', () => {
  expect(adPositions(blocks(40, 10, 11, 35, 39))).toEqual([10, 35]);
  expect(adPositions(blocks(40, 25, 39))).toEqual([25, 39]);
  expect(adPositions(blocks(51, 26, 49))).toEqual([9, 49]);
  expect(adPositions(blocks(51, 26, 50))).toEqual([9, 34]);
  const nested = blocks(40);
  nested[10].tagName = 'H4';
  nested[11] = { tagName: 'H4', dataset: { heading: '3' } };
  expect(adPositions(nested)).toEqual([11, 34]);
});

test('ad eligibility uses the same ten-day cutoff on the server and client', () => {
  const released = '2026-01-01T00:00:00Z';
  const cutoff = '2026-01-11T00:00:00Z';
  expect(isPostAdEligible(released, cutoff)).toBe(false);
  expect(isPostAdEligible(released, '2026-01-11T00:00:00.001Z')).toBe(true);
  expect(isPostAdEligible('invalid', cutoff)).toBe(false);
});

test('the sidebar waits only while an ad is still possible', () => {
  expect(sidebarContent(null, null)).toBe('pending');
  expect(sidebarContent(null, true)).toBe('pending');
  expect(sidebarContent(true, null)).toBe('pending');
  expect(sidebarContent(true, true)).toBe('ad');
  expect(sidebarContent(false, null)).toBe('buttons');
  expect(sidebarContent(false, true)).toBe('buttons');
  expect(sidebarContent(null, false)).toBe('buttons');
  expect(sidebarContent(true, false)).toBe('buttons');
});

test('sidebar needs both dimensions and pins when its top reaches 80px', () => {
  expect(sidebarVisible(1139, 900)).toBe(false);
  expect(sidebarVisible(1800, 693)).toBe(false);
  expect(sidebarVisible(1140, 694)).toBe(true);
  expect(sidebarFixed(429)).toBe(false);
  expect(sidebarFixed(430)).toBe(true);
});

test('remount removes old slots and cancels stale queued initialization', () => {
  const slots = new Map<number, string>();
  const root = {
    querySelectorAll: () => blocks(40).map((block, i) => ({
      ...block,
      before(slot: HTMLElement) {
        slots.set(i, slot.dataset.fuse!);
        slot.remove = () => { slots.delete(i); };
      },
    })),
  };
  const que: Array<() => void> = [];
  let initialized = 0;
  try {
    Object.assign(globalThis, {
      document: { createElement: () => ({ dataset: {} }) },
      window: {
        setTimeout: (callback: () => void) => callback(),
        clearTimeout: () => {},
        fusetag: { que, pageInit: () => initialized++ },
      },
    });
    const mount = () => insertArticleAds(root as unknown as HTMLElement);
    mount()?.();
    expect(slots.size).toBe(0);
    const cleanup = mount();
    expect([...slots]).toEqual([[9, 'incontent_1_articlepage'], [34, 'incontent_2_articlepage']]);
    que.forEach(callback => callback());
    expect(initialized).toBe(1);
    cleanup?.();
    expect(slots.size).toBe(0);
  } finally {
    Reflect.deleteProperty(globalThis, 'window');
    Reflect.deleteProperty(globalThis, 'document');
  }
});
