import { useRouter } from '@tanstack/react-router';
import { useEffect } from 'react';
import { getBrowserViewer } from '@/lib/currentViewer';
import { gtag, measurementId, subscribePageViews } from '@/lib/gtag';

export function AnalyticsTracker() {
  const router = useRouter();
  useEffect(() => subscribePageViews(router, document), [router]);

  useEffect(() => {
    let active = true;
    getBrowserViewer().then(user => {
      if (active && user?.id) {
        gtag('config', measurementId(), { user_id: user.id, send_page_view: false });
      }
    }).catch(() => {});
    return () => { active = false; };
  }, []);
  return null;
}
