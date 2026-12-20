import { useRouter } from '@tanstack/react-router';
import { useEffect } from 'react';
import { useViewer } from '@/lib/currentViewer';
import { gtag, measurementId, subscribePageViews } from '@/lib/gtag';

export function AnalyticsTracker() {
  const router = useRouter();
  useEffect(() => subscribePageViews(router, document), [router]);

  const viewer = useViewer();
  useEffect(() => {
    if (viewer !== undefined) {
      gtag('config', measurementId(), { user_id: viewer?.id ?? null, send_page_view: false });
    }
  }, [viewer]);
  return null;
}
