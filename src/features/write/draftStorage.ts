const STORAGE_KEY = 'velog.write.draft';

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

export function draftKey(userId: string | null, postId: string | null): string {
  const owner = userId ? 'user:' + encodeURIComponent(userId) : 'anonymous';
  return `${STORAGE_KEY}:${owner}:${postId ? 'post:' + encodeURIComponent(postId) : 'new'}`;
}

export function loadDraft(userId: string | null, postId: string | null): WriteDraft | null {
  if (typeof localStorage === 'undefined') return null;
  const draft = readDraft(draftKey(userId, postId));
  return draft?.id === postId ? draft : null;
}

export function saveDraft(userId: string | null, draft: WriteDraft): void {
  if (typeof localStorage === 'undefined') return;
  const payload = JSON.stringify({ ...draft, updatedAt: new Date().toISOString() });
  try {
    localStorage.setItem(draftKey(userId, draft.id), payload);
  } catch {
    // Ignore quota and private-mode failures. The editor still keeps the in-memory draft.
  }
}

export function clearDraft(userId: string | null, postId: string | null): void {
  if (typeof localStorage === 'undefined') return;
  localStorage.removeItem(draftKey(userId, postId));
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
