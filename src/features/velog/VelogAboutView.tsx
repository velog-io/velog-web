import { useState } from 'react';
import { MarkdownView } from '@/features/post/MarkdownView';
import { updateAbout } from '@/lib/graphql/v3';
import { renderMarkdown } from '@/lib/markdown';
import styles from './VelogProfile.module.css';

export type VelogAboutViewProps = {
  initialMarkdown: string;
  initialHtml: string;
  isOwner: boolean;
  nofollowLinks?: boolean;
};

export function VelogAboutView({ initialMarkdown, initialHtml, isOwner, nofollowLinks }: VelogAboutViewProps) {
  const [editing, setEditing] = useState(false);
  const [markdown, setMarkdown] = useState(initialMarkdown);
  const [html, setHtml] = useState(initialHtml);
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    setSaving(true);
    try {
      const saved = await updateAbout(markdown);
      const rendered = await renderMarkdown(saved, { nofollowLinks });
      setMarkdown(saved);
      setHtml(rendered.html);
      setEditing(false);
    } catch {
      // keep editing
    } finally {
      setSaving(false);
    }
  };

  if (editing) {
    return (
      <div>
        <div className={styles.aboutEditBar}>
          <button type="button" className={styles.cancelBtn} onClick={() => setEditing(false)}>
            취소
          </button>
          <button
            type="button"
            className={styles.primaryBtn}
            disabled={saving}
            onClick={() => void handleSave()}
          >
            {saving ? '저장 중...' : '저장하기'}
          </button>
        </div>
        <textarea
          className={styles.aboutTextarea}
          value={markdown}
          onChange={(e) => setMarkdown(e.target.value)}
          placeholder="당신은 어떤 사람인가요? 마크다운으로 소개를 작성해보세요."
        />
      </div>
    );
  }

  return (
    <div>
      {isOwner && (
        <div className={styles.aboutEditBar}>
          <button type="button" className={styles.primaryBtn} onClick={() => setEditing(true)}>
            {markdown ? '수정하기' : '소개 글 작성하기'}
          </button>
        </div>
      )}
      {html ? (
        <MarkdownView html={html} nested />
      ) : (
        <div className={styles.empty}>소개가 작성되지 않았습니다.</div>
      )}
    </div>
  );
}
