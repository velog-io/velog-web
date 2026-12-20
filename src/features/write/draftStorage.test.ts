import { expect, test } from 'bun:test';
import { clearDraft, draftKey, loadDraft, recoverDraft, saveDraft, type WriteDraft } from './draftStorage';

test('drafts isolate accounts, new posts, edits and mismatched stored IDs', () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const values = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (key: string) => values.get(key),
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  } });
  try {
    const draft: WriteDraft = {
      id: 'post', title: 'private', body: 'content', tags: [], thumbnail: null, description: '',
      isPrivate: true, urlSlug: '', seriesId: null, seriesName: null, updatedAt: '',
    };
    saveDraft('alice', draft);
    expect(loadDraft('bob', 'post')).toBeNull();
    expect(loadDraft(null, 'post')).toBeNull();
    expect(loadDraft('alice', null)).toBeNull();
    values.set(draftKey('alice', null), JSON.stringify(draft));
    expect(loadDraft('alice', null)).toBeNull();
    saveDraft('alice', { ...draft, id: null, title: 'new' });
    expect(loadDraft('alice', 'post')?.title).toBe('private');
    clearDraft('alice', 'post');
    expect(loadDraft('alice', null)?.title).toBe('new');
    expect(loadDraft('alice', 'post')).toBeNull();

    saveDraft('alice', { ...draft, title: '  ' });
    expect(loadDraft('alice', 'post')?.title).toBe('빈 제목');
    clearDraft('alice', 'post', draft);
    expect(loadDraft('alice', 'post')?.body).toBe(draft.body);
    clearDraft('alice', 'post', { ...draft, title: '  ' });
    expect(loadDraft('alice', 'post')).toBeNull();
  } finally {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  }
});

const published: WriteDraft = {
  id: 'post', title: 'original', body: 'published', tags: ['one'], thumbnail: 'thumbnail',
  description: 'description', isPrivate: true, urlSlug: 'original', seriesId: 'id', seriesName: 'series',
  updatedAt: '2026-01-01T10:00:00Z',
};
const history = { title: 'edit', body: 'draft', created_at: '2026-01-01T11:00:00Z' };

test('only offer a newer, changed history and keep the published settings', () => {
  expect(recoverDraft(published, null, history)).toEqual({
    ...published, title: history.title, body: history.body, updatedAt: history.created_at,
  });
  expect(recoverDraft(published, null, { ...history, created_at: published.updatedAt })).toBeNull();
  expect(recoverDraft(published, null, { ...history, created_at: 'invalid' })).toBeNull();
  expect(recoverDraft(published, null, { ...history, title: published.title, body: published.body })).toBeNull();
});

test('compare local and server revisions and retain local settings for the same text', () => {
  const local = { ...published, title: 'local', tags: ['two'], seriesId: null, updatedAt: '2026-01-01T10:59:59Z' };
  expect(recoverDraft(published, local, history)?.title).toBe(history.title);
  expect(recoverDraft(published, local, null)).toEqual(local);
  const newer = { ...local, updatedAt: '2026-01-01T11:00:01Z' };
  expect(recoverDraft(published, newer, history)).toEqual(newer);
  const matching = { ...local, title: history.title, body: history.body };
  expect(recoverDraft(published, matching, history)).toEqual(matching);
  expect(recoverDraft(published, { ...local, updatedAt: published.updatedAt }, null)).toBeNull();
  expect(recoverDraft(published, { ...published, updatedAt: history.created_at }, null)).toBeNull();
});

test('unavailable browser storage does not claim success or interrupt publish cleanup', () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true, get() { throw new Error('storage disabled'); },
  });
  try {
    expect(saveDraft('alice', published)).toBe(false);
    expect(loadDraft('alice', 'post')).toBeNull();
    expect(() => clearDraft('alice', 'post')).not.toThrow();
  } finally {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  }
});

test('unsaved new posts are recoverable only from the matching new-post slot', () => {
  const blank = { ...published, id: null, title: '', body: '' };
  const local = { ...blank, title: '빈 제목', body: 'offline' };
  expect(recoverDraft(blank, local, null)).toEqual(local);
  expect(recoverDraft(blank, blank, null)).toBeNull();
  expect(recoverDraft(blank, published, history)).toBeNull();
  expect(recoverDraft(published, local, null)).toBeNull();
});
