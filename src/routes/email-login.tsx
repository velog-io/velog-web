import { createFileRoute, Link } from '@tanstack/react-router';
import { Header } from '@/components/common/Header';
import { EmailCodeView } from '@/features/auth/EmailCodeView';
import styles from '@/features/auth/AuthPages.module.css';
import { noIndexHead } from '@/lib/seo/geo';

export const Route = createFileRoute('/email-login')({
  validateSearch: (search: Record<string, unknown>): { code?: string } => ({
    code: typeof search.code === 'string' ? search.code : undefined,
  }),
  head: () => noIndexHead('이메일 로그인 - velog'),
  component: EmailLoginRoute,
});

function EmailLoginRoute() {
  const { code } = Route.useSearch();
  if (code) return <EmailCodeView key={code} code={code} />;
  return (
    <div>
      <Header />
      <main className={styles.centerBox}>
        <h1 className={styles.centerTitle}>이메일 로그인</h1>
        <p className={styles.centerDesc}>로그인 코드가 필요합니다. 이메일의 로그인 링크를 통해 접속해주세요.</p>
        <Link to="/" className={styles.homeLink}>홈으로 이동</Link>
      </main>
    </div>
  );
}
