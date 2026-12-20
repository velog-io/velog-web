import { useEffect, useRef, useState } from 'react';
import { useTheme, type Theme } from '@/providers/AppProviders';

const siteKey = import.meta.env.VITE_TURNSTILE_SITE_KEY?.trim() || '0x4AAAAAAARRng9sFKpsJomI';

type Turnstile = {
  render(container: HTMLElement, options: {
    sitekey: string;
    theme: Theme;
    size: 'flexible';
    callback: (token: string) => void;
    'expired-callback': () => void;
    'error-callback': () => void;
    'timeout-callback': () => void;
  }): string | undefined;
  remove(id: string): void;
};

declare global {
  interface Window {
    turnstile?: Turnstile;
  }
}

let loading: Promise<Turnstile> | undefined;

function loadTurnstile(): Promise<Turnstile> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (loading) return loading;

  loading = new Promise<Turnstile>((resolve, reject) => {
    const script = document.createElement('script');
    const fail = () => {
      clearTimeout(timer);
      script.onload = null;
      script.onerror = null;
      script.remove();
      loading = undefined;
      reject(new Error('Turnstile failed to load'));
    };
    const timer = window.setTimeout(fail, 15_000);
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    script.onload = () => {
      clearTimeout(timer);
      if (window.turnstile) resolve(window.turnstile);
      else fail();
    };
    script.onerror = fail;
    document.head.appendChild(script);
  });
  return loading;
}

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
