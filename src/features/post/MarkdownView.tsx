type MarkdownViewProps = {
  html: string;
};

export function MarkdownView({ html }: MarkdownViewProps) {
  return (
    <div
      className="velog-typography atom-one"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
