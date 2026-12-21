import { expect, test } from 'bun:test';
import { emailLoginDestination, rememberEmailLogin } from './emailLoginReturn';

test('only a recent unsubscribe login returns to that screen, once', () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const entries = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      setItem: (key: string, value: string) => entries.set(key, value),
      getItem: (key: string) => entries.get(key) ?? null,
      removeItem: (key: string) => entries.delete(key),
    },
  });
  try {
    rememberEmailLogin('/unsubscribe');
    expect(emailLoginDestination()).toBe('/unsubscribe');
    expect(emailLoginDestination()).toBe('/');
    rememberEmailLogin('/unsubscribe');
    rememberEmailLogin('/setting');
    expect(emailLoginDestination()).toBe('/');
    rememberEmailLogin('/unsubscribe');
    for (const key of entries.keys()) entries.set(key, '1');
    expect(emailLoginDestination()).toBe('/');
  } finally {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  }
});
