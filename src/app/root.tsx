import { isRouteErrorResponse, Link, Links, Meta, Outlet, Scripts, ScrollRestoration } from 'react-router';
import { Header } from '@/components/common/Header';
import { AppProviders } from '@/providers/AppProviders';
import '@/styles/tokens.css';
import '@/styles/global.css';
import '@/styles/typography.css';
import '@/styles/prism.css';
import styles from './root.module.css';
import type { Route } from './+types/root';

const themeBootScript = `(function(){try{var stored=localStorage.getItem('theme');if(stored&&stored.charAt(0)==='"'){try{stored=JSON.parse(stored);}catch(e){stored=stored.replace(/"/g,'');}}var theme=stored==='dark'||stored==='light'?stored:(window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light');document.documentElement.dataset.theme=theme;}catch(e){}})();`;

export function meta({ error }: Route.MetaArgs) {
  if (isRouteErrorResponse(error) && error.status === 404) {
    return [
      { title: '404 - velog' },
      { name: 'robots', content: 'noindex' },
    ];
  }

  return [
    {
      name: 'description',
      content: '개발자들을 위한 블로그 서비스. 어디서 글 쓸지 고민하지 말고 벨로그에서 시작하세요.',
    },
  ];
}

export function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko" suppressHydrationWarning>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <script dangerouslySetInnerHTML={{ __html: themeBootScript }} />
        <Meta />
        <Links />
      </head>
      <body>
        {children}
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

export default function App() {
  return (
    <AppProviders>
      <Outlet />
    </AppProviders>
  );
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  const notFound = isRouteErrorResponse(error) && error.status === 404;
  const message = notFound ? '아무것도 없네요!' : '오류가 발생했습니다';

  return (
    <AppProviders>
      <Header />
      <div className={styles.screen}>
        <p className={styles.message}>{message}</p>
        <Link to="/" className={styles.home}>
          홈으로
        </Link>
      </div>
    </AppProviders>
  );
}
