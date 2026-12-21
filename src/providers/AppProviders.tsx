import { ChallengePrompt } from '@/components/common/ChallengeDialog';
import { fetchViewer, ViewerContext, viewerKey, type Viewer } from '@/lib/currentViewer';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  applyResolvedTheme,
  persistThemePreference,
  readThemePreference,
  resolveTheme,
  type ResolvedTheme,
  type ThemePreference,
} from '@/lib/theme';

export type { ResolvedTheme, ThemePreference };
export type Theme = ResolvedTheme;

type ThemeContextValue = {
  theme: ResolvedTheme;
  preference: ThemePreference;
  setThemePreference: (preference: ThemePreference) => void;
  setTheme: (theme: ResolvedTheme) => void;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

function systemPrefersDark(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  try {
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  } catch {
    return false;
  }
}

function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ResolvedTheme>('light');
  const [preference, setPreferenceState] = useState<ThemePreference>('light');

  const applyPreference = useCallback((next: ThemePreference, persist: boolean) => {
    const resolved = resolveTheme(next, systemPrefersDark());
    setPreferenceState(next);
    setThemeState(resolved);
    applyResolvedTheme(resolved);
    if (persist) persistThemePreference(next);
  }, []);

  useEffect(() => {
    applyPreference(readThemePreference(), false);
  }, [applyPreference]);

  useEffect(() => {
    if (
      preference !== 'system' ||
      typeof window === 'undefined' ||
      typeof window.matchMedia !== 'function'
    ) {
      return;
    }

    let media: MediaQueryList;
    try {
      media = window.matchMedia('(prefers-color-scheme: dark)');
    } catch {
      return;
    }

    const onChange = () => {
      const resolved = resolveTheme('system', media.matches);
      setThemeState(resolved);
      applyResolvedTheme(resolved);
      persistThemePreference('system');
    };
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, [preference]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onStorage = (event: StorageEvent) => {
      if (event.key !== null && event.key !== 'theme' && event.key !== 'system-prefer') return;
      applyPreference(readThemePreference(), false);
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [applyPreference]);

  const setThemePreference = useCallback(
    (next: ThemePreference) => {
      applyPreference(next, true);
    },
    [applyPreference],
  );

  const setTheme = useCallback(
    (next: ResolvedTheme) => {
      setThemePreference(next);
    },
    [setThemePreference],
  );

  const value = useMemo(
    () => ({ theme, preference, setThemePreference, setTheme }),
    [preference, setTheme, setThemePreference, theme],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const value = useContext(ThemeContext);
  if (!value) {
    throw new Error('useTheme must be used within AppProviders');
  }
  return value;
}

type ProviderProps = { children: ReactNode; initialViewer?: Viewer | null };

function ViewerProvider({ children, initialViewer }: ProviderProps) {
  const { data, isError } = useQuery({
    queryKey: viewerKey,
    queryFn: ({ signal }) => fetchViewer(undefined, signal),
    initialData: initialViewer,
    retry: false,
    refetchOnWindowFocus: true,
  });
  return <ViewerContext.Provider value={isError && !data ? undefined : data}>{children}</ViewerContext.Provider>;
}

export function AppProviders({ children, initialViewer }: ProviderProps) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 60_000,
            refetchOnWindowFocus: false,
          },
        },
      }),
  );

  return (
    <QueryClientProvider client={queryClient}>
      <ViewerProvider initialViewer={initialViewer}>
        <ThemeProvider>
          {children}
          <ChallengePrompt />
        </ThemeProvider>
      </ViewerProvider>
    </QueryClientProvider>
  );
}
