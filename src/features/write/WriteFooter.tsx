import { ArrowLeft } from 'lucide-react';
import styles from './WriteFooter.module.css';

type WriteFooterProps = {
  notice: string | null;
  noticeError?: boolean;
  saving: boolean;
  onGoBack: () => void;
  onTempSave: () => void;
  onPublish: () => void;
};

export function WriteFooter({ notice, noticeError = false, saving, onGoBack, onTempSave, onPublish }: WriteFooterProps) {
  return (
    <footer className={styles.footer}>
      <button type="button" className={styles.back} onClick={onGoBack}>
        <ArrowLeft size={20} aria-hidden="true" />
        <span>나가기</span>
      </button>
      <div className={styles.actions}>
        {notice ? (
          <span className={noticeError ? styles.noticeError : styles.notice} role={noticeError ? 'alert' : 'status'}>
            {notice}
          </span>
        ) : null}
        <button type="button" className={styles.ghost} disabled={saving} onClick={onTempSave}>
          임시저장
        </button>
        <button type="button" className={styles.publish} onClick={onPublish}>
          출간하기
        </button>
      </div>
    </footer>
  );
}
