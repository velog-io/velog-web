type ParametersMap = Record<string, unknown>;
type GtagArgs =
  | ['js', Date]
  | ['config', string, ParametersMap?]
  | ['set', ParametersMap]
  | ['event', string, ParametersMap?];

export function gtag(...args: GtagArgs) {
  if (typeof window !== 'undefined' && typeof window.gtag === 'function') {
    window.gtag(...args);
  }
}

export function resolveMeasurementId(...candidates: (string | undefined)[]) {
  return candidates.find(id => id && /^G-[A-Z0-9]+$/i.test(id)) ?? 'G-8D0MD2S4PK';
}

export function measurementId() {
  if (typeof window !== 'undefined') return resolveMeasurementId(window.__VELOG_GA_ID__);
  return resolveMeasurementId(
    process.env.GA_MEASUREMENT_ID,
    process.env.VITE_GA_MEASUREMENT_ID,
    import.meta.env?.VITE_GA_MEASUREMENT_ID,
  );
}

export function gaBootstrap(id: string) {
  const value = JSON.stringify(resolveMeasurementId(id)).replace(/</g, '\\u003c');
  return `window.__VELOG_GA_ID__ = ${value};
window.dataLayer = window.dataLayer || [];
function gtag(){dataLayer.push(arguments);}
gtag('js', new Date());
gtag('config', ${value});`;
}

type PageLocation = { pathname: string; searchStr: string };

export function subscribePageViews(router: {
  state: { location: PageLocation };
  subscribe(event: 'onResolved', listener: (event: { toLocation: PageLocation }) => void): () => void;
}, page: { title: string; location: { href: string } }) {
  // The bootstrap already sent the first pageview, even if hydration resolves later.
  let previous = router.state.location.pathname + router.state.location.searchStr;
  return router.subscribe('onResolved', ({ toLocation }) => {
    const path = toLocation.pathname + toLocation.searchStr;
    if (path === previous) return;
    previous = path;
    gtag('event', 'page_view', {
      page_path: path,
      page_location: page.location.href,
      page_title: page.title,
    });
  });
}
