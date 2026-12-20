import type { gtag } from '@/lib/gtag';

declare global {
  interface Window {
    __VELOG_GA_ID__?: string;
    dataLayer?: unknown[];
    gtag?: typeof gtag;
    fusetag?: {
      que: Array<() => void>;
      pageInit?: (options: Record<string, never>) => void;
    };
  }
}
