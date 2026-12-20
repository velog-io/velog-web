import { ArrowLeft } from 'lucide-react';
import styles from './WriteFooter.module.css';

type WriteFooterProps = {
  editing: boolean;
  notice: string | null;
  noticeError?: boolean;
  saving: boolean;
  onGoBack: () => void;
  onTempSave: () => void;
  onPublish?: () => void;
};

export function WriteFooter({ editing, notice, noticeError = false, saving, onGoBack, onTempSave, onPublish }: WriteFooterProps) {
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
        <button
          type="button"
          className={styles.ghost}
          disabled={saving}
          onClick={onTempSave}
          aria-keyshortcuts="Control+S Meta+S"
          title="임시저장 (Ctrl+S / ⌘S)"
        >
          {saving ? '저장 중…' : '임시저장'}
        </button>
        {onPublish ? (
          <button type="button" className={styles.publish} disabled={saving} onClick={onPublish}>
            {editing ? '수정하기' : '출간하기'}
          </button>
        ) : (
          <span className={styles.offline}>이 기기에만 저장</span>
        )}
      </div>
    </footer>
  );
}
