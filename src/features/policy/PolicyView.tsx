import { Link } from '@tanstack/react-router';
import { MarkdownView } from '@/features/post/MarkdownView';
import styles from './PolicyView.module.css';

export type PolicyType = 'terms' | 'privacy';

export type PolicyViewProps = {
  type: PolicyType;
  html: string;
};

export function PolicyView({ type, html }: PolicyViewProps) {
  return (
    <main className={styles.main}>
      <div data-fuse-privacy-tool="" />
      <nav className={styles.tabs} aria-label="약관 종류">
        <Link
          to="/policy/$type"
          params={{ type: 'terms' }}
          className={[styles.tab, type === 'terms' ? styles.tabActive : ''].filter(Boolean).join(' ')}
        >
          이용약관
        </Link>
        <Link
          to="/policy/$type"
          params={{ type: 'privacy' }}
          className={[styles.tab, type === 'privacy' ? styles.tabActive : ''].filter(Boolean).join(' ')}
        >
          개인정보처리방침
        </Link>
      </nav>
      <MarkdownView html={html} />
    </main>
  );
}
