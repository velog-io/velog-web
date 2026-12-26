import { expect, test } from 'bun:test';
import { tocScrollTarget } from './tocHighlight';

const list = { clientHeight: 200, scrollHeight: 520, scrollTop: 100 };

test('a visible highlight moves without pulling the list along', () => {
  expect(tocScrollTarget(list, 155, 33)).toBe(100);
  expect(tocScrollTarget(list, 200, 54)).toBe(100);
});

test('centers a wrapped title near either edge and clamps at the first and last link', () => {
  expect(tocScrollTarget(list, 108, 54)).toBe(35);
  expect(tocScrollTarget(list, 240, 54)).toBe(167);
  expect(tocScrollTarget(list, 0, 54)).toBe(0);
  expect(tocScrollTarget(list, 487, 33)).toBe(320);
});

test('keeps the start of an unusually tall title in view', () => {
  expect(tocScrollTarget(list, 150, 225)).toBe(150);
});
