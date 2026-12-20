import { describe, expect, test } from 'bun:test';
import { optimizeImage, optimizeImagesFromPost } from './optimizeImage';

const origin = 'https://images.velog.io';
const cdn = 'https://velog.velcdn.com';

describe('optimizeImage', () => {
  test('encodes only the final path segment for B2, without resizing', () => {
    expect(optimizeImage(`${origin}/한 글,1.png/한 글,1.png`, 320))
      .toBe(`${cdn}/한 글,1.png/%ED%95%9C%20%EA%B8%80%2C1.png`);
    expect(optimizeImage(`${origin}/a%20b.png`)).toBe(`${cdn}/a%20b.png`);
    expect(optimizeImage('https://media.vlpt.us/a b.png')).toBe('https://media.vlpt.us/a%20b.png');
  });

  test('preserves skipped URLs and missing values', () => {
    for (const value of [null, undefined, '', '/avatar.png', 'blob:local', 'https://example.com/a b',
      `${origin}/a.png?w=3`, `${origin}/a.svg`, 'https://media.vlpt.us/a b.svg']) {
      expect(optimizeImage(value)).toBe(value);
    }
  });

  test('keeps malformed filenames while changing the host', () => {
    expect(optimizeImage(`${origin}/%E0%A4%A`)).toBe(`${cdn}/%E0%A4%A`);
  });
});

describe('optimizeImagesFromPost', () => {
  test('rewrites markdown and quoted HTML sources while preserving attributes', () => {
    const body = `![alt](${origin}/dir/a b.png)
<img alt="a > b" data-src="${origin}/old" src="${origin}/한,1.png">
<img src = '${origin}/%E0%A4%A' />`;
    expect(optimizeImagesFromPost(body)).toBe(`![alt](${cdn}/dir/a%20b.png)
<img alt="a > b" data-src="${origin}/old" src="${cdn}/%ED%95%9C%2C1.png">
<img src = '${cdn}/%E0%A4%A' />`);
  });

  test('leaves links, text, code and non-string input alone', () => {
    const image = `![](${origin}/a.png)`;
    const body = [origin, `[link](${origin}/a.png)`, '`' + image + '`',
      '```md', image, '```', '~~~', `<img src="${origin}/x">`, '~~~'].join('\n');
    expect(optimizeImagesFromPost(body + '\n' + image)).toBe(body + `\n![](${cdn}/a.png)`);
    expect(optimizeImagesFromPost(null)).toBeNull();
    expect(optimizeImagesFromPost(undefined)).toBeUndefined();
    expect(optimizeImagesFromPost(123)).toBe(123);
  });
});
