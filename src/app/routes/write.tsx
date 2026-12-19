import { Header } from '@/components/common/Header';
import styles from './write.module.css';

export function meta() {
  return [{ title: '새 글 작성 | velog' }];
}

export default function WriteRoute() {
  return (
    <div>
      <Header />
      <main className={styles.main}>
        <h1>새 글 작성</h1>
        <p>에디터는 다음 단계에서 이 화면에 연결됩니다.</p>
      </main>
    </div>
  );
}
