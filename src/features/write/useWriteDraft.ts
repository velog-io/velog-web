import { challengePending } from '@/lib/api/challenge';
import { useCallback, useEffect, useRef, useState } from 'react';
import { slugify } from '@/lib/utils/slugify';
import {
  clearDraft, loadDraft, recoverDraft, sameDraft, sameSettings, sameText, saveDraft, titledDraft, type WriteDraft,
} from './draftStorage';
import { savePost, savePostHistory, type WriteLoaderData } from './writeApi';

type DraftOptions = {
  initial: WriteLoaderData;
  draft: WriteDraft;
  blocked: boolean;
  publishing: boolean;
  publishOpen: boolean;
  onRestore: (draft: WriteDraft) => void;
  onCreated: (id: string) => void;
  showNotice: (message: string, options?: { error?: boolean; duration?: number }) => void;
};

export const uploadNotice = '이미지 업로드가 끝난 후 다시 시도해주세요.';

export function useWriteDraft({
  initial, draft, blocked, publishing, publishOpen, onRestore, onCreated, showNotice,
}: DraftOptions) {
  const owner = initial.user?.id ?? null;
  const published = initial.post && !initial.post.is_temp ? initial.post : null;
  const offline = Boolean(initial.postId && !initial.post);
  const [restored, setRestored] = useState(false);
  const [base] = useState(draft);
  const [ready, setReady] = useState(false);
  const [recovery, setRecovery] = useState<{ draft: WriteDraft; local: boolean } | null>(null);
  const [saving, setSaving] = useState(false);
  const inFlight = useRef(false);
  const finished = useRef(false);
  const mounted = useRef(false);
  const lastLocal = useRef(base);
  const lastRemote = useRef(base);
  const pending = useRef<WriteDraft | null>(null);
  const lastAttempt = useRef(base);
  const overThreshold = useRef(base.body.length > 100);

  useEffect(() => {
    if (offline && !owner) return;
    const local = loadDraft(owner, base.id);
    const candidate = offline ? local : recoverDraft(base, local, initial.history);
    if (candidate) setRecovery({ draft: candidate, local: candidate === local });
    setReady(true);
  }, [base, owner, initial, offline]);

  function restore() {
    if (!recovery) return;
    const candidate = recovery.draft;
    // Previewing or restoring a backup must never silently replace a server draft.
    lastLocal.current = candidate;
    lastAttempt.current = candidate;
    overThreshold.current = candidate.body.length > 100;
    if (published && initial.history && sameText(candidate, initial.history)) {
      lastRemote.current = candidate;
    }
    onRestore(candidate);
    setRestored(true);
    setRecovery(null);
  }

  const flush = useCallback(() => {
    const next = pending.current;
    if (!next || finished.current) return;
    if (saveDraft(owner, next)) {
      lastLocal.current = next;
      pending.current = null;
    } else if (mounted.current) {
      showNotice('이 기기에 임시저장하지 못했습니다.', { error: true });
    }
  }, [owner, showNotice]);

  useEffect(() => {
    mounted.current = true;
    window.addEventListener('pagehide', flush);
    return () => {
      mounted.current = false;
      window.removeEventListener('pagehide', flush);
      flush();
    };
  }, [flush]);

  useEffect(() => {
    if (!ready || recovery || blocked) return;
    const empty = !draft.title.trim() && !draft.body.trim();
    pending.current = empty || sameDraft(draft, lastLocal.current) ? null : draft;
    if (!pending.current) return;
    const timer = window.setTimeout(flush, 800);
    return () => window.clearTimeout(timer);
  }, [ready, recovery, blocked, draft, flush]);

  const tempSave = useCallback(async (automatic = false) => {
    if (!ready || recovery || publishing || finished.current || inFlight.current || challengePending()) return;
    if (blocked) return showNotice(uploadNotice, { error: true });
    if (automatic && sameDraft(draft, lastAttempt.current)) return;
    if (!draft.title.trim() && !draft.body.trim()) {
      if (!automatic) showNotice('제목이나 내용을 입력해주세요.', { error: true });
      return;
    }
    const changed = published ? !sameText(draft, lastRemote.current) : !sameDraft(draft, lastRemote.current);
    if (!changed && sameDraft(draft, lastRemote.current)) {
      if (!automatic) showNotice('이미 저장됨');
      return;
    }

    // Write through before waiting for the network, including requests that time out.
    lastAttempt.current = draft;
    const local = saveDraft(owner, draft);
    if (local) {
      lastLocal.current = draft;
      pending.current = null;
    }
    const localOnly = () => showNotice(local ? '이 기기에만 임시저장됨' : '임시저장에 실패했습니다.', {
      error: !local, duration: 3000,
    });
    if (!owner || offline || !changed) return localOnly();

    inFlight.current = true;
    setSaving(true);
    try {
      const input = titledDraft(draft);
      if (published) {
        // editPost would change the live post. History only supports title and body.
        await savePostHistory(published.id, input.title, input.body);
        lastRemote.current = draft;
        if (sameSettings(draft, base)) clearDraft(owner, draft.id, draft);
      } else {
        const saved = await savePost({
          ...input,
          isTemp: true,
          urlSlug: slugify(input.urlSlug) || slugify(input.title) || 'untitled',
        });
        lastRemote.current = { ...draft, id: saved.id };
        if (!draft.id && mounted.current) {
          // Migrate edits made after the request started, without reviving a saved backup.
          const latest = pending.current ?? lastLocal.current;
          if (!sameDraft(latest, draft) && saveDraft(owner, { ...latest, id: saved.id })) {
            clearDraft(owner, null, latest);
            pending.current = null;
          }
          lastLocal.current = { ...latest, id: saved.id };
          onCreated(saved.id);
        }
        clearDraft(owner, draft.id, draft);
      }
      if (mounted.current) showNotice('임시저장됨');
    } catch {
      if (mounted.current) localOnly();
    } finally {
      inFlight.current = false;
      if (mounted.current) setSaving(false);
    }
  }, [ready, recovery, publishing, blocked, draft, owner, offline, published, base, onCreated, showNotice]);

  useEffect(() => {
    if (!ready || recovery || blocked || publishOpen || publishing || saving) return;
    const crossed = !overThreshold.current && draft.body.length > 100;
    overThreshold.current = draft.body.length > 100;
    if (sameDraft(draft, lastAttempt.current)) return;
    if (crossed) {
      void tempSave(true);
      return;
    }
    const timer = window.setTimeout(() => void tempSave(true), 10_000);
    return () => window.clearTimeout(timer);
  }, [ready, recovery, blocked, publishOpen, publishing, saving, draft, tempSave]);

  useEffect(() => {
    const onBlur = () => {
      flush();
      if (!blocked && !publishOpen) void tempSave(true);
    };
    const onVisibility = () => {
      if (document.hidden) onBlur();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.shiftKey || event.altKey) return;
      if (event.code !== 'KeyS' && event.key.toLowerCase() !== 's') return;
      event.preventDefault();
      if (!event.repeat) void tempSave();
    };
    window.addEventListener('blur', onBlur);
    window.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [tempSave, blocked, publishOpen, flush]);

  function finish() {
    finished.current = true;
    pending.current = null;
    clearDraft(owner, draft.id);
  }

  return { saving, tempSave, finish, recovery, restore, offline, restored, dismiss: () => setRecovery(null) };
}
