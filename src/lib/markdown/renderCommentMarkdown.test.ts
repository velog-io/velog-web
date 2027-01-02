import { expect, test } from 'bun:test';
import { renderCommentMarkdown } from './renderCommentMarkdown';

test('renders Markdown, hard line breaks and GFM in comments', () => {
  const html = renderCommentMarkdown(`**강조**
다음 줄 [링크](/post)

> 인용

- ~~삭제~~
- \`코드\`

| 제목 |
| --- |
| 내용 |`);
  expect(html).toMatch(/<strong>강조<\/strong><br\s*\/?>\s*다음 줄/);
  expect(html).toContain('href="/post"');
  expect(html).toContain('rel="ugc nofollow"');
  for (const tag of ['blockquote', 'ul', 'li', 'del', 'code', 'table', 'th', 'td']) {
    expect(html).toContain(`<${tag}>`);
  }
});

test('turns all heading levels into bold paragraphs without document anchors', () => {
  const headings = ['제목\n===', '제목\n---', ...Array.from({ length: 6 }, (_, i) => '#'.repeat(i + 1) + ' 제목')];
  for (const heading of headings) {
    expect(renderCommentMarkdown(heading)).toBe('<p><strong>제목</strong></p>');
  }
  expect(renderCommentMarkdown('# *강조*')).toContain('<strong><em>강조</em></strong>');
});

test('links to the original image using trimmed alt text or 이미지', () => {
  const html = renderCommentMarkdown(`![ 도표 ](https://images.velog.io/a.png) ![][photo]

<img src="/b.png" alt="   " onerror="ignored">

[photo]: /ref.png`);
  expect(html).not.toMatch(/<img\b|onerror/i);
  expect(html).toMatch(/href="https:\/\/images\.velog\.io\/a\.png"[^>]*>도표<\/a>/);
  expect(html).toMatch(/href="\/ref\.png"[^>]*>이미지<\/a>/);
  expect(html).toMatch(/href="\/b\.png"[^>]*>이미지<\/a>/);
  expect(html.match(/rel="ugc nofollow"/g)).toHaveLength(3);
});

test('avoids nested links and leaves image examples in code alone', () => {
  const html = renderCommentMarkdown('[![그림](/pic)](/site)\n\n`![](/inline)`\n\n```\n<img src="/code">\n```');
  expect(html.match(/<a\b/g)).toHaveLength(1);
  expect(html).toContain('href="/pic"');
  expect(html).toContain('그림</a>');
  expect(html).toContain('<code>![](/inline)</code>');
  expect(html).toContain('<pre>');
  expect(html).toContain('&lt;img');
  expect(html).not.toContain('<img');
});

test('a standalone HTML tag does not swallow subsequent Markdown', () => {
  const html = renderCommentMarkdown('  <IMG src="//images.velog.io/example.png">\n**내용**\n![그림](/b)\n## 제목');
  expect(html).toContain('href="https://images.velog.io/example.png"');
  expect(html).toContain('<strong>내용</strong>');
  expect(html).toContain('href="/b"');
  expect(html).toContain('<p><strong>제목</strong></p>');
  expect(html).not.toMatch(/<img\b/i);
});

test('highlights code without interpreting the fence language or body as HTML', () => {
  const html = renderCommentMarkdown('```ts\nconst n = 1;\n```\n\n```ts"><em>ignored</em>\n<script>text</script>\n```');
  expect(html).toContain('class="token keyword"');
  expect(html).toContain('&lt;script');
  expect(html).not.toMatch(/<(em|script)\b/i);
});

test('treats even ordinary HTML as text and does not mount post embeds', () => {
  const html = renderCommentMarkdown(`<strong>텍스트</strong> <a href="/link" onclick="ignored">링크</a>

<script>ignored</script>

<iframe src="https://www.youtube.com/embed/example"></iframe>

!(youtube)[abcdefghijk]`);
  expect(html).toContain('&lt;strong');
  expect(html).toContain('&lt;script');
  expect(html).not.toMatch(/<(strong|a|script|iframe)\b/i);
});

test('never interprets image labels as markup or copies other attributes', () => {
  const html = renderCommentMarkdown('<img alt="&lt;em&gt;글&lt;/em&gt;" src="/pic" style="color:red" onload="ignored">');
  expect(html).toContain('href="/pic"');
  expect(html).toContain('&lt;em');
  expect(html).not.toMatch(/<em\b|style=|onload=/i);
});

test('blocks executable and local schemes for links and both image syntaxes', () => {
  for (const url of ['JaVaScRiPt:ignored', 'javascript&#58;ignored', 'data:text/html,ignored', 'blob:https://example.org/id']) {
    for (const source of [`[링크](${url})`, `![그림](${url})`, `<img src="${url}" alt="그림">`]) {
      expect(renderCommentMarkdown(source)).not.toMatch(/href=|<img\b/i);
    }
  }
});
