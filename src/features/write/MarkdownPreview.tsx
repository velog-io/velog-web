import 'katex/dist/katex.min.css';
import { mountTweets } from '@/lib/markdown/twitterWidgets';
import { memo, useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import type { CodeMirrorEditorHandle } from './CodeMirrorEditor';
import { createPreviewQueue } from './preview/queue';
import type { PreviewSection } from './preview/render';
import { createPreviewScroller, cursorScrollTop } from './preview/scroll';
import styles from './MarkdownPreview.module.css';

type MarkdownPreviewProps = {
  title: string;
  body: string;
  paneRef: RefObject<HTMLElement | null>;
  editorRef: RefObject<CodeMirrorEditorHandle | null>;
};

const Section = memo(function Section({ html }: { html: string }) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (root.current) return mountTweets(root.current);
  }, [html]);
  return <div ref={root} className={styles.section} dangerouslySetInnerHTML={{ __html: html }} />;
});

export function MarkdownPreview({ title, body, paneRef, editorRef }: MarkdownPreviewProps) {
  const [liveTitle, setLiveTitle] = useState(title);
  const [snapshot, setSnapshot] = useState<{ sections: PreviewSection[]; body: string }>({ sections: [], body: '' });
  const content = useRef<HTMLDivElement>(null);
  const preview = useRef<HTMLDivElement>(null);
  const queue = useRef<ReturnType<typeof createPreviewQueue> | null>(null);
  const latest = useRef(body);
  const paused = useRef(false);
  const scroller = useRef<ReturnType<typeof createPreviewScroller> | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setLiveTitle(title), 150);
    return () => window.clearTimeout(timer);
  }, [title]);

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
      queue.current = createPreviewQueue((sections, body) => setSnapshot({ sections, body }), workerUrl);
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

  const follow = useEffectEvent(() => {
    const pane = paneRef.current;
    // The worker can still be rendering the document that contains this cursor.
    if (!pane?.clientHeight || !content.current || paused.current || snapshot.body !== body) return;
    const cursor = editorRef.current?.getCursor();
    if (cursor) scroller.current?.moveTo(cursorScrollTop(pane, content.current, snapshot.sections, cursor));
  });

  useLayoutEffect(() => { follow(); }, [snapshot]);

  useEffect(() => {
    const pane = paneRef.current!;
    const scroll = createPreviewScroller(pane);
    scroller.current = scroll;
    let frame = 0;
    const unsubscribe = editorRef.current?.onCursorActivity(() => {
      paused.current = false;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(follow);
    });
    const pause = () => {
      paused.current = true;
      scroll.stop();
    };
    // Scroll events also fire for layout shifts when a new preview is committed.
    // Only direct interaction with the preview should interrupt following.
    pane.addEventListener('wheel', pause, { passive: true });
    pane.addEventListener('pointerdown', pause);
    // Images and fonts can change the document height after the HTML is committed.
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(follow);
    observer?.observe(preview.current!);
    observer?.observe(pane);
    return () => {
      unsubscribe?.();
      cancelAnimationFrame(frame);
      scroll.stop();
      scroller.current = null;
      pane.removeEventListener('wheel', pause);
      pane.removeEventListener('pointerdown', pause);
      observer?.disconnect();
    };
  }, [paneRef, editorRef]);

  return (
    <div ref={preview} className={styles.preview} id="preview">
      <h1 className={styles.title}>{liveTitle}</h1>
      <div ref={content} className={`${styles.body} velog-typography atom-one`}>
        {snapshot.sections.map(({ html }, index) => <Section key={index} html={html} />)}
      </div>
    </div>
  );
}
