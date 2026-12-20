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
