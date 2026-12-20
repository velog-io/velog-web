import 'katex/dist/katex.min.css';
import { useEffect, useState } from 'react';
import { renderMarkdown } from '@/lib/markdown';
import styles from './MarkdownPreview.module.css';

type MarkdownPreviewProps = {
  title: string;
  body: string;
};

export function MarkdownPreview({ title, body }: MarkdownPreviewProps) {
  const [liveTitle, setLiveTitle] = useState(title);
  const [html, setHtml] = useState('');

  useEffect(() => {
    const timer = window.setTimeout(() => setLiveTitle(title), 150);
    return () => window.clearTimeout(timer);
  }, [title]);

  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void renderMarkdown(body)
        .then((result) => {
          if (!cancelled) setHtml(result.html);
        })
        .catch(() => {
          if (!cancelled) setHtml('');
        });
    }, 150);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [body]);

  return (
    <div className={styles.preview} id="preview">
      <h1 className={styles.title}>{liveTitle}</h1>
      <div className={`${styles.body} velog-typography atom-one`} dangerouslySetInnerHTML={{ __html: html }} />
    </div>
  );
}
