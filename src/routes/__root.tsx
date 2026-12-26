import { createServerOnlyFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { useViewer } from '@/lib/currentViewer';
import { hasSessionCookie } from '@/lib/api/sessionCookies';
import { requestViewer } from '@/server/requestViewer';
import { AnalyticsTracker } from '@/components/common/AnalyticsTracker';
import { checkPageView } from '@/lib/pageView';
import { gaBootstrap, measurementId } from '@/lib/gtag';
import { ArticleTags } from '@/lib/seo/ArticleTags';
import { OG_DEFAULTS, SITE_DESCRIPTION } from '@/lib/seo/geo';
import { RenderTime } from '@/components/common/DisplayDate';
import {
  createRootRoute,
  redirect,
  HeadContent,
  Link,
  Outlet,
  Scripts,
  useLocation,
} from '@tanstack/react-router';
import { Header } from '@/components/common/Header';
import { proxyBootstrapValue } from '@/lib/api/client';
import { AppProviders } from '@/providers/AppProviders';
import tokensCss from '@/styles/tokens.css?url';
import globalCss from '@/styles/global.css?url';
import typographyCss from '@/styles/typography.css?url';
import prismCss from '@/styles/prism.css?url';
import styles from './root.module.css';

const themeBootScript = `(function(){try{var stored=localStorage.getItem('theme');var prefer=localStorage.getItem('system-prefer');if(stored)stored=stored.trim();if(stored&&stored.charAt(0)==='"'){try{var parsed=JSON.parse(stored);stored=typeof parsed==='string'?parsed:stored.replace(/"/g,'');}catch(e){stored=stored.replace(/"/g,'');}}var follow=!stored||stored==='system'||!!prefer||(stored!=='light'&&stored!=='dark');var theme=follow?(window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'):stored;document.documentElement.dataset.theme=theme;}catch(e){}})();`;

function proxyBootScript(): string {
  return `window.__VELOG_LOCAL_PROXY__=${proxyBootstrapValue()}`;
}

function NotFoundView() {
  return (
    <AppProviders initialViewer={useViewer()}>
      <Header />
      <div className={styles.screen}>
        <p className={styles.message}>아무것도 없네요!</p>
        <Link to="/" className={styles.home}>
          홈으로
        </Link>
      </div>
    </AppProviders>
  );
}

function ErrorView() {
  return (
    <AppProviders initialViewer={useViewer()}>
      <Header />
      <div className={styles.screen}>
        <p className={styles.message}>오류가 발생했습니다</p>
        <Link to="/" className={styles.home}>
          홈으로
        </Link>
      </div>
    </AppProviders>
  );
}

const loadViewer = createServerOnlyFn(async () => {
  const request = getRequest();
  if (!hasSessionCookie(request.headers.get('cookie'))) return null;
  setResponseHeader('Cache-Control', 'private, no-store');
  return requestViewer(request).catch(() => undefined);
});

export const Route = createRootRoute({
  beforeLoad: async ({ location, preload }) => {
    if (import.meta.env.SSR || import.meta.env.DEV || preload) return;
    if (await checkPageView(location)) {
      throw redirect({ href: location.href, reloadDocument: true, replace: true });
    }
  },
  loader: async () => ({
    renderedAt: Date.now(),
    viewer: import.meta.env.SSR ? await loadViewer() : undefined,
  }),
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { title: 'velog' },
      { name: 'description', content: SITE_DESCRIPTION },
      ...OG_DEFAULTS,
    ],
    links: [
      { rel: 'preconnect', href: 'https://velog.velcdn.com', crossOrigin: 'anonymous' },
      { rel: 'dns-prefetch', href: 'https://images.velog.io' },
      { rel: 'dns-prefetch', href: 'https://media.vlpt.us' },
      { rel: 'shortcut icon', href: '/favicon.ico' },
      { rel: 'icon', href: '/favicon.ico' },
      { rel: 'icon', type: 'image/png', sizes: '32x32', href: '/favicons/favicon-32x32.png' },
      { rel: 'icon', type: 'image/png', sizes: '96x96', href: '/favicons/favicon-96x96.png' },
      { rel: 'icon', type: 'image/png', sizes: '16x16', href: '/favicons/favicon-16x16.png' },
      { rel: 'apple-touch-icon', sizes: '152x152', href: '/favicons/apple-icon-152x152.png' },
      { rel: 'stylesheet', href: tokensCss },
      { rel: 'stylesheet', href: globalCss },
      { rel: 'stylesheet', href: typographyCss },
      { rel: 'stylesheet', href: prismCss },
    ],
  }),
  component: RootComponent,
  notFoundComponent: NotFoundView,
  errorComponent: ErrorView,
});

function RootComponent() {
  const gaId = measurementId();
  // Email links carry a single-use credential in the URL. Keep third-party
  // scripts off the page until the code has been exchanged and removed.
  const hasEmailCode = useLocation({
    select: location => ['/email-login', '/email-change', '/register'].includes(location.pathname)
      && new URLSearchParams(location.searchStr).has('code'),
  });
  const { renderedAt, viewer } = Route.useLoaderData();
  return (
    <html lang="ko" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: proxyBootScript() }} />
        <script dangerouslySetInnerHTML={{ __html: themeBootScript }} />
        {!hasEmailCode && <>
          <script async src={`https://www.googletagmanager.com/gtag/js?id=${gaId}`} />
          <script dangerouslySetInnerHTML={{ __html: gaBootstrap(gaId) }} />
          <script async src="https://cdn.fuseplatform.net/publift/tags/2/4158/fuse.js" />
        </>}
        <ArticleTags />
        <HeadContent />
      </head>
      <body>
        <div id="fuse-sidebar" />
        <AppProviders initialViewer={viewer}>
          {!hasEmailCode && <AnalyticsTracker />}
          <RenderTime value={renderedAt}>
            <Outlet />
          </RenderTime>
        </AppProviders>
        <Scripts />
      </body>
    </html>
  );
}
