import { describe, expect, spyOn, test } from 'bun:test';
import { renderMarkdown } from './renderMarkdown';

describe('renderMarkdown', () => {
  test('extracts h1/h2/h3 headings and ids for TOC', async () => {
    const markdown = `# 소개

본문 문단입니다.

## 설치 방법

설치를 진행합니다.

### 세부 설정

설정을 확인합니다.

#### 무시되는 제목
`;
    const { html, headings } = await renderMarkdown(markdown);

    expect(html).toContain('<h1');
    expect(html).toContain('<h2');
    expect(html).toContain('<h3');
    expect(html).toContain('id=');
    expect(headings.map((heading) => heading.text)).toEqual([
      '소개',
      '설치 방법',
      '세부 설정',
    ]);
    expect(headings.map((heading) => heading.level)).toEqual([1, 2, 3]);
    headings.forEach((heading) => {
      expect(heading.id.length).toBeGreaterThan(0);
      expect(html).toContain(`id="${heading.id}"`);
    });
  });

  test('renders GFM tables', async () => {
    const markdown = `| 이름 | 역할 |
| --- | --- |
| 벨로그 | 블로그 |
| 개발자 | 작성자 |
`;
    const { html } = await renderMarkdown(markdown);

    expect(html).toContain('<table>');
    expect(html).toContain('<thead>');
    expect(html).toContain('<th>');
    expect(html).toContain('벨로그');
    expect(html).toContain('작성자');
  });

  test('highlights a ts fence alias with Prism token classes', async () => {
    const markdown = '```ts\nconst greeting: string = "hello velog";\n```\n';
    const { html } = await renderMarkdown(markdown);

    expect(html).toContain('language-typescript');
    expect(html).toContain('class="token keyword"');
    expect(html).toContain('const');
  });

  test('highlights fenced TypeScript code with Prism', async () => {
    const markdown = `\`\`\`typescript
const greeting: string = "hello velog";
function add(a: number, b: number) {
  return a + b;
}
\`\`\`
`;
    const { html } = await renderMarkdown(markdown);

    expect(html).toContain('language-typescript');
    expect(html).toContain('token');
    expect(html).toContain('keyword');
    expect(html).toContain('greeting');
  });

  test('falls back to escaped plain code for unknown languages', async () => {
    const markdown = `\`\`\`not-a-real-lang
<script>alert("xss")</script>
\`\`\`
`;
    const { html } = await renderMarkdown(markdown);

    expect(html).toContain('language-not-a-real-lang');
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
  });

  test('renders KaTeX math formulas', async () => {
    const markdown = `인라인 수식은 $E = mc^2$ 입니다.

$$
\\int_0^1 x^2 \\, dx = \\frac{1}{3}
$$
`;
    const { html } = await renderMarkdown(markdown);

    expect(html).toContain('katex');
    expect(html).toMatch(/E\s*=\s*mc/);
  });

  test('SSR skips KaTeX Unicode and font warnings while preserving other warnings', async () => {
    const warn = spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const { html } = await renderMarkdown('$가 ➝\uFE0E 나$');
      expect(html).toContain('class="katex"');
      expect(html).toContain('➝');
      expect(warn).not.toHaveBeenCalled();

      await renderMarkdown('$a%$');
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('[commentAtEnd]'));
    } finally {
      warn.mockRestore();
    }
  });

  test('converts Velog youtube embed syntax into a safe iframe', async () => {
    const markdown = `!(youtube)[dQw4w9WgXcQ]`;
    const { html } = await renderMarkdown(markdown);

    expect(html).toContain('<iframe');
    expect(html).toContain('https://www.youtube.com/embed/dQw4w9WgXcQ');
    expect(html).toContain('class="embed"');
  });

  test('converts a legacy text + linkReference youtube embed', async () => {
    const markdown = `!(youtube)[dQw4w9WgXcQ]\n\n[dQw4w9WgXcQ]: https://youtu.be/dQw4w9WgXcQ\n`;
    const { html } = await renderMarkdown(markdown);

    expect(html).toContain('https://www.youtube.com/embed/dQw4w9WgXcQ');
    expect(html).toContain('class="embed"');
  });

  test('strips script tags and onclick handlers', async () => {
    const markdown = `<script>alert('xss')</script>

<div onclick="alert('xss')">click me</div>

<img src="x" onerror="alert('xss')" alt="bad" />

<a href="https://velog.io" onclick="alert(1)">safe link</a>
`;
    const { html } = await renderMarkdown(markdown);

    expect(html.toLowerCase()).not.toContain('<script');
    expect(html.toLowerCase()).not.toContain('onclick');
    expect(html.toLowerCase()).not.toContain('onerror');
    expect(html).not.toContain("alert('xss')");
    expect(html).toContain('safe link');
    expect(html).toContain('https://velog.io');
  });

  test('defers both Markdown and raw HTML images, overriding author loading hints', async () => {
    const { html } = await renderMarkdown(
      '![diagram](/diagram.png)\n\n<img src="/photo.png" width="100" loading="eager" decoding="sync">',
    );
    const images = html.match(/<img\b[^>]*>/g) ?? [];
    expect(images).toHaveLength(2);
    for (const image of images) {
      expect(image).toContain('loading="lazy"');
      expect(image).toContain('decoding="async"');
    }
    expect(images[1]).toContain('width="100"');
  });

  test('keeps blob image urls for local editor previews', async () => {
    const markdown = '![image](blob:http://localhost/8c1c1b3e-1c3a-4c2a-9c2a-1)';
    const { html } = await renderMarkdown(markdown);

    expect(html).toContain('blob:http://localhost/8c1c1b3e-1c3a-4c2a-9c2a-1');
  });
});

test('author styles and active foreign attributes cannot masquerade as generated math', async () => {
  const { html } = await renderMarkdown(`
<span class="katex" style="position:fixed;top:-2em;width:100vw;background-color:url(bad)">A</span>
<span style="position:absolute">B</span><span style="position:sticky">C</span>
<svg onload=bad><path onclick=bad d="bad"></path></svg>
<math href="bad"><mi onmouseover=bad>x</mi></math>

$\\sqrt{x}$
`);
  expect(html).not.toMatch(/position:|100vw|bad|onload|onclick|onmouseover/);
  expect(html).toContain('<math');
  expect(html).toContain('<svg');
  expect(html).toContain('<path d=');
});
