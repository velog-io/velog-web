import { describe, expect, test } from 'bun:test';
import { formatDate } from './formatDate';
import { slugify } from './slugify';

describe('formatDate', () => {
  const now = new Date('2026-06-15T12:00:00.000Z');

  test('uses 방금 전 within five minutes', () => {
    expect(formatDate(new Date(now.getTime() - 30 * 1000), now)).toBe('방금 전');
    expect(formatDate(new Date(now.getTime() - 4 * 60 * 1000), now)).toBe('방금 전');
  });

  test('uses N분 전 before one hour', () => {
    expect(formatDate(new Date(now.getTime() - 5 * 60 * 1000), now)).toBe('5분 전');
    expect(formatDate(new Date(now.getTime() - 59 * 60 * 1000), now)).toBe('59분 전');
  });

  test('uses N시간 전 before one day', () => {
    expect(formatDate(new Date(now.getTime() - 60 * 60 * 1000), now)).toBe('1시간 전');
    expect(formatDate(new Date(now.getTime() - 23 * 60 * 60 * 1000), now)).toBe('23시간 전');
  });

  test('uses N일 전 before seven days', () => {
    expect(formatDate(new Date(now.getTime() - 24 * 60 * 60 * 1000), now)).toBe('1일 전');
    expect(formatDate(new Date(now.getTime() - 6 * 24 * 60 * 60 * 1000), now)).toBe('6일 전');
  });

  test('uses YYYY년 M월 D일 after seven days and for future dates', () => {
    const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    expect(formatDate(weekAgo, now)).toBe('2026년 6월 8일');

    const older = new Date('2024-01-02T00:00:00Z');
    const later = new Date(2024, 0, 20, 9, 0, 0);
    expect(formatDate(older, later)).toBe('2024년 1월 2일');

    const future = new Date(now.getTime() + 2 * 60 * 60 * 1000);
    expect(formatDate(future, now)).toBe('2026년 6월 15일');
  });

  test('returns an empty string for an invalid date', () => {
    expect(formatDate('not-a-date', now)).toBe('');
  });
});

describe('slugify', () => {
  test('keeps Korean, letters, numbers, and hyphens', () => {
    expect(slugify('Hello World')).toBe('Hello-World');
    expect(slugify('벨로그 글쓰기')).toBe('벨로그-글쓰기');
    expect(slugify('한글ABC-123')).toBe('한글ABC-123');
    expect(slugify('漢字')).toBe('漢字');
    expect(slugify('안녕.하세요')).toBe('안녕.하세요');
  });

  test('strips symbols and collapses whitespace into a single hyphen', () => {
    expect(slugify('React & TypeScript!')).toBe('React-TypeScript');
    expect(slugify('foo---bar')).toBe('foo-bar');
    expect(slugify('  hello  ')).toBe('hello');
    expect(slugify('  --already--  ')).toBe('-already-');
    expect(slugify('C++ 가이드')).toBe('C-가이드');
    expect(slugify('')).toBe('');
  });
});

test('absolute dates use the Seoul calendar across UTC midnight boundaries', () => {
  expect(formatDate('2024-12-31T15:00:00Z', new Date('2025-02-01'))).toBe('2025년 1월 1일');
});
