export type ThemePreference = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';

const THEME_KEY = 'theme';
const SYSTEM_PREFER_KEY = 'system-prefer';

/** Plain `light`/`dark`/`system`, or the JSON-quoted strings older velog clients stored. */
export function normalizeStoredTheme(value: string | null): ThemePreference | null {
  if (!value) return null;
  const trimmed = value.trim();
  let resolved = trimmed;
  if (trimmed.startsWith('"')) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (typeof parsed === 'string') resolved = parsed;
    } catch {
      resolved = trimmed.replace(/"/g, '');
    }
  }
  if (resolved === 'light' || resolved === 'dark' || resolved === 'system') return resolved;
  return null;
}

function isSystemPreferSet(value: string | null): boolean {
  return value != null && value !== '';
}

/**
 * `system-prefer` is the apps/web flag for "follow the OS".
 * A missing `theme` value also follows the system, matching the current default.
 */
export function readThemePreference(): ThemePreference {
  if (typeof localStorage === 'undefined') return 'system';
  try {
    const stored = normalizeStoredTheme(localStorage.getItem(THEME_KEY));
    const systemPrefer = localStorage.getItem(SYSTEM_PREFER_KEY);
    if (stored === 'system' || isSystemPreferSet(systemPrefer)) return 'system';
    if (stored === 'light' || stored === 'dark') return stored;
    return 'system';
  } catch {
    return 'system';
  }
}

export function resolveTheme(preference: ThemePreference, systemPrefersDark: boolean): ResolvedTheme {
  if (preference === 'system') return systemPrefersDark ? 'dark' : 'light';
  return preference;
}

function detectedSystemTheme(): ResolvedTheme | null {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return null;
  try {
    return resolveTheme('system', window.matchMedia('(prefers-color-scheme: dark)').matches);
  } catch {
    return null;
  }
}

export function persistThemePreference(pref: ThemePreference): void {
  if (typeof localStorage === 'undefined') return;
  try {
    if (pref === 'system') {
      localStorage.setItem(SYSTEM_PREFER_KEY, 'system');
      const resolved = detectedSystemTheme();
      if (resolved) localStorage.setItem(THEME_KEY, resolved);
      return;
    }
    localStorage.setItem(THEME_KEY, pref);
    localStorage.removeItem(SYSTEM_PREFER_KEY);
  } catch {
    // Ignore private-mode storage failures.
  }
}

export function applyResolvedTheme(theme: ResolvedTheme): void {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.theme = theme;
}
