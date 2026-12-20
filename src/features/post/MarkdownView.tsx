import 'katex/dist/katex.min.css';

type MarkdownViewProps = {
  html: string;
  nested?: boolean;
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

export function MarkdownView({ html, nested = false }: MarkdownViewProps) {
  return (
    <div
      className="velog-typography atom-one"
      dangerouslySetInnerHTML={{ __html: nested ? nestHeadings(html) : html }}
    />
  );
}
