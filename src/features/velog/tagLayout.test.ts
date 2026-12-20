import { describe, expect, test } from 'bun:test';
import { tagPrefixLength } from './tagLayout';

describe('profile tag layout', () => {
  test('keeps all tags when two rows fit without a picker', () => {
    expect(tagPrefixLength([75], 200, 10, 100, 0)).toBe(1);
    expect(tagPrefixLength([75, 115, 90, 100], 200, 10, 100, 0)).toBe(4);
  });

  test('reserves the picker width and gap when tags overflow', () => {
    const widths = [75, 115, 90, 100, 70];
    expect(tagPrefixLength(widths, 200, 10, 100, 0)).toBe(3);
    expect(tagPrefixLength(widths, 200, 10, 100.5, 0)).toBe(2);
    expect(tagPrefixLength(widths, 300, 10, 100, 0)).toBe(5);
  });

  test('keeps a selected tag outside the prefix without double counting visible selections', () => {
    const widths = [80, 90, 80, 100, 90];
    expect(tagPrefixLength(widths, 200, 10, 100, 1)).toBe(3);
    expect(tagPrefixLength(widths, 200, 10, 100, 4)).toBe(2);
    expect(tagPrefixLength([80, 120, 120, 120, 160], 280, 10, 100, 4)).toBe(2);
  });
});
