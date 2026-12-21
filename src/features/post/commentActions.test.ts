import { afterEach, expect, test } from 'bun:test';
import { DEMO_POST } from '@/lib/graphql/demoPost';
import { commentPermissions, editComment, getReplies, removeComment, updateComment, writeComment } from './commentActions';

const parent = DEMO_POST.comments[0];
const author = DEMO_POST.user.id;
const viewer = parent.user!.id;
const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
});

test('comment authors can edit or remove, post authors can moderate, others cannot', () => {
  expect(commentPermissions(parent, viewer, author)).toEqual({ edit: true, remove: true });
  expect(commentPermissions(parent, author, author)).toEqual({ edit: false, remove: true });
  for (const guest of [undefined, 'reader']) {
    expect(commentPermissions(parent, guest, author)).toEqual({ edit: false, remove: false });
  }
  expect(commentPermissions({ ...parent, deleted: true }, viewer, author))
    .toEqual({ edit: false, remove: false });
});

test('editing and deleting nested replies preserves siblings and removes empty deleted parents', () => {
  const [first, second] = parent.replies!;
  const items = [{ ...parent, replies: [{ ...first, replies: [{ ...first, id: 'nested' }], replies_count: 1 }, second] }];
  const edited = updateComment(items, 'nested', 'updated');
  expect(edited[0].replies![0].replies![0].text).toBe('updated');
  const deleted = updateComment(edited, first.id, null);
  expect(deleted[0].replies![0]).toMatchObject({ user: null, deleted: true, text: null });
  const pruned = updateComment(deleted, 'nested', null);
  expect(pruned[0].replies).toEqual([second]);
  expect(pruned[0].replies_count).toBe(1);
  expect(items[0].replies).toHaveLength(2);
  expect(updateComment(updateComment(pruned, parent.id, null), second.id, null)).toEqual([]);
});

test('comment mutations use server results and reject unsuccessful responses', async () => {
  globalThis.fetch = (async (url, init) => {
    expect(String(url)).toBe('https://v3.velog.io/api/comments/v3/reply');
    if (init?.method === 'PATCH') {
      expect(JSON.parse(String(init.body))).toEqual({ text: 'new' });
      return Response.json({ id: 'reply', text: 'saved' });
    }
    expect(init?.method).toBe('DELETE');
    expect(init?.body).toBeUndefined();
    return new Response(null, { status: 204 });
  }) as typeof fetch;
  expect(await editComment('post', 'reply', 'new')).toBe('saved');
  await removeComment('post', 'reply');
  globalThis.fetch = (async (_input: RequestInfo | URL) =>
    Response.json({ message: 'Forbidden' }, { status: 403 })) as typeof fetch;
  await expect(editComment('post', 'reply', 'new')).rejects.toThrow();
  await expect(removeComment('post', 'reply')).rejects.toThrow();
});

test('loads the reply array directly from the parent comment URL', async () => {
  globalThis.fetch = (async (url, init) => {
    expect(String(url)).toBe('https://v3.velog.io/api/comments/v3/parent/replies');
    expect(init?.method).toBe('GET');
    return Response.json(parent.replies);
  }) as typeof fetch;
  expect(await getReplies('parent')).toEqual(parent.replies!);
});

test('a missing parent keeps its ID for replies until the last reply is removed', async () => {
  const replies = parent.replies!.map(reply => ({ ...reply, level: 2 }));
  const missing = {
    ...parent, id: 'missing', user: null, text: null, deleted: true, level: 1,
    replies_count: replies.length, replies,
  };
  globalThis.fetch = (async (url, init) => {
    expect(String(url)).toBe('https://v3.velog.io/api/comments/v3');
    expect(JSON.parse(String(init?.body))).toEqual({ post_id: 'post', text: 'reply', comment_id: missing.id });
    return Response.json({ message: 'Not found' }, { status: 404 });
  }) as typeof fetch;
  const remaining = updateComment([missing], replies[0].id, null);
  expect(remaining[0].replies_count).toBe(1);
  expect(updateComment(remaining, replies[1].id, null)).toEqual([]);
  await expect(writeComment('post', 'reply', missing.id)).rejects.toMatchObject({ status: 404 });
});
