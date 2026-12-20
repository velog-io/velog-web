import { describe, expect, test } from 'bun:test';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { ensureSyntaxTree } from '@codemirror/language';
import { EditorState } from '@codemirror/state';
import { buildCodeFontDecorations, collectCodeFontRanges } from './codeFontDecorations';
import { matchCodeLanguage } from './codeLanguages';

async function markdownState(doc: string) {
  const tsx = matchCodeLanguage('tsx');
  expect(tsx).not.toBeNull();
  await tsx?.load();

  const state = EditorState.create({
    doc,
    extensions: [markdown({ base: markdownLanguage, codeLanguages: matchCodeLanguage })],
  });
  expect(ensureSyntaxTree(state, doc.length)).not.toBeNull();
  return state;
}

function lineStart(state: EditorState, line: number) {
  return state.doc.line(line).from;
}

describe('collectCodeFontRanges', () => {
  test('marks every line of a tsx fence, including fences, blanks, and indented lines', async () => {
    const doc = [
      'Intro paragraph.',
      '',
      '```tsx',
      'const value: string = "hi";',
      '',
      '  const indented = 1;',
      '```',
      '',
      'After.',
    ].join('\n');
    const state = await markdownState(doc);
    const { codeLines } = collectCodeFontRanges(state);

    expect(codeLines).toEqual([3, 4, 5, 6, 7].map((line) => lineStart(state, line)));
    for (const line of [1, 2, 8, 9]) {
      expect(codeLines).not.toContain(lineStart(state, line));
    }
  });

  test('marks lines of an indented code block', async () => {
    const doc = ['Before.', '', '    indented code', '    still code', '', 'After.'].join('\n');
    const state = await markdownState(doc);
    const { codeLines } = collectCodeFontRanges(state);
    const first = state.doc.line(3);
    const second = state.doc.line(4);

    expect(first.text.startsWith('    ')).toBe(true);
    expect(codeLines).toEqual([first.from, second.from]);
    expect(codeLines).not.toContain(lineStart(state, 1));
    expect(codeLines).not.toContain(lineStart(state, 2));
    expect(codeLines).not.toContain(lineStart(state, 5));
    expect(codeLines).not.toContain(lineStart(state, 6));
  });

  test('marks inline code ranges and leaves the paragraph line unmarked', async () => {
    const doc = 'Hello `inline` world and `x`.';
    const state = await markdownState(doc);
    const { codeLines, inlineCode } = collectCodeFontRanges(state);

    expect(codeLines).toEqual([]);
    expect(inlineCode).toEqual([
      { from: doc.indexOf('`inline`'), to: doc.indexOf('`inline`') + '`inline`'.length },
      { from: doc.indexOf('`x`'), to: doc.indexOf('`x`') + '`x`'.length },
    ]);
  });

  test('a partial range still marks the visible lines of a fenced block', async () => {
    const doc = ['Intro.', '', '```tsx', 'const value = 1;', '', '  const indented = 2;', '```', '', 'After `tail`.'].join(
      '\n',
    );
    const state = await markdownState(doc);
    const codeLine = state.doc.line(4);
    const blankLine = state.doc.line(5);
    const indentedLine = state.doc.line(6);
    const partial = collectCodeFontRanges(state, [{ from: codeLine.from + 4, to: indentedLine.to }]);

    expect(partial.codeLines).toEqual([codeLine.from, blankLine.from, indentedLine.from]);
    expect(partial.codeLines).not.toContain(lineStart(state, 1));
    expect(partial.codeLines).not.toContain(lineStart(state, 3));
    expect(partial.codeLines).not.toContain(lineStart(state, 7));
    expect(partial.inlineCode).toEqual([]);

    const tail = collectCodeFontRanges(state, [{ from: doc.indexOf('`tail`'), to: doc.length }]);
    expect(tail.inlineCode).toEqual([{ from: doc.indexOf('`tail`'), to: doc.indexOf('`tail`') + '`tail`'.length }]);
    expect(tail.codeLines).toEqual([]);
  });
});

describe('buildCodeFontDecorations', () => {
  test('builds sorted line and inline decorations', async () => {
    const doc = ['Say `hi` here.', '', '```tsx', 'const n = 1;', '', '  const x = 2;', '```', '', '    block', ''].join('\n');
    const state = await markdownState(doc);
    const { codeLines, inlineCode } = collectCodeFontRanges(state);
    const decorations = buildCodeFontDecorations(state);

    const classes: string[] = [];
    let previous = -1;
    decorations.between(0, doc.length, (from, _to, value) => {
      expect(from).toBeGreaterThanOrEqual(previous);
      previous = from;
      classes.push(String(value.spec.class));
    });

    expect(classes.filter((name) => name === 'cm-velog-code-line')).toHaveLength(codeLines.length);
    expect(classes.filter((name) => name === 'cm-velog-inline-code')).toHaveLength(inlineCode.length);
    expect(decorations.size).toBe(codeLines.length + inlineCode.length);
  });
});
