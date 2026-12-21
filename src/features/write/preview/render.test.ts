import { describe, expect, test } from 'bun:test';
import { readFile } from 'node:fs/promises';
import { renderMarkdown } from '../../../lib/markdown';
import { createRenderer, loadScanner } from './render';

const scanner = await loadScanner(async () => {
  const wasm = await readFile(new URL('./sections.wasm', import.meta.url));
  return Uint8Array.from(wasm).buffer;
});

const paragraph = '한글과 🦀, **강조**, [링크](https://velog.io) 그리고 `inline code`.\n\n';
const longText = paragraph.repeat(110);

describe('incremental Markdown preview', () => {
  test('matches published markup after appending, rewriting the middle and deleting', async () => {
    expect(scanner).not.toBeNull();
    const render = createRenderer(scanner);
    const sample = [
      '## 섹션 1',
      longText,
      '| 이름 | 값 |\n| ---- | --- |\n| 속도 | 42 |',
      '!(youtube)[video]',
      '$x^2$',
      '![설명](https://images.velog.io/a/b.png)',
      '- 사과\n\n- 배\n\n  이어지는 내용',
      '## 섹션 2',
      longText,
      '```js\nconst x = 1 < 2;\n```',
    ].join('\n\n');
    for (const body of [sample, sample + '\n\n새 문단', sample.replace('사과', '귤'), longText]) {
      const parts = await render(body);
      expect(parts.length).toBeGreaterThan(1);
      expect(parts.join('\n')).toBe((await renderMarkdown(body)).html);
    }
  });

  test('never splits inside a long fence even at headings and blank lines', async () => {
    for (const fence of ['````', '~~~']) {
      const body = fence + '\n' + longText + '\n## still code\n\n' + fence + '\n\n끝';
      const parts = await createRenderer(scanner)(body);
      expect(parts.length).toBe(2);
      expect(parts.join('\n')).toBe((await renderMarkdown(body)).html);
    }
  });

  test('preserves document-wide slugging, references, footnotes, HTML and display math', async () => {
    const render = createRenderer(scanner);
    for (const [start, end] of [
      ['# 제목', '# 제목'],
      ['[예시][링크]', '[링크]: https://velog.io'],
      ['각주[^1]', '[^1]: 설명'],
      ['<div>', '</div><script>alert(1)</script>'],
      ['수식', '$$\nx^2\n$$'],
    ]) {
      const body = start + '\n\n' + longText + end;
      expect(await render(body)).toEqual([(await renderMarkdown(body)).html]);
    }
  });

  test('uses the original JS renderer on missing, inaccessible, invalid or trapping Wasm', async () => {
    const body = longText + '<img src="x" onerror="alert(1)">';
    const expected = (await renderMarkdown(body)).html;
    expect(expected).not.toContain('onerror');
    const unavailable = await loadScanner(async () => { throw new Error('offline'); });
    const invalid = await loadScanner(async () => new ArrayBuffer(4));
    expect(unavailable).toBeNull();
    expect(invalid).toBeNull();
    const broken = { ...scanner!, reserve(): number { throw new Error('trap'); } };
    for (const engine of [null, unavailable, invalid, broken]) {
      expect(await createRenderer(engine)(body)).toEqual([expected]);
    }
  });
});
