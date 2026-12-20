import type { PostHistory } from './writeApi';

const STORAGE_KEY = 'velog.write.draft';
export const EMPTY_TITLE = '빈 제목';

export type WriteDraft = {
  id: string | null;
  title: string;
  body: string;
  tags: string[];
  thumbnail: string | null;
  description: string;
  isPrivate: boolean;
  urlSlug: string;
  seriesId: string | null;
  seriesName: string | null;
  updatedAt: string;
};

export function sameText(a: Pick<WriteDraft, 'title' | 'body'>, b: Pick<WriteDraft, 'title' | 'body'>) {
  return a.title === b.title && a.body === b.body;
}

export function sameSettings(a: WriteDraft, b: WriteDraft) {
  return a.thumbnail === b.thumbnail &&
    a.description === b.description && a.isPrivate === b.isPrivate && a.urlSlug === b.urlSlug &&
    a.seriesId === b.seriesId && a.tags.length === b.tags.length &&
    a.tags.every((tag, index) => tag === b.tags[index]);
}

export function sameDraft(a: WriteDraft, b: WriteDraft) {
  return a.id === b.id && sameText(a, b) && sameSettings(a, b);
}

export function titledDraft(draft: WriteDraft) {
  return draft.title.trim() ? draft : { ...draft, title: EMPTY_TITLE };
}

export function recoverDraft(base: WriteDraft, local: WriteDraft | null, history: PostHistory | null) {
  if (local?.id !== base.id) local = null;
  if (!base.id) return local && !sameDraft(local, base) ? local : null;
  const publishedAt = Date.parse(base.updatedAt);
  const recent = history && Date.parse(history.created_at) > publishedAt ? history : null;
  // History only contains text. Keep local publish settings for the same revision.
  if (local && Date.parse(local.updatedAt) > publishedAt &&
      (!recent || Date.parse(local.updatedAt) >= Date.parse(recent.created_at) ||
        (sameText(local, recent) && !sameSettings(local, base)))) {
    return sameDraft(local, base) ? null : local;
  }
  if (!recent || sameText(recent, base)) return null;
  return { ...base, title: recent.title, body: recent.body, updatedAt: recent.created_at };
}

export function draftKey(userId: string | null, postId: string | null): string {
  const owner = userId ? 'user:' + encodeURIComponent(userId) : 'anonymous';
  return `${STORAGE_KEY}:${owner}:${postId ? 'post:' + encodeURIComponent(postId) : 'new'}`;
}

export function loadDraft(userId: string | null, postId: string | null): WriteDraft | null {
  const draft = readDraft(draftKey(userId, postId));
  return draft?.id === postId ? draft : null;
}

export function saveDraft(userId: string | null, draft: WriteDraft): boolean {
  try {
    const payload = JSON.stringify({ ...titledDraft(draft), updatedAt: new Date().toISOString() });
    localStorage.setItem(draftKey(userId, draft.id), payload);
    return true;
  } catch {
    return false;
  }
}

export function clearDraft(userId: string | null, postId: string | null, expected?: WriteDraft): void {
  try {
    // Another tab or a newer edit may have replaced this backup during the request.
    if (expected) {
      const stored = loadDraft(userId, postId);
      if (!stored || !sameDraft(stored, titledDraft(expected))) return;
    }
    localStorage.removeItem(draftKey(userId, postId));
  } catch {
    // Storage may be disabled even after a successful publish.
  }
}

function readDraft(key: string): WriteDraft | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const draft = parsed as Partial<WriteDraft>;
    if (typeof draft.title !== 'string' || typeof draft.body !== 'string') return null;
    return {
      id: typeof draft.id === 'string' ? draft.id : null,
      title: draft.title,
      body: draft.body,
      tags: Array.isArray(draft.tags) ? draft.tags.filter((tag) => typeof tag === 'string') : [],
      thumbnail: typeof draft.thumbnail === 'string' ? draft.thumbnail : null,
      description: typeof draft.description === 'string' ? draft.description : '',
      isPrivate: Boolean(draft.isPrivate),
      urlSlug: typeof draft.urlSlug === 'string' ? draft.urlSlug : '',
      seriesId: typeof draft.seriesId === 'string' ? draft.seriesId : null,
      seriesName: typeof draft.seriesName === 'string' ? draft.seriesName : null,
      updatedAt: typeof draft.updatedAt === 'string' ? draft.updatedAt : '',
    };
  } catch {
    return null;
  }
}
