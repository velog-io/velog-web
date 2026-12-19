import { useEffect, useId, useRef, useState } from 'react';
import { Bold, Code, Image, Italic, Link, Quote, Strikethrough, X } from 'lucide-react';
import type { HeadingLevel, MarkdownCommand } from './editorCommands';
import styles from './Toolbar.module.css';

type ToolbarProps = {
  onCommand: (command: MarkdownCommand) => void;
  onImageFile: (file: File) => void;
};

const HEADINGS: HeadingLevel[] = [1, 2, 3, 4];

export function Toolbar({ onCommand, onImageFile }: ToolbarProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const linkButtonRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLFormElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkValue, setLinkValue] = useState('');
  const [popoverLeft, setPopoverLeft] = useState(0);
  const inputId = useId();

  useEffect(() => {
    if (!linkOpen) return;
    inputRef.current?.focus();
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (popoverRef.current?.contains(target) || linkButtonRef.current?.contains(target)) return;
      setLinkOpen(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    return () => window.removeEventListener('mousedown', onPointerDown);
  }, [linkOpen]);

  const openLink = () => {
    const button = linkButtonRef.current;
    const toolbar = button?.parentElement;
    if (button && toolbar) {
      const maxLeft = Math.max(0, toolbar.clientWidth - 320);
      setPopoverLeft(Math.max(0, Math.min(button.offsetLeft, maxLeft)));
    }
    setLinkOpen((open) => !open);
  };

  return (
    <div className={styles.toolbar} id="toolbar">
      {HEADINGS.map((level) => (
        <button
          key={level}
          type="button"
          className={styles.button}
          aria-label={`제목 ${level}`}
          onClick={() => onCommand({ type: 'heading', level })}
        >
          <span className={styles.heading}>
            H<span>{level}</span>
          </span>
        </button>
      ))}
      <span className={styles.divider} aria-hidden="true" />
      <button type="button" className={styles.button} aria-label="굵게" onClick={() => onCommand({ type: 'bold' })}>
        <Bold size={22} strokeWidth={2.25} />
      </button>
      <button type="button" className={styles.button} aria-label="기울임" onClick={() => onCommand({ type: 'italic' })}>
        <Italic size={22} strokeWidth={2.25} />
      </button>
      <button
        type="button"
        className={styles.button}
        aria-label="취소선"
        onClick={() => onCommand({ type: 'strike' })}
      >
        <Strikethrough size={22} strokeWidth={2.25} />
      </button>
      <span className={styles.divider} aria-hidden="true" />
      <button
        type="button"
        className={styles.button}
        aria-label="인용구"
        onClick={() => onCommand({ type: 'blockquote' })}
      >
        <Quote size={22} strokeWidth={2.25} />
      </button>
      <button
        ref={linkButtonRef}
        type="button"
        className={styles.button}
        aria-label="링크"
        aria-expanded={linkOpen}
        onClick={openLink}
      >
        <Link size={22} strokeWidth={2.25} />
      </button>
      <button
        type="button"
        className={styles.button}
        aria-label="이미지"
        onClick={() => fileRef.current?.click()}
      >
        <Image size={22} strokeWidth={2.25} />
      </button>
      <button
        type="button"
        className={styles.button}
        aria-label="코드 블록"
        onClick={() => onCommand({ type: 'codeblock' })}
      >
        <Code size={22} strokeWidth={2.25} />
      </button>
      <input
        ref={fileRef}
        className={styles.file}
        type="file"
        accept="image/*"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) onImageFile(file);
        }}
      />
      {linkOpen ? (
        <form
          ref={popoverRef}
          className={styles.popover}
          style={{ left: popoverLeft }}
          onSubmit={(event) => {
            event.preventDefault();
            const url = linkValue.trim();
            if (!url) return;
            onCommand({ type: 'link', url });
            setLinkValue('');
            setLinkOpen(false);
          }}
        >
          <div className={styles.popoverHeader}>
            <div>링크 등록</div>
            <button type="button" className={styles.close} aria-label="닫기" onClick={() => setLinkOpen(false)}>
              <X size={18} />
            </button>
          </div>
          <div className={styles.form}>
            <input
              ref={inputRef}
              id={inputId}
              className={styles.url}
              value={linkValue}
              placeholder="URL 을 입력하세요"
              onChange={(event) => setLinkValue(event.target.value)}
            />
            <button type="submit" className={styles.confirm}>
              확인
            </button>
          </div>
        </form>
      ) : null}
    </div>
  );
}
