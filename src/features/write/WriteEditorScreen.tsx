import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useRouter } from '@tanstack/react-router';
import { slugify } from '@/lib/utils/slugify';
import { CodeMirrorEditor, type CodeMirrorEditorHandle } from './CodeMirrorEditor';
import { clearDraft, loadDraft, saveDraft, type WriteDraft } from './draftStorage';
import { EditorPanes } from './EditorPanes';
import { MarkdownPreview } from './MarkdownPreview';
import { PublishModal } from './PublishModal';
import { TagInput } from './TagInput';
import { TitleTextarea } from './TitleTextarea';
import { Toolbar } from './Toolbar';
import { IMAGE_UPLOAD_AUTH_MESSAGE, imagesUnresolved, uploadPostImage } from './imageUpload';
import { createWriteSeries, savePost, type WriteLoaderData, type WriteSeries } from './writeApi';
import { WriteFooter } from './WriteFooter';
import styles from './WriteEditorScreen.module.css';

type WriteEditorScreenProps = {
  initial: WriteLoaderData;
};

type SeriesSelection = {
  id: string;
  name: string;
};

export function WriteEditorScreen({ initial }: WriteEditorScreenProps) {
  const owner = initial.user?.id ?? null;
  return <EditorSession key={JSON.stringify([owner, initial.postId])} initial={initial} owner={owner} />;
}

const uploadNotice = '이미지 업로드가 끝난 후 다시 시도해주세요.';

function EditorSession({ initial, owner }: WriteEditorScreenProps & { owner: string | null }) {
  const [uploads, setUploads] = useState(0);
  const navigate = useNavigate();
  const router = useRouter();
  const editorRef = useRef<CodeMirrorEditorHandle>(null);
  const slugTouched = useRef(Boolean(initial.post?.url_slug));
  const descriptionTouched = useRef(Boolean(initial.post?.short_description));
  const savingRef = useRef(false);
  const noticeTimer = useRef<number | null>(null);

  const [postId, setPostId] = useState<string | null>(initial.post?.id ?? null);
  const [title, setTitle] = useState(initial.post?.title ?? '');
  const [body, setBody] = useState(initial.post?.body ?? '');
  const [tags, setTags] = useState<string[]>(initial.post?.tags ?? []);
  const [thumbnail, setThumbnail] = useState<string | null>(initial.post?.thumbnail ?? null);
  const [thumbnailPreview, setThumbnailPreview] = useState<string | null>(null);
  const activePreview = useRef<string | null>(null);
  const [description, setDescription] = useState(initial.post?.short_description ?? '');
  const [isPrivate, setIsPrivate] = useState(initial.post?.is_private ?? false);
  const [urlSlug, setUrlSlug] = useState(initial.post?.url_slug ?? slugify(initial.post?.title ?? ''));
  const [seriesList, setSeriesList] = useState<WriteSeries[]>(initial.seriesList);
  const [selectedSeries, setSelectedSeries] = useState<SeriesSelection | null>(
    initial.post?.series ? { id: initial.post.series.id, name: initial.post.series.name } : null,
  );
  const [hydrated, setHydrated] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [noticeError, setNoticeError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [publishOpen, setPublishOpen] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [publishError, setPublishError] = useState<string | null>(null);

  useEffect(() => {
    if (!initial.post) {
      const draft = loadDraft(owner, initial.postId);
      if (draft) applyDraft(draft);
    }
    setHydrated(true);
    return () => {
      if (noticeTimer.current) window.clearTimeout(noticeTimer.current);
    };
  }, []);

  useEffect(() => {
    if (slugTouched.current) return;
    setUrlSlug(slugify(title));
  }, [title]);

  const snapshot = useCallback((): WriteDraft => {
    return {
      id: postId,
      title,
      body,
      tags,
      thumbnail,
      description,
      isPrivate,
      urlSlug,
      seriesId: selectedSeries?.id ?? null,
      seriesName: selectedSeries?.name ?? null,
      updatedAt: new Date().toISOString(),
    };
  }, [body, description, isPrivate, postId, selectedSeries, tags, thumbnail, title, urlSlug]);

  const blocked = imagesUnresolved(uploads, body, thumbnail);
  useEffect(() => {
    if (!hydrated || blocked) return;
    if (!title && !body && tags.length === 0 && !thumbnail && !description) return;
    const timer = window.setTimeout(() => saveDraft(owner, snapshot()), 800);
    return () => window.clearTimeout(timer);
  }, [blocked, owner, body, description, hydrated, snapshot, tags.length, thumbnail, title]);

  const showNotice = useCallback((message: string, options?: { duration?: number; error?: boolean }) => {
    setNotice(message);
    setNoticeError(Boolean(options?.error));
    if (noticeTimer.current) window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => {
      setNotice(null);
      setNoticeError(false);
    }, options?.duration ?? 1600);
  }, []);

  const tempSave = useCallback(async () => {
    if (blocked) return showNotice(uploadNotice, { error: true });
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    const draft = snapshot();
    saveDraft(owner, draft);
    try {
      if (initial.user) {
        const saved = await savePost({
          id: postId,
          title,
          body,
          tags,
          description,
          isTemp: true,
          isPrivate,
          urlSlug: slugify(urlSlug) || slugify(title) || 'untitled',
          thumbnail,
          seriesId: selectedSeries?.id ?? null,
        });
        setPostId(saved.id);
        if (!postId) clearDraft(owner, null);
        saveDraft(owner, { ...draft, id: saved.id, urlSlug: saved.url_slug || draft.urlSlug });
        if (saved.id && saved.id !== postId) {
          void navigate({ to: "/write", search: { id: saved.id }, replace: true });
        }
      }
      showNotice('임시저장됨');
    } catch {
      showNotice('로컬에 저장됨');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }, [
    blocked,
    owner,
    description,
    body,
    initial.user,
    isPrivate,
    navigate,
    postId,
    selectedSeries?.id,
    showNotice,
    snapshot,
    tags,
    thumbnail,
    title,
    urlSlug,
  ]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat || !(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 's') return;
      const target = event.target;
      if (target instanceof Element && target.closest('[data-write-editor]')) return;
      event.preventDefault();
      void tempSave();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [tempSave]);

  const openPublish = () => {
    if (!descriptionTouched.current && description.trim() === '') {
      setDescription(excerptFromMarkdown(body));
    }
    if (!slugTouched.current) setUrlSlug(slugify(title));
    setPublishError(null);
    setPublishOpen(true);
  };

  const publish = async () => {
    if (blocked) return setPublishError(uploadNotice);
    if (publishing) return;
    setPublishing(true);
    setPublishError(null);
    const nextSlug = slugify(urlSlug) || slugify(title) || 'untitled';
    try {
      const saved = await savePost({
        id: postId,
        title,
        body,
        tags,
        description,
        isTemp: false,
        isPrivate,
        urlSlug: nextSlug,
        thumbnail,
        seriesId: selectedSeries?.id ?? null,
      });
      clearDraft(owner, postId);
      const username = saved.user?.username || initial.user?.username;
      if (username && saved.url_slug) {
        void navigate({ to: "/$username/$urlSlug", params: { username: `@${username}`, urlSlug: saved.url_slug } });
        return;
      }
      setPublishError('출간 결과를 확인하지 못했습니다.');
    } catch (cause) {
      setPublishError(cause instanceof Error ? cause.message : '출간에 실패했습니다.');
    } finally {
      setPublishing(false);
    }
  };

  const uploadThumbnail = async (file: File) => {
    const preview = URL.createObjectURL(file);
    setUploads(count => count + 1);
    activePreview.current = preview;
    setThumbnailPreview(preview);
    try {
      const uploaded = await uploadPostImage(file, postId);
      if (activePreview.current === preview) setThumbnail(uploaded);
    } catch (cause) {
      if (activePreview.current !== preview) return;
      const message = cause instanceof Error && cause.message ? cause.message : IMAGE_UPLOAD_AUTH_MESSAGE;
      showNotice(message, { error: true, duration: 6000 });
    } finally {
      if (activePreview.current === preview) {
        activePreview.current = null;
        setThumbnailPreview(null);
      }
      setUploads(count => count - 1);
      URL.revokeObjectURL(preview);
    }
  };

  const createSeries = async (name: string) => {
    const trimmed = name.trim();
    const seriesSlug = slugify(trimmed);
    if (!trimmed || !seriesSlug) throw new Error('시리즈 이름을 입력하세요.');
    if (!initial.user) {
      const created: WriteSeries = {
        id: `local:${seriesSlug}:${seriesList.length}`,
        name: trimmed,
        url_slug: seriesSlug,
      };
      setSeriesList((items) => [...items, created]);
      setSelectedSeries({ id: created.id, name: created.name });
      return;
    }
    const created = await createWriteSeries(trimmed, seriesSlug);
    setSeriesList((items) => [...items, created]);
    setSelectedSeries({ id: created.id, name: created.name });
  };

  function applyDraft(draft: WriteDraft) {
    setPostId(initial.postId);
    setTitle(draft.title);
    setBody(draft.body);
    setTags(draft.tags);
    setThumbnail(draft.thumbnail);
    setDescription(draft.description);
    setIsPrivate(draft.isPrivate);
    setUrlSlug(draft.urlSlug);
    if (draft.urlSlug) slugTouched.current = true;
    if (draft.description) descriptionTouched.current = true;
    if (draft.seriesId && draft.seriesName) {
      setSelectedSeries({ id: draft.seriesId, name: draft.seriesName });
    }
  }

  const username = initial.user?.username || 'username';

  return (
    <>
      <EditorPanes
        left={
          <div className={styles.column}>
            <div className={styles.body}>
              <div className={styles.head}>
                <TitleTextarea value={title} onChange={setTitle} />
                <TagInput tags={tags} onChange={setTags} />
              </div>
              <Toolbar
                onCommand={(command) => editorRef.current?.applyCommand(command)}
                onImageFile={(file) => editorRef.current?.insertImageFile(file)}
              />
              <CodeMirrorEditor
                ref={editorRef}
                value={body}
                postId={postId}
                onChange={setBody}
                onTempSave={() => {
                  void tempSave();
                }}
                onUploadChange={(delta) => setUploads(count => count + delta)}
                onUploadError={(message) => {
                  showNotice(message, { error: true, duration: 6000 });
                }}
              />
            </div>
            <WriteFooter
              notice={notice}
              noticeError={noticeError}
              saving={saving}
              onGoBack={() => {
                if (window.history.length > 1) router.history.back();
                else void navigate({ to: "/" });
              }}
              onTempSave={() => {
                void tempSave();
              }}
              onPublish={openPublish}
            />
          </div>
        }
        right={<MarkdownPreview title={title} body={body} />}
      />
      <PublishModal
        open={publishOpen}
        username={username}
        title={title}
        thumbnail={thumbnailPreview ?? thumbnail}
        description={description}
        isPrivate={isPrivate}
        urlSlug={urlSlug}
        seriesList={seriesList}
        selectedSeries={selectedSeries}
        publishing={publishing}
        error={publishError}
        onChangeThumbnail={(value) => {
          activePreview.current = null;
          setThumbnailPreview(null);
          setThumbnail(value);
        }}
        onUploadThumbnail={(file) => {
          void uploadThumbnail(file);
        }}
        onChangeDescription={(value) => {
          descriptionTouched.current = true;
          setDescription(value);
        }}
        onChangePrivate={setIsPrivate}
        onChangeUrlSlug={(value) => {
          slugTouched.current = true;
          setUrlSlug(value);
        }}
        onSelectSeries={setSelectedSeries}
        onCreateSeries={createSeries}
        onClose={() => setPublishOpen(false)}
        onPublish={() => {
          void publish();
        }}
      />
    </>
  );
}

function excerptFromMarkdown(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)]\([^)]*\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[*_~>`]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 150);
}
