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

export function loadDraft(postId?: string | null): WriteDraft | null {
  if (typeof localStorage === 'undefined') return null;
  const keyed = postId ? readDraft(`${STORAGE_KEY}:${postId}`) : null;
  if (keyed) return keyed;
  const latest = readDraft(STORAGE_KEY);
  if (!latest) return null;
  if (postId && latest.id !== postId) return null;
  return latest;
}

export function saveDraft(draft: WriteDraft): void {
  if (typeof localStorage === 'undefined') return;
  const payload = JSON.stringify({ ...draft, updatedAt: new Date().toISOString() });
  try {
    localStorage.setItem(STORAGE_KEY, payload);
    if (draft.id) localStorage.setItem(`${STORAGE_KEY}:${draft.id}`, payload);
  } catch {
    // Ignore quota and private-mode failures. The editor still keeps the in-memory draft.
  }
}

export function clearDraft(postId?: string | null): void {
  if (typeof localStorage === 'undefined') return;
  localStorage.removeItem(STORAGE_KEY);
  if (postId) localStorage.removeItem(`${STORAGE_KEY}:${postId}`);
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
