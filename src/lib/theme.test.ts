import { describe, expect, test } from 'bun:test';
import {
  applyResolvedTheme,
  normalizeStoredTheme,
  persistThemePreference,
  readThemePreference,
  resolveTheme,
} from './theme';

function withLocalStorage(run: (store: Map<string, string>) => void): void {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const values = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => (values.has(key) ? values.get(key)! : null),
      setItem: (key: string, value: string) => {
        values.set(key, value);
      },
      removeItem: (key: string) => {
        values.delete(key);
      },
    },
  });
  try {
    run(values);
  } finally {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  }
}

function withMatchMedia(matches: boolean, run: () => void): void {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      matchMedia: () => ({ matches }),
    },
  });
  try {
    run();
  } finally {
    if (original) Object.defineProperty(globalThis, 'window', original);
    else Reflect.deleteProperty(globalThis, 'window');
  }
}

describe('normalizeStoredTheme', () => {
  test('accepts plain light, dark, and system values', () => {
    expect(normalizeStoredTheme(null)).toBeNull();
    expect(normalizeStoredTheme('')).toBeNull();
    expect(normalizeStoredTheme('   ')).toBeNull();
    expect(normalizeStoredTheme('light')).toBe('light');
    expect(normalizeStoredTheme(' dark ')).toBe('dark');
    expect(normalizeStoredTheme('system')).toBe('system');
    expect(normalizeStoredTheme('blue')).toBeNull();
  });

  test('unwraps JSON-quoted legacy values and strips broken quotes', () => {
    expect(normalizeStoredTheme(JSON.stringify('light'))).toBe('light');
    expect(normalizeStoredTheme(JSON.stringify('dark'))).toBe('dark');
    expect(normalizeStoredTheme(JSON.stringify('system'))).toBe('system');
    expect(normalizeStoredTheme(' "dark" ')).toBe('dark');
    expect(normalizeStoredTheme('"light')).toBe('light');
    expect(normalizeStoredTheme('"nope"')).toBeNull();
    expect(normalizeStoredTheme('""')).toBeNull();
  });
});

describe('readThemePreference', () => {
  test('returns system when storage is unavailable or throws', () => {
    const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    Reflect.deleteProperty(globalThis, 'localStorage');
    try {
      expect(readThemePreference()).toBe('system');
    } finally {
      if (original) Object.defineProperty(globalThis, 'localStorage', original);
    }

    withLocalStorage(() => {
      Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        value: {
          getItem() {
            throw new Error('denied');
          },
        },
      });
      expect(readThemePreference()).toBe('system');
    });
  });

  test('reads light, dark, system, system-prefer, empty, and JSON-quoted values', () => {
    withLocalStorage((store) => {
      expect(readThemePreference()).toBe('system');

      store.set('theme', 'light');
      expect(readThemePreference()).toBe('light');

      store.set('theme', 'dark');
      expect(readThemePreference()).toBe('dark');

      store.set('theme', 'system');
      expect(readThemePreference()).toBe('system');

      store.set('theme', JSON.stringify('dark'));
      expect(readThemePreference()).toBe('dark');

      store.set('theme', JSON.stringify('light'));
      expect(readThemePreference()).toBe('light');

      store.set('theme', 'light');
      store.set('system-prefer', 'system');
      expect(readThemePreference()).toBe('system');

      store.delete('theme');
      expect(readThemePreference()).toBe('system');

      store.set('theme', 'dark');
      store.set('system-prefer', 'true');
      expect(readThemePreference()).toBe('system');

      store.set('system-prefer', '');
      expect(readThemePreference()).toBe('dark');

      store.set('theme', 'blue');
      store.delete('system-prefer');
      expect(readThemePreference()).toBe('system');
    });
  });
});

describe('resolveTheme', () => {
  test('keeps explicit light and dark and follows the system flag otherwise', () => {
    expect(resolveTheme('light', true)).toBe('light');
    expect(resolveTheme('light', false)).toBe('light');
    expect(resolveTheme('dark', true)).toBe('dark');
    expect(resolveTheme('dark', false)).toBe('dark');
    expect(resolveTheme('system', true)).toBe('dark');
    expect(resolveTheme('system', false)).toBe('light');
  });
});

describe('persistThemePreference', () => {
  test('stores plain light and dark and clears system-prefer', () => {
    withLocalStorage((store) => {
      store.set('theme', JSON.stringify('dark'));
      store.set('system-prefer', 'system');

      persistThemePreference('light');
      expect(store.get('theme')).toBe('light');
      expect(store.has('system-prefer')).toBe(false);
      expect(readThemePreference()).toBe('light');

      persistThemePreference('dark');
      expect(store.get('theme')).toBe('dark');
      expect(store.has('system-prefer')).toBe(false);
      expect(readThemePreference()).toBe('dark');
    });
  });

  test('sets system-prefer and keeps the stored theme when the OS scheme is unknown', () => {
    withLocalStorage((store) => {
      store.set('theme', 'light');
      persistThemePreference('system');
      expect(store.get('system-prefer')).toBe('system');
      expect(store.get('theme')).toBe('light');
      expect(readThemePreference()).toBe('system');
    });
  });

  test('stores the last resolved theme when the OS scheme is known', () => {
    withLocalStorage((store) => {
      store.set('theme', 'light');
      withMatchMedia(true, () => {
        persistThemePreference('system');
      });
      expect(store.get('system-prefer')).toBe('system');
      expect(store.get('theme')).toBe('dark');
      expect(readThemePreference()).toBe('system');

      withMatchMedia(false, () => {
        persistThemePreference('system');
      });
      expect(store.get('theme')).toBe('light');
      expect(store.get('system-prefer')).toBe('system');
      expect(readThemePreference()).toBe('system');
    });
  });
});

describe('applyResolvedTheme', () => {
  test('sets documentElement data-theme and ignores a missing document', () => {
    expect(() => applyResolvedTheme('dark')).not.toThrow();

    const element = { dataset: {} as Record<string, string> };
    const original = Object.getOwnPropertyDescriptor(globalThis, 'document');
    Object.defineProperty(globalThis, 'document', {
      configurable: true,
      value: { documentElement: element },
    });
    try {
      applyResolvedTheme('dark');
      expect(element.dataset.theme).toBe('dark');
      applyResolvedTheme('light');
      expect(element.dataset.theme).toBe('light');
    } finally {
      if (original) Object.defineProperty(globalThis, 'document', original);
      else Reflect.deleteProperty(globalThis, 'document');
    }
  });
});
