import 'katex/dist/katex.min.css';
import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import type { CodeMirrorEditorHandle } from './CodeMirrorEditor';
import { createPreviewQueue } from './preview/queue';
import styles from './MarkdownPreview.module.css';

type MarkdownPreviewProps = {
  title: string;
  body: string;
  paneRef: RefObject<HTMLElement | null>;
  editorRef: RefObject<CodeMirrorEditorHandle | null>;
};

const Section = memo(function Section({ html }: { html: string }) {
  return <div className={styles.section} dangerouslySetInnerHTML={{ __html: html }} />;
});

export function MarkdownPreview({ title, body, paneRef, editorRef }: MarkdownPreviewProps) {
  const [liveTitle, setLiveTitle] = useState(title);
  const [sections, setSections] = useState<string[]>([]);
  const preview = useRef<HTMLDivElement>(null);
  const queue = useRef<ReturnType<typeof createPreviewQueue> | null>(null);
  const latest = useRef(body);
  const paused = useRef(false);
  const target = useRef(0);

  useEffect(() => {
    const timer = window.setTimeout(() => setLiveTitle(title), 150);
    return () => window.clearTimeout(timer);
  }, [title]);

  useEffect(() => {
    const pane = paneRef.current!;
    let previous = pane.scrollTop;
    const onScroll = () => {
      const top = pane.scrollTop;
      if (pane.scrollHeight - pane.clientHeight - top <= 8) paused.current = false;
      else if (top < previous) {
        paused.current = true;
        target.current = 0;
      }
      previous = top;
    };
    pane.addEventListener('scroll', onScroll);
    return () => pane.removeEventListener('scroll', onScroll);
  }, [paneRef]);

  useEffect(() => {
    const media = window.matchMedia('(min-width: 1025px)');
    let disposed = false;
    const sync = async () => {
      if (!media.matches) {
        queue.current?.dispose();
        queue.current = null;
        return;
      }
      const workerUrl = await import('./preview/preview.worker?worker&url')
        .then(module => module.default, () => undefined);
      if (disposed || !media.matches || queue.current) return;
      queue.current = createPreviewQueue(setSections, workerUrl);
      queue.current.update(latest.current);
    };
    sync();
    media.addEventListener('change', sync);
    return () => {
      disposed = true;
      media.removeEventListener('change', sync);
      queue.current?.dispose();
      queue.current = null;
    };
  }, []);

  useLayoutEffect(() => {
    latest.current = body;
    queue.current?.update(body);
  }, [body]);

  const follow = useCallback(() => {
    const pane = paneRef.current;
    if (!pane || paused.current || !editorRef.current?.isEditingLastLine()) {
      target.current = 0;
      return;
    }
    const bottom = pane.scrollHeight - pane.clientHeight;
    // Don't restart an ongoing smooth scroll for every keystroke.
    if (bottom === target.current) return;
    target.current = bottom;
    if (bottom > pane.scrollTop + 1) {
      pane.scrollTo({
        top: bottom,
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      });
    }
  }, [paneRef, editorRef]);

  useLayoutEffect(follow, [follow, sections]);

  useEffect(() => {
    // Images and fonts can change the document height after the HTML is committed.
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(follow);
    observer.observe(preview.current!);
    return () => observer.disconnect();
  }, [follow]);

  return (
    <div ref={preview} className={styles.preview} id="preview">
      <h1 className={styles.title}>{liveTitle}</h1>
      <div className={`${styles.body} velog-typography atom-one`}>
        {sections.map((html, index) => <Section key={index} html={html} />)}
      </div>
    </div>
  );
}
