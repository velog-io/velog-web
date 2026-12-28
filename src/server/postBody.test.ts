import { expect, test } from 'bun:test';
import { DEMO_POST } from '@/lib/graphql/demoPost';
import { createPostRenderer } from './postBody';

const post = { ...DEMO_POST, body: 'before' };
const render = async (html: string) => ({ html, headings: [] });

test('readers reuse public Markdown only while the exact source still matches', async () => {
  const page = createPostRenderer(render);
  const first = await page(post, null);
  expect(await page(post, 'reader')).toBe(first);
  expect((await page({ ...post, body: 'edited' }, 'reader')).html).toBe('edited');
  expect((await page({ ...post, body: 'newest' }, post.user.id)).html).toBe('newest');
});

test('writer trust changes invalidate link attributes even when the post body is unchanged', async () => {
  const page = createPostRenderer();
  const body = [
    '[external](https://example.org) [internal](/posts)',
    '<a href="//example.org" rel="noopener noreferrer NOFOLLOW ugc">raw</a>',
    '<a name="section"></a>',
  ].join('\n\n');
  const trusted = { ...post, body, user: { ...post.user, is_trusted_writer: true } };
  const untrusted = { ...trusted, user: { ...trusted.user, is_trusted_writer: false } };
  const first = await page(trusted, null);
  expect(first.html).not.toContain('rel="ugc nofollow');
  for (const viewer of [null, 'reader', post.user.id, undefined]) {
    const { html } = await page(untrusted, viewer);
    expect(html).toContain('href="https://example.org" rel="ugc nofollow"');
    expect(html).toContain('href="/posts" rel="ugc nofollow"');
    expect(html).toContain('rel="ugc nofollow noopener noreferrer"');
    expect(html).toContain('<a name="section"></a>');
  }
  await page(untrusted, null);
  expect((await page(trusted, null)).html).toBe(first.html);
});

test('authors, unknown sessions, drafts and private posts skip shared Markdown', async () => {
  const page = createPostRenderer(render);
  const first = await page(post, 'reader');
  expect(await page(post, undefined)).not.toBe(first);
  expect(await page(post, post.user.id)).not.toBe(first);
  for (const article of [{ ...post, is_temp: true }, { ...post, is_private: true }]) {
    const result = await page(article, 'reader');
    expect(await page(article, 'reader')).not.toBe(result);
    expect(await page(post, 'reader')).not.toBe(result);
  }
});

test('oversized Markdown results are not retained', async () => {
  const page = createPostRenderer(render, 1);
  expect(await page(post, null)).not.toBe(await page(post, null));
});

test('rendered post images use the CDN while links and markdown source stay intact', async () => {
  const url = 'https://images.velog.io/path/a.png';
  const body = `![cover](${url}) [link](${url}) ![reference][photo]\n\n[photo]: https://images.velog.io/ref.png\n\n<img src="https://images.velog.io/b c.png">`;
  const article = { ...post, body };
  const { html } = await createPostRenderer()(article, null);
  expect(html).toContain('src="https://velog.velcdn.com/path/a.png"');
  expect(html).toContain('src="https://velog.velcdn.com/b%20c.png"');
  expect(html).toContain('src="https://velog.velcdn.com/ref.png"');
  expect(html).toContain(`href="${url}"`);
  expect(article.body).toBe(body);
});
