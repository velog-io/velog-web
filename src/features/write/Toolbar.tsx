import { useEffect, useId, useRef, useState, type RefObject } from 'react';
import type { HeadingLevel, MarkdownCommand } from './editorCommands';
import {
  MdClose,
  MdCode,
  MdFormatBold,
  MdFormatItalic,
  MdFormatQuote,
  MdFormatStrikethrough,
  MdImage,
  MdInsertLink,
} from './ToolbarIcons';
import styles from './Toolbar.module.css';

type ToolbarProps = {
  headerRef?: RefObject<HTMLElement | null>;
  onCommand: (command: MarkdownCommand) => void;
  onImageFile: (file: File) => void;
};

const HEADINGS: HeadingLevel[] = [1, 2, 3, 4];

export function Toolbar({ headerRef, onCommand, onImageFile }: ToolbarProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const linkButtonRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLFormElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [stuck, setStuck] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkValue, setLinkValue] = useState('');
  const [popoverLeft, setPopoverLeft] = useState(0);
  const inputId = useId();

  useEffect(() => {
    const header = headerRef?.current;
    if (!header || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => {
      setStuck(!entry.isIntersecting);
    }, { root: header.parentElement, rootMargin: '-1px 0px 0px' });
    observer.observe(header);
    return () => observer.disconnect();
  }, [headerRef]);

  useEffect(() => {
    if (!linkOpen) return;
    inputRef.current?.focus({ preventScroll: true });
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
      const maxLeft = toolbar.clientWidth - 320 - 16;
      setPopoverLeft(Math.max(16, Math.min(button.offsetLeft - toolbar.scrollLeft, maxLeft)));
    }
    setLinkOpen((open) => !open);
  };

  return (
    <div className={styles.toolbar} id="toolbar" data-stuck={stuck}>
      <div className={styles.tools}>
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
          <MdFormatBold />
        </button>
        <button type="button" className={styles.button} aria-label="기울임" onClick={() => onCommand({ type: 'italic' })}>
          <MdFormatItalic />
        </button>
        <button
          type="button"
          className={styles.button}
          aria-label="취소선"
          onClick={() => onCommand({ type: 'strike' })}
        >
          <MdFormatStrikethrough />
        </button>
        <span className={styles.divider} aria-hidden="true" />
        <button
          type="button"
          className={styles.button}
          aria-label="인용구"
          onClick={() => onCommand({ type: 'blockquote' })}
        >
          <MdFormatQuote />
        </button>
        <button
          ref={linkButtonRef}
          type="button"
          className={styles.button}
          aria-label="링크"
          aria-expanded={linkOpen}
          onClick={openLink}
        >
          <MdInsertLink />
        </button>
        <button
          type="button"
          className={styles.button}
          aria-label="이미지"
          onClick={() => fileRef.current?.click()}
        >
          <MdImage />
        </button>
        <button
          type="button"
          className={styles.button}
          aria-label="코드 블록"
          onClick={() => onCommand({ type: 'codeblock' })}
        >
          <MdCode />
        </button>
      </div>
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
              <MdClose />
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
