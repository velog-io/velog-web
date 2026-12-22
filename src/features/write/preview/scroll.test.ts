import { expect, test } from 'bun:test';
import { previewScrollDelta } from './scroll';

const viewport = { top: 50, bottom: 850 };

test('aligns the hovered or clicked line even when already visible', () => {
  expect(previewScrollDelta({ editing: false, y: 370 }, 426, viewport)).toBe(56);
  expect(previewScrollDelta({ editing: false, y: 600 }, 420, viewport)).toBe(-180);
});

test('Enter and the first text on the new line leave a visible preview still', () => {
  const cursor = { editing: true, y: 377 };
  expect(previewScrollDelta(cursor, 350, viewport)).toBe(0);
  expect(previewScrollDelta(cursor, 381, viewport)).toBe(0);
});

test('follows edits outside the visible region and keeps a margin at the edges', () => {
  expect(previewScrollDelta({ editing: true, y: 300 }, 900, viewport)).toBe(600);
  expect(previewScrollDelta({ editing: true, y: 835 }, 900, viewport)).toBe(90);
  expect(previewScrollDelta({ editing: false, y: 58 }, 20, viewport)).toBe(-70);
});
