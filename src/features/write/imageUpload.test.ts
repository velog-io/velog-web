import { expect, test } from 'bun:test';
import { insertImage } from './editorCommands';
import { imagesUnresolved, pastedImageEdit } from './imageUpload';

test('replaces a pasted placeholder and removes it when upload fails', () => {
  const markdown = '앞\n![image](blob:preview)\n뒤';
  expect(pastedImageEdit(markdown, 'blob:preview', 'https://cdn.example/a.png')).toEqual({
    from: markdown.indexOf('blob:preview'),
    to: markdown.indexOf('blob:preview') + 'blob:preview'.length,
    insert: 'https://cdn.example/a.png',
  });
  expect(pastedImageEdit(markdown, 'blob:preview', null)?.insert).toBe('');
  expect(pastedImageEdit(markdown, 'blob:missing', null)).toBeNull();
});

test('replaces only the selected image URL and preserves its current alt text', () => {
  const { text } = insertImage('my alt', { from: 0, to: 6 }, 'blob:one');
  const markdown = '![other](blob:one-more)' + text;
  const edit = pastedImageEdit(markdown, 'blob:one', 'https://cdn/photo.png')!;
  expect(markdown.slice(0, edit.from) + edit.insert + markdown.slice(edit.to))
    .toBe('![other](blob:one-more)![my alt](https://cdn/photo.png)');
});

test('failed uploads restore selected text and preserve edits made during upload', () => {
  const selected = '내가 쓴 [링크](url)';
  const { text } = insertImage(selected, { from: 0, to: selected.length }, 'blob:temp', 'image');
  const restore = (markdown: string) => {
    const edit = pastedImageEdit(markdown, 'blob:temp', null, selected)!;
    return markdown.slice(0, edit.from) + edit.insert + markdown.slice(edit.to);
  };
  expect(restore('앞' + text + '뒤')).toBe('앞' + selected + '뒤');
  expect(restore('![수정한 문구](blob:temp)')).toBe('![수정한 문구]()');
});

test('prevents persistence during upload or while a blob URL remains', () => {
  expect(imagesUnresolved(1, '', null)).toBe(true);
  expect(imagesUnresolved(0, '![alt](blob:test)', null)).toBe(true);
  expect(imagesUnresolved(0, '', 'blob:preview')).toBe(true);
  expect(imagesUnresolved(0, '![alt](https://cdn/photo.png)', null)).toBe(false);
});
