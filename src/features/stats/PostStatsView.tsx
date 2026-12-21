import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Header } from '@/components/common/Header';
import { useTheme } from '@/providers/AppProviders';
import { dashboardHeight, dashboardUrl, sendDashboardTheme } from './dashboard';
import styles from './PostStatsView.module.css';

type Props = { postId?: string };

function DashboardFrame({ postId }: Props) {
  const { theme } = useTheme();
  const frame = useRef<HTMLIFrameElement>(null);
  const loaded = useRef(false);
  const [height, setHeight] = useState<number>();
  // Only changing the selected post should navigate the frame.
  const [src] = useState(() => dashboardUrl(theme, postId));

  useLayoutEffect(() => {
    function onMessage(event: MessageEvent) {
      const next = dashboardHeight(event, frame.current?.contentWindow);
      if (next !== null) setHeight(next);
    }
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  useEffect(() => {
    if (loaded.current) sendDashboardTheme(frame.current?.contentWindow, theme);
  }, [theme]);

  return (
    <iframe
      ref={frame}
      src={src}
      title={postId ? '포스트 통계' : '내 통계'}
      className={styles.dashboard}
      style={{ height }}
      scrolling="no"
      onLoad={() => {
        loaded.current = true;
        sendDashboardTheme(frame.current?.contentWindow, theme);
      }}
    />
  );
}

export function PostStatsView({ postId }: Props) {
  // Wait for ThemeProvider to resolve the stored or system theme after SSR.
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);

  return (
    <>
      <Header />
      <main>
        {ready && <DashboardFrame key={postId} postId={postId} />}
      </main>
    </>
  );
}
