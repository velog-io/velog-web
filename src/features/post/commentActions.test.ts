import { afterEach, expect, test } from 'bun:test';
import { DEMO_POST } from '@/lib/graphql/demoPost';
import { commentPermissions, editComment, removeComment, updateComment } from './commentActions';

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
  globalThis.fetch = (async (_, init) => {
    const { query, variables } = JSON.parse(String(init?.body));
    expect(variables.id).toBe('reply');
    if (query.includes('editComment')) {
      expect(variables.text).toBe('new');
      return Response.json({ data: { editComment: { id: 'reply', text: 'saved' } } });
    }
    expect(query).toContain('removeComment');
    return Response.json({ data: { removeComment: true } });
  }) as typeof fetch;
  expect(await editComment('post', 'reply', 'new')).toBe('saved');
  await removeComment('post', 'reply');
  globalThis.fetch = (async (_input: RequestInfo | URL) =>
    Response.json({ data: { editComment: null, removeComment: false } })) as typeof fetch;
  await expect(editComment('post', 'reply', 'new')).rejects.toThrow();
  await expect(removeComment('post', 'reply')).rejects.toThrow();
});
