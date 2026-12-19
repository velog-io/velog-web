import { useState } from 'react';
import styles from './TagInput.module.css';

type TagInputProps = {
  tags: string[];
  onChange: (tags: string[]) => void;
};

export function TagInput({ tags, onChange }: TagInputProps) {
  const [value, setValue] = useState('');
  const [focused, setFocused] = useState(false);

  const addTags = (rawTags: string[]) => {
    const next = [...tags];
    rawTags.forEach((raw) => {
      const tag = normalizeTag(raw);
      if (!tag || next.includes(tag)) return;
      next.push(tag);
    });
    if (next.length !== tags.length) onChange(next);
  };

  const commit = (raw: string) => {
    addTags([raw]);
    setValue('');
  };

  return (
    <div className={styles.block}>
      {tags.map((tag) => (
        <button key={tag} type="button" className={styles.tag} onClick={() => onChange(tags.filter((item) => item !== tag))}>
          {tag}
        </button>
      ))}
      <input
        className={styles.input}
        value={value}
        tabIndex={2}
        placeholder="태그를 입력하세요"
        aria-label="태그"
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          if (value.trim()) commit(value);
        }}
        onChange={(event) => {
          const next = event.target.value;
          if (!next.includes(',')) {
            setValue(next);
            return;
          }
          const parts = next.split(',');
          const pending = parts.pop() ?? '';
          addTags(parts);
          setValue(pending);
        }}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === 'Backspace' && value === '') {
            if (tags.length === 0) return;
            event.preventDefault();
            onChange(tags.slice(0, -1));
            return;
          }
          if (event.key === 'Enter' || event.key === ',') {
            event.preventDefault();
            commit(value);
          }
        }}
      />
      {focused ? (
        <div className={styles.help} role="tooltip">
          쉼표 혹은 엔터를 입력하여 태그를 등록 할 수 있습니다.
          <br />
          등록된 태그를 클릭하면 삭제됩니다.
        </div>
      ) : null}
    </div>
  );
}

function normalizeTag(raw: string): string | null {
  let tag = raw.trim().slice(0, 255);
  if (!tag) return null;
  if (tag.startsWith('#')) tag = tag.slice(1).trim();
  return tag || null;
}
