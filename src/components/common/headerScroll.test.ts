import { expect, test } from 'bun:test';
import { trackHeaderScroll } from './headerScroll';

test('reveals on a small upward scroll, ignores bounce, and resets at the top', () => {
  const browser = globalThis as { window?: unknown };
  const original = browser.window;
  const win = Object.assign(new EventTarget(), {
    scrollY: 0,
    document: { documentElement: { scrollHeight: 1800, clientHeight: 800 } },
  });
  const scroll = (y: number) => {
    win.scrollY = y;
    win.dispatchEvent(new Event('scroll'));
  };
  browser.window = win;
  try {
    const visible: boolean[] = [];
    const stop = trackHeaderScroll(value => visible.push(value));
    scroll(1000);
    scroll(1014);
    scroll(1000);
    scroll(999);
    expect(visible).toEqual([false]);
    scroll(997);
    expect(visible.at(-1)).toBe(true);
    scroll(1000);
    expect(visible.at(-1)).toBe(false);
    scroll(1);
    expect(visible.at(-1)).toBe(true);
    scroll(-5);
    expect(visible.at(-1)).toBe(false);
    stop();
    const count = visible.length;
    scroll(500);
    expect(visible).toHaveLength(count);
  } finally {
    if (original === undefined) delete browser.window;
    else browser.window = original;
  }
});
