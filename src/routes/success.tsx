import { noIndexHead } from '@/lib/seo/geo';
import { createFileRoute, Link } from '@tanstack/react-router';
import { Header } from '@/components/common/Header';
import styles from '@/features/auth/AuthPages.module.css';

const MESSAGES: Record<string, { title: string; desc: string }> = {
  unsubscribe_email: {
    title: '댓글 알림 메일 수신 해제 완료',
    desc: '앞으로 댓글 알림 메일을 보내지 않습니다.',
  },
  email_change: {
    title: '이메일 변경 완료',
    desc: '새로운 이메일 주소로 성공적으로 변경되었습니다.',
  },
  default: {
    title: '처리가 완료되었습니다',
    desc: '요청하신 작업이 성공적으로 완료되었습니다.',
  },
};

export const Route = createFileRoute('/success')({
  validateSearch: (search: Record<string, unknown>): { type?: string } => ({
    type: typeof search.type === 'string' ? search.type : undefined,
  }),
  head: () => noIndexHead('완료 - velog'),
  component: SuccessRoute,
});

function SuccessRoute() {
  const { type } = Route.useSearch();
  const info = (type && MESSAGES[type]) || MESSAGES.default;

  return (
    <div>
      <Header />
      <main className={styles.centerBox}>
        <h1 className={styles.centerTitle}>{info.title}</h1>
        <p className={styles.centerDesc}>{info.desc}</p>
        <Link to="/" className={styles.homeLink}>
          홈으로 이동
        </Link>
      </main>
    </div>
  );
}
