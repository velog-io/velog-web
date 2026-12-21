import { useEffect, useRef, useState } from 'react';
import { loadTurnstile } from '@/lib/turnstile';
import { useTheme } from '@/providers/AppProviders';

const siteKey = import.meta.env.VITE_TURNSTILE_SITE_KEY?.trim() || '0x4AAAAAAARRng9sFKpsJomI';

export function usePublishTurnstile(enabled: boolean) {
  const { theme } = useTheme();
  const container = useRef<HTMLDivElement>(null);
  const [token, setToken] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    setToken(null);
    setFailed(false);
    const element = container.current;
    if (!enabled || !element) return;

    let disposed = false;
    let widgetId: string | undefined;
    const fail = () => {
      if (disposed) return;
      setToken(null);
      setFailed(true);
    };
    void loadTurnstile().then((api) => {
      if (disposed) return;
      widgetId = api.render(element, {
        sitekey: siteKey,
        theme,
        size: 'flexible',
        callback: (value) => {
          if (disposed) return;
          setFailed(false);
          setToken(value);
        },
        'expired-callback': () => {
          if (!disposed) setToken(null);
        },
        'error-callback': fail,
        'timeout-callback': fail,
      });
      if (!widgetId) fail();
    }).catch(fail);

    return () => {
      disposed = true;
      if (widgetId) window.turnstile?.remove(widgetId);
    };
  }, [enabled, theme, attempt]);

  return { container, token, failed, retry: () => setAttempt((value) => value + 1) };
}
