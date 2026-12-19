import { createFileRoute, Link } from '@tanstack/react-router';
import { Header } from '@/components/common/Header';
import styles from './home.module.css';

export const Route = createFileRoute('/')({
  head: () => ({
    meta: [{ title: 'velog' }],
  }),
  component: HomeRoute,
});

function HomeRoute() {
  return (
    <div>
      <Header />
      <main className={styles.main}>
        <p className={styles.kicker}>TanStack Start · SSR</p>
        <h1>벨로그를 서버에서 다시 그립니다</h1>
        <p className={styles.lead}>
          velog-web은 벨로그를 TanStack Start로 다시 작성한 자체 호스팅 SSR 앱입니다.
          Vite 8, React 19, Bun 위에서 서버 함수와 라우트 로더가 마크다운을 HTML로 렌더링하고,
          포스트 제목과 본문, 목차를 첫 응답에 함께 내려줍니다.
        </p>
        <ul className={styles.points}>
          <li>포스트 뷰 <code>/@:username/:urlSlug</code> 를 서버에서 렌더링합니다.</li>
          <li>Prism 하이라이트, KaTeX, 유튜브 임베드를 서버 파이프라인에서 처리합니다.</li>
          <li>라이트/다크 테마는 <code>localStorage.theme</code> 을 읽어 첫 페인트 전에 적용됩니다.</li>
        </ul>
        <div className={styles.actions}>
          <Link to="/demo/post" className={styles.primary}>
            데모 포스트 보기
          </Link>
          <Link to="/write" className={styles.secondary}>
            새 글 작성
          </Link>
        </div>
      </main>
    </div>
  );
}
