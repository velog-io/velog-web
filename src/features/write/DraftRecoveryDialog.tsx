import { useEffect, useRef } from 'react';
import { EMPTY_TITLE, type WriteDraft } from './draftStorage';
import styles from './DraftRecoveryDialog.module.css';

type DraftRecoveryProps = {
  draft: WriteDraft;
  local: boolean;
  offline: boolean;
  onRestore: () => void;
  onDismiss: () => void;
};

const savedTime = new Intl.DateTimeFormat('ko-KR', {
  year: 'numeric', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit',
});

export function DraftRecoveryDialog({ draft, local, offline, onRestore, onDismiss }: DraftRecoveryProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);
  const time = Date.parse(draft.updatedAt);

  return (
    <dialog ref={dialog} className={styles.dialog} aria-labelledby="draft-heading" onCancel={onDismiss}>
      <h2 id="draft-heading">임시저장한 글이 있습니다</h2>
      <div className={styles.meta}>
        <span>{local ? '이 기기' : '서버'}</span>
        {Number.isFinite(time) && <time dateTime={draft.updatedAt}>{savedTime.format(time)} 저장</time>}
      </div>
      <div className={styles.preview} role="region" aria-label="임시저장한 글 미리보기" tabIndex={0}>
        <h3>{draft.title.trim() || EMPTY_TITLE}</h3>
        {draft.body || '본문이 비어 있습니다.'}
      </div>
      <p>{offline
        ? '원본을 불러오지 못했습니다. 지금은 이 기기에만 저장할 수 있습니다.'
        : draft.id
        ? '이 글을 불러와 이어서 수정하시겠어요? 불러와도 원본은 그대로 유지됩니다.'
        : '이 글을 불러와 이어서 작성하시겠어요?'}</p>
      <div className={styles.actions}>
        <button type="button" onClick={onDismiss}>{offline ? '닫기' : draft.id ? '원본 열기' : '새 글 쓰기'}</button>
        <button type="button" className={styles.confirm} onClick={onRestore}>이 글 불러오기</button>
      </div>
    </dialog>
  );
}
