import { expect, test } from 'bun:test';
import { pastedEmbed } from './embed';
import { renderMarkdown } from './renderMarkdown';

const tweet = 'velog_official/status/1238490689752535045';
const sandbox = 'cool-mountain-tffvw?fontsize=14&hidenavigation=1&theme=dark';

test('the original embed examples work in posts and on adjacent preview lines', async () => {
  const lines = ['!youtube[rutC3xoAjo4]', `!twitter[${tweet}]`, `!codesandbox[${sandbox}]`];
  const { html } = await renderMarkdown(lines.join('\n\n'));
  expect(html).toContain('src="https://www.youtube.com/embed/rutC3xoAjo4"');
  expect(html).toContain(`href="https://x.com/${tweet}"`);
  expect(html).toContain('https://codesandbox.io/embed/cool-mountain-tffvw?fontsize=14&amp;hidenavigation=1&amp;theme=dark');
  expect(html).toContain('sandbox="allow-modals allow-forms allow-popups allow-scripts allow-same-origin"');
  const preview = await renderMarkdown(lines.join('\n'), { preview: true });
  expect(preview.html.replace(/ data-source-line="\d+"/g, '')).toBe(html);
  expect(preview.html).toContain('data-source-line="3"');
});

test('X and Twitter support paths, status IDs and full links, with a visible fallback', async () => {
  const { html } = await renderMarkdown(`!twitter[${tweet}]`);
  expect(html).toContain('X에서 게시물 보기');
  expect(html).not.toContain('<script');
  for (const syntax of [
    `!x[${tweet}]`, `!(twitter)[${tweet}]`, `![x](${tweet})`,
    `!x[https://x.com/${tweet}?s=20]`, `!twitter[https://twitter.com/${tweet}]`,
  ]) {
    expect((await renderMarkdown(syntax)).html).toBe(html);
  }
  expect((await renderMarkdown('!x[1238490689752535045]')).html)
    .toContain('https://x.com/i/status/1238490689752535045');
});

test('supports share URLs and keeps CodePen embeds working', async () => {
  const { html } = await renderMarkdown([
    '!youtube[https://youtu.be/rutC3xoAjo4?t=42s]',
    '![youtube](https://www.youtube.com/watch?v=rutC3xoAjo4)',
    '!codesandbox[https://codesandbox.io/s/test-id?module=/src/app.ts]',
    '!(codepen)[author/embed/abc?default-tab=css,result]',
  ].join('\n\n'));
  expect(html).toContain('youtube.com/embed/rutC3xoAjo4?start=42');
  expect(html).toContain('youtube.com/embed/rutC3xoAjo4"');
  expect(html).toContain('codesandbox.io/embed/test-id?module=/src/app.ts');
  expect(html).toContain('codepen.io/author/embed/abc?default-tab=css,result');
});

test('CodePen share links and original paths render the same iframe in posts and previews', async () => {
  const options = '?height=265&theme-id=light&default-tab=css,result';
  const path = 'aaroniker/embed/NWqyego' + options;
  const { html } = await renderMarkdown(`!codepen[${path}]`);
  expect(html).toContain('src="https://codepen.io/aaroniker/embed/NWqyego?height=265&amp;theme-id=light&amp;default-tab=css,result"');
  expect(html).toContain('href="https://codepen.io/aaroniker/pen/NWqyego"');
  expect(html).toContain('rel="noopener noreferrer"');
  for (const value of [
    'https://codepen.io/aaroniker/pen/NWqyego' + options,
    'https://codepen.io/' + path,
    'aaroniker/pen/NWqyego' + options,
  ]) {
    const markdown = `!codepen[${value}]`;
    expect((await renderMarkdown(markdown)).html).toBe(html);
    const preview = await renderMarkdown(markdown, { preview: true });
    expect(preview.html.replace(' data-source-line="1"', '')).toBe(html);
  }
});

test('CodePen paste extracts only the Pen from a single iframe with fallback links', () => {
  const snippet = `<iframe height="300" scrolling="no" title="Example"
    src="https://codepen.io/aaroniker/embed/NWqyego?theme-id=dark&amp;default-tab=css%2Cresult"
    loading="lazy" allowfullscreen="true">
    See the Pen <a href="https://codepen.io/aaroniker/pen/NWqyego">Example</a>
    on <a href="https://codepen.io">CodePen</a>.
  </iframe>`;
  expect(pastedEmbed(snippet)).toBe('!codepen[aaroniker/embed/NWqyego?theme-id=dark&default-tab=css%2Cresult]');
  expect(pastedEmbed('<iframe src="https://codepen.io/author/embed/preview/abc"></iframe>'))
    .toBe('!codepen[author/embed/preview/abc]');
  expect(pastedEmbed(snippet + snippet)).toBeNull();
  expect(pastedEmbed(snippet.replace('codepen.io', 'codepen.io.example.org'))).toBeNull();
  expect(pastedEmbed(snippet.replace('/embed/', '/settings/'))).toBeNull();
});

test('leaves examples, ordinary images and invalid embed targets alone', async () => {
  const { html } = await renderMarkdown([
    '```\n!youtube[rutC3xoAjo4]\n```',
    '`!x[123]`',
    '본문 !youtube[video]',
    '\\!youtube[video]',
    '![youtube](https://example.org/cover.png)',
    '![x](image.png)',
    '!x[https://x.com.example.org/velog/status/123]',
    '!twitter[author/status/no-id]',
    '!codesandbox[../other]',
    '!youtube[foo" onload="alert(1)]',
    '!youtube[https://www.youtube.com@evil.example/embed/id]',
  ].join('\n\n'));
  expect(html).not.toContain('<iframe');
  expect(html).not.toContain('twitter-wrapper');
  expect(html).toContain('src="https://example.org/cover.png"');
  expect(html).toContain('src="image.png"');
});

test('only extracts supported embed codes from pasted share HTML', () => {
  expect(pastedEmbed('<iframe width="560" src="https://www.youtube.com/embed/rutC3xoAjo4" allowfullscreen></iframe>'))
    .toBe('!youtube[rutC3xoAjo4]');
  expect(pastedEmbed(`<iframe\n src="https://codesandbox.io/embed/${sandbox.replaceAll('&', '&amp;')}"></iframe>`))
    .toBe(`!codesandbox[${sandbox}]`);
  expect(pastedEmbed(`<blockquote class="twitter-tweet"><p>hello</p><a href="https://x.com/${tweet}?s=20">date</a></blockquote>
    <script async src="https://platform.twitter.com/widgets.js" charset="utf-8"></script>`))
    .toBe(`!twitter[${tweet}]`);
  expect(pastedEmbed('<iframe src="https://example.com/embed/abc"></iframe>')).toBeNull();
  expect(pastedEmbed('https://youtu.be/rutC3xoAjo4')).toBeNull();
});
