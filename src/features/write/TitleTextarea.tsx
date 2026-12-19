import { useEffect, useRef } from 'react';
import styles from './TitleTextarea.module.css';

type TitleTextareaProps = {
  value: string;
  onChange: (value: string) => void;
};

export function TitleTextarea({ value, onChange }: TitleTextareaProps) {
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    element.style.height = '0px';
    element.style.height = `${element.scrollHeight}px`;
  }, [value]);

  return (
    <div>
      <textarea
        ref={ref}
        className={styles.title}
        value={value}
        rows={1}
        tabIndex={1}
        placeholder="제목을 입력하세요"
        aria-label="제목"
        onChange={(event) => onChange(event.target.value)}
      />
      <div className={styles.bar} aria-hidden="true" />
    </div>
  );
}
