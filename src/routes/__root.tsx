import {
  createRootRoute,
  HeadContent,
  Link,
  Outlet,
  Scripts,
} from '@tanstack/react-router';
import { Header } from '@/components/common/Header';
import { proxyBootstrapValue } from '@/lib/graphql/client';
import { AppProviders } from '@/providers/AppProviders';
import tokensCss from '@/styles/tokens.css?url';
import globalCss from '@/styles/global.css?url';
import typographyCss from '@/styles/typography.css?url';
import prismCss from '@/styles/prism.css?url';
import styles from './root.module.css';

const themeBootScript = `(function(){try{var stored=localStorage.getItem('theme');if(stored&&stored.charAt(0)==='"'){try{stored=JSON.parse(stored);}catch(e){stored=stored.replace(/"/g,'');}}var theme=stored==='dark'||stored==='light'?stored:(window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light');document.documentElement.dataset.theme=theme;}catch(e){}})();`;

function proxyBootScript(): string {
  return `window.__VELOG_LOCAL_PROXY__=${proxyBootstrapValue()}`;
}

function NotFoundView() {
  return (
    <AppProviders>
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
    <AppProviders>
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

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { title: 'velog' },
      {
        name: 'description',
        content: '개발자들을 위한 블로그 서비스. 어디서 글 쓸지 고민하지 말고 벨로그에서 시작하세요.',
      },
    ],
    links: [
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
  return (
    <html lang="ko" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: proxyBootScript() }} />
        <script dangerouslySetInnerHTML={{ __html: themeBootScript }} />
        <HeadContent />
      </head>
      <body>
        <AppProviders>
          <Outlet />
        </AppProviders>
        <Scripts />
      </body>
    </html>
  );
}
