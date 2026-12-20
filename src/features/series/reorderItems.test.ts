import { describe, expect, test } from 'bun:test';
import { reorderItems } from './SeriesDetailView';

describe('reorderItems', () => {
  test('moves an item forward and backward without mutating input', () => {
    const original = ['a', 'b', 'c', 'd'];
    expect(reorderItems(original, 0, 2)).toEqual(['b', 'c', 'a', 'd']);
    expect(reorderItems(original, 3, 1)).toEqual(['a', 'd', 'b', 'c']);
    expect(original).toEqual(['a', 'b', 'c', 'd']);
  });

  test('returns original array on out-of-bounds indices', () => {
    const original = ['a', 'b'];
    expect(reorderItems(original, -1, 1)).toEqual(['a', 'b']);
    expect(reorderItems(original, 0, 5)).toEqual(['a', 'b']);
  });
});
