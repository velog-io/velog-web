import { describe, expect, test } from 'bun:test';
import { ensureSyntaxTree } from '@codemirror/language';
import { EditorState } from '@codemirror/state';
import { NodeProp } from '@lezer/common';
import { markdownEditing, matchCodeLanguage } from './codeLanguages';

describe('matchCodeLanguage', () => {
  test('resolves fence names, aliases, and extensions', () => {
    expect(matchCodeLanguage('tsx')?.name).toBe('TSX');
    expect(matchCodeLanguage('ts')?.name).toBe('TypeScript');
    expect(matchCodeLanguage('js')?.name).toBe('JavaScript');
    expect(matchCodeLanguage('jsx')?.name).toBe('JSX');
    expect(matchCodeLanguage('json')?.name).toBe('JSON');
    expect(matchCodeLanguage('css')?.name).toBe('CSS');
    expect(matchCodeLanguage('html')?.name).toBe('HTML');
    expect(matchCodeLanguage('python')?.name).toBe('Python');
    expect(matchCodeLanguage('py')?.name).toBe('Python');
    expect(matchCodeLanguage('bash')?.name).toBe('Shell');
    expect(matchCodeLanguage('sh')?.name).toBe('Shell');
    expect(matchCodeLanguage('sql')?.name).toBe('SQL');
    expect(matchCodeLanguage('go')?.name).toBe('Go');
    expect(matchCodeLanguage('rust')?.name).toBe('Rust');
    expect(matchCodeLanguage('rs')?.name).toBe('Rust');
    expect(matchCodeLanguage('java')?.name).toBe('Java');
    expect(matchCodeLanguage('yaml')?.name).toBe('YAML');
    expect(matchCodeLanguage('yml')?.name).toBe('YAML');
  });

  test('ignores a trailing info string and unknown languages', () => {
    expect(matchCodeLanguage('tsx title')?.name).toBe('TSX');
    expect(matchCodeLanguage('')).toBeNull();
    expect(matchCodeLanguage('not-a-language')).toBeNull();
  });
});

describe('fenced code parsing', () => {
  test('aligns typed closing braces with the enclosing TypeScript block only', async () => {
    await matchCodeLanguage('typescript')!.load();
    function close(lines: string[], userEvent = 'input.type') {
      const doc = lines.join('\n');
      const anchor = doc.indexOf('|');
      const state = EditorState.create({
        doc: doc.replace('|', ''),
        selection: { anchor },
        extensions: markdownEditing(),
      });
      const result = state.update({ ...state.replaceSelection('}'), userEvent }).state;
      return result.doc.lineAt(result.selection.main.head).text;
    }
    const example = ['```typescript', 'function a() {', '  asdfs', '  |', '```'];
    expect(close(example)).toBe('}');
    expect(close(['```ts', 'function a() {', '  if (x) {', '    run()', '    |', '```'])).toBe('  }');
    expect(close(example, 'input.paste')).toBe('  }');
    expect(close(['Markdown', '  |'])).toBe('  }');
  });

  test('mounts language parsers inside fences', async () => {
    const tsx = matchCodeLanguage('tsx');
    const python = matchCodeLanguage('py');
    expect(tsx).not.toBeNull();
    expect(python).not.toBeNull();
    await tsx?.load();
    await python?.load();

    const doc = '```py\nprint(1)\n```\n\n```tsx\nconst value: string = "hi";\n```\n';
    const state = EditorState.create({
      doc,
      extensions: markdownEditing(),
    });
    const tree = ensureSyntaxTree(state, doc.length);
    expect(tree).not.toBeNull();

    const mounted: string[] = [];
    const cursor = tree!.cursor();
    do {
      const inner = cursor.tree?.prop(NodeProp.mounted);
      if (inner) mounted.push(inner.tree.toString());
    } while (cursor.next());

    expect(mounted.some((source) => source.includes('CallExpression'))).toBe(true);
    expect(mounted.some((source) => source.includes('VariableDeclaration'))).toBe(true);
    expect(mounted.some((source) => source.includes('TypeName'))).toBe(true);
  });
});
