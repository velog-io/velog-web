import { describe, expect, test } from 'bun:test';
import {
  applyMarkdownCommand,
  insertImage,
  insertLink,
  toggleBlockquote,
  toggleBold,
  toggleCodeBlock,
  toggleHeading,
  toggleItalic,
  toggleStrike,
} from './editorCommands';

const caret = (index: number) => ({ from: index, to: index });

describe('toggleHeading', () => {
  test('adds H1 through H4 on the current line', () => {
    expect(toggleHeading('안녕하세요', caret(0), 1).text).toBe('# 안녕하세요');
    expect(toggleHeading('안녕하세요', caret(2), 2).text).toBe('## 안녕하세요');
    expect(toggleHeading('안녕하세요', caret(5), 3).text).toBe('### 안녕하세요');
    expect(toggleHeading('안녕하세요', caret(5), 4).text).toBe('#### 안녕하세요');
  });

  test('toggles the same level off and swaps a different level', () => {
    const added = toggleHeading('본문', caret(1), 2);
    expect(added.text).toBe('## 본문');
    expect(toggleHeading(added.text, added.selection, 2).text).toBe('본문');
    expect(toggleHeading('## 본문', caret(4), 4).text).toBe('#### 본문');
  });

  test('changes only the line that holds the cursor', () => {
    expect(toggleHeading('첫째\n둘째', caret(4), 1)).toEqual({
      text: '첫째\n# 둘째',
      selection: caret(6),
    });
  });

  test('prefixes an empty line', () => {
    expect(toggleHeading('', caret(0), 1)).toEqual({
      text: '# ',
      selection: caret(2),
    });
  });
});

describe('inline wraps', () => {
  test('wraps a selection in bold, italic, and strike markers', () => {
    expect(toggleBold('hello', { from: 1, to: 4 })).toEqual({
      text: 'h**ell**o',
      selection: { from: 3, to: 6 },
    });
    expect(toggleItalic('hello', { from: 1, to: 4 })).toEqual({
      text: 'h_ell_o',
      selection: { from: 2, to: 5 },
    });
    expect(toggleStrike('hello', { from: 1, to: 4 })).toEqual({
      text: 'h~~ell~~o',
      selection: { from: 3, to: 6 },
    });
  });

  test('inserts a selected placeholder when the caret is empty', () => {
    expect(toggleBold('a', caret(1))).toEqual({
      text: 'a**텍스트**',
      selection: { from: 3, to: 6 },
    });
    expect(toggleItalic('', caret(0)).text).toBe('_텍스트_');
    expect(toggleStrike('', caret(0)).text).toBe('~~텍스트~~');
  });

  test('unwraps a selected marker pair and a surrounded selection', () => {
    expect(toggleBold('**본문**', { from: 0, to: 6 }).text).toBe('본문');
    expect(toggleItalic('_본문_', { from: 1, to: 3 }).text).toBe('본문');
    expect(toggleStrike('전~~후~~끝', { from: 3, to: 4 }).text).toBe('전후끝');
  });

  test('does not treat bold markers as italic', () => {
    expect(toggleItalic('**본문**', { from: 2, to: 4 }).text).toBe('**_본문_**');
  });

  test('toggles a placeholder off on the second pass', () => {
    const once = toggleBold('', caret(0));
    expect(toggleBold(once.text, once.selection).text).toBe('텍스트');
  });
});

describe('toggleBlockquote', () => {
  test('prefixes the current line and removes an existing quote', () => {
    const quoted = toggleBlockquote('문장', caret(1));
    expect(quoted.text).toBe('> 문장');
    expect(toggleBlockquote(quoted.text, { from: 0, to: quoted.text.length }).text).toBe('문장');
  });

  test('quotes every line in a multi-line selection', () => {
    expect(toggleBlockquote('가\n나', { from: 0, to: 3 }).text).toBe('> 가\n> 나');
  });
});

describe('toggleCodeBlock', () => {
  test('inserts a fenced placeholder and selects the inner text', () => {
    expect(toggleCodeBlock('', caret(0))).toEqual({
      text: '```\n코드를 입력하세요\n```',
      selection: { from: 4, to: 13 },
    });
  });

  test('wraps the selection and unwraps a fenced selection', () => {
    const wrapped = toggleCodeBlock('const n = 1;', { from: 0, to: 12 });
    expect(wrapped.text).toBe('```\nconst n = 1;\n```');
    expect(toggleCodeBlock(wrapped.text, { from: 0, to: wrapped.text.length }).text).toBe('const n = 1;');
  });

  test('unwraps when the caret selection is the inner code', () => {
    const text = '```\nconst n = 1;\n```';
    expect(toggleCodeBlock(text, { from: 4, to: 16 }).text).toBe('const n = 1;');
  });
});

describe('insertLink and insertImage', () => {
  test('uses the selection as the link label', () => {
    expect(insertLink('벨로그', { from: 0, to: 3 }, 'https://velog.io')).toEqual({
      text: '[벨로그](https://velog.io)',
      selection: caret(23),
    });
  });

  test('inserts a placeholder label when nothing is selected', () => {
    expect(insertLink('', caret(0), 'https://velog.io')).toEqual({
      text: '[링크텍스트](https://velog.io)',
      selection: { from: 1, to: 6 },
    });
  });

  test('inserts an empty image or an alt label', () => {
    expect(insertImage('x', caret(1), 'https://cdn.example/a.png').text).toBe(
      'x![](https://cdn.example/a.png)',
    );
    expect(insertImage('', caret(0), 'blob:preview', 'image').text).toBe('![image](blob:preview)');
  });
});

describe('applyMarkdownCommand', () => {
  test('dispatches heading, link, and image commands', () => {
    expect(applyMarkdownCommand('제목', caret(0), { type: 'heading', level: 1 }).text).toBe('# 제목');
    expect(
      applyMarkdownCommand('문서', { from: 0, to: 2 }, { type: 'link', url: 'https://velog.io' }).text,
    ).toBe('[문서](https://velog.io)');
    expect(
      applyMarkdownCommand('', caret(0), { type: 'image', url: 'https://img', alt: 'image' }).text,
    ).toBe('![image](https://img)');
  });
});
