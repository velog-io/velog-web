import { useEffect, useMemo, useRef } from 'react';
import { mountTweets } from '@/lib/markdown/twitterWidgets';
import { insertArticleAds } from './publift';
import 'katex/dist/katex.min.css';

type MarkdownViewProps = {
  html: string;
  nested?: boolean;
  ads?: boolean;
};

// Shift sanitized headings only when the document starts its outline at h1.
// Keep the original levels for typography and leave TOC anchors intact.
function nestHeadings(html: string) {
  if (!/<h1\b/.test(html)) return html;
  return html.replace(/<(\/?)h([1-5])(?=[\s>])/g, (_, closing, level) => {
    const tag = 'h' + (Number(level) + 1);
    return closing ? `</${tag}` : `<${tag} data-heading="${level}"`;
  });
}

export function MarkdownView({ html, nested = false, ads = false }: MarkdownViewProps) {
  const root = useRef<HTMLDivElement>(null);
  // Keep React from replacing injected slots on unrelated parent updates.
  const markup = useMemo(() => ({ __html: nested ? nestHeadings(html) : html }), [html, nested]);
  useEffect(() => {
    if (root.current) return mountTweets(root.current);
  }, [markup]);
  useEffect(() => {
    if (ads && root.current) return insertArticleAds(root.current);
  }, [ads, markup]);

  return (
    <div
      ref={root}
      className="velog-typography atom-one"
      dangerouslySetInnerHTML={markup}
    />
  );
}
