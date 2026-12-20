import { expect, test } from 'bun:test';
import { clearDraft, draftKey, loadDraft, saveDraft, type WriteDraft } from './draftStorage';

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
  } finally {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  }
});
