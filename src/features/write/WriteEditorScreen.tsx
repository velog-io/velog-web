import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useRouter } from '@tanstack/react-router';
import { slugify } from '@/lib/utils/slugify';
import { DraftRecoveryDialog } from './DraftRecoveryDialog';
import { CodeMirrorEditor, type CodeMirrorEditorHandle } from './CodeMirrorEditor';
import type { WriteDraft } from './draftStorage';
import { uploadNotice, useWriteDraft } from './useWriteDraft';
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
  // Replacing /write with /write?id=… after the first save must preserve the live editor.
  const owner = initial.user?.id;
  const [created, setCreated] = useState<{ id: string; owner: string } | null>(null);
  const rememberCreated = useCallback((id: string) => {
    if (owner) setCreated({ id, owner });
  }, [owner]);
  const continuing = created && created.owner === owner && initial.postId === created.id;
  const sessionId = continuing ? null : initial.postId;
  return (
    <EditorSession
      key={JSON.stringify([owner, sessionId])}
      loader={initial}
      onCreated={rememberCreated}
    />
  );
}

function EditorSession({ loader, onCreated }: { loader: WriteLoaderData; onCreated: (id: string) => void }) {
  const [initial] = useState(loader);
  const editing = Boolean(initial.post && !initial.post.is_temp);
  const [bodyUploads, setBodyUploads] = useState(0);
  const navigate = useNavigate();
  const router = useRouter();
  const headerRef = useRef<HTMLDivElement>(null);
  const previewRef = useRef<HTMLElement>(null);
  const editorRef = useRef<CodeMirrorEditorHandle>(null);
  const slugTouched = useRef(Boolean(initial.post?.url_slug));
  const descriptionTouched = useRef(Boolean(initial.post?.short_description));
  const noticeTimer = useRef<number | null>(null);

  const [postId, setPostId] = useState(initial.postId);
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
  const [notice, setNotice] = useState<string | null>(null);
  const [noticeError, setNoticeError] = useState(false);
  const [publishOpen, setPublishOpen] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [publishError, setPublishError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (noticeTimer.current) window.clearTimeout(noticeTimer.current);
    };
  }, []);

  useEffect(() => {
    if (slugTouched.current) return;
    setUrlSlug(slugify(title));
  }, [title]);

  const draft = useMemo((): WriteDraft => {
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
      updatedAt: initial.post?.updated_at ?? '',
    };
  }, [body, description, initial, isPrivate, postId, selectedSeries, tags, thumbnail, title, urlSlug]);

  const uploading = bodyUploads > 0 || thumbnailPreview !== null;
  const blocked = imagesUnresolved(bodyUploads, body, thumbnail) || thumbnailPreview !== null;

  const showNotice = useCallback((message: string, options?: { duration?: number; error?: boolean }) => {
    setNotice(message);
    setNoticeError(Boolean(options?.error));
    if (noticeTimer.current) window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => {
      setNotice(null);
      setNoticeError(false);
    }, options?.duration ?? 1600);
  }, []);

  const handleCreated = useCallback((id: string) => {
    setPostId(id);
    onCreated(id);
    void navigate({ to: '/write', search: { id }, replace: true, resetScroll: false });
  }, [navigate, onCreated]);

  const { saving, tempSave, finish, recovery, restore, dismiss, offline, restored } = useWriteDraft({
    initial, draft, blocked, publishing, publishOpen, showNotice,
    onCreated: handleCreated,
    onRestore: applyDraft,
  });

  const openPublish = () => {
    if (!editing && !descriptionTouched.current && description.trim() === '') {
      setDescription(excerptFromMarkdown(body));
    }
    if (!slugTouched.current) setUrlSlug(slugify(title));
    setPublishError(null);
    setPublishOpen(true);
  };

  const publish = async (token: string | null) => {
    if (blocked) return setPublishError(uploadNotice);
    if (publishing || saving || recovery || offline) return;
    setPublishing(true);
    setPublishError(null);
    const nextSlug = editing && urlSlug && urlSlug === initial.post?.url_slug
      ? urlSlug
      : slugify(urlSlug) || slugify(title) || 'untitled';
    try {
      const saved = await savePost({
        id: postId,
        title,
        body,
        tags,
        description,
        isTemp: false,
        token,
        isPrivate,
        urlSlug: nextSlug,
        thumbnail,
        seriesId: selectedSeries?.id ?? null,
      });
      const username = saved.user?.username || initial.user?.username;
      if (username && saved.url_slug) {
        finish();
        // Skip any prefetched copy, including the same URL before an edit.
        router.clearCache();
        await navigate({
          to: '/$username/$urlSlug',
          params: { username: `@${username}`, urlSlug: saved.url_slug },
          replace: editing,
        });
        return;
      }
      setPublishError('저장 결과를 확인하지 못했습니다.');
    } catch (cause) {
      setPublishError(cause instanceof Error ? cause.message : '저장에 실패했습니다.');
    } finally {
      setPublishing(false);
    }
  };

  const uploadThumbnail = async (file: File) => {
    const preview = URL.createObjectURL(file);
    setPublishError(null);
    activePreview.current = preview;
    setThumbnailPreview(preview);
    try {
      const uploaded = await uploadPostImage(file, postId);
      if (activePreview.current === preview) setThumbnail(uploaded);
    } catch (cause) {
      if (activePreview.current !== preview) return;
      const message = cause instanceof Error && cause.message ? cause.message : IMAGE_UPLOAD_AUTH_MESSAGE;
      setPublishError(message);
      showNotice(message, { error: true, duration: 6000 });
    } finally {
      if (activePreview.current === preview) {
        activePreview.current = null;
        setThumbnailPreview(null);
      }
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
    setTitle(draft.title);
    setBody(draft.body);
    setTags(draft.tags);
    setThumbnail(draft.thumbnail);
    setDescription(draft.description);
    setIsPrivate(draft.isPrivate);
    setUrlSlug(draft.urlSlug);
    if (draft.urlSlug) slugTouched.current = true;
    if (draft.description) descriptionTouched.current = true;
    setSelectedSeries(draft.seriesId && draft.seriesName
      ? { id: draft.seriesId, name: draft.seriesName }
      : null);
  }

  const recoveryDialog = recovery && (
    <DraftRecoveryDialog {...recovery} offline={offline} onRestore={restore} onDismiss={dismiss} />
  );
  if (offline && !restored) {
    return (
      <main className={styles.unavailable}>
        {recoveryDialog}
        <p role="alert">수정할 글을 불러오지 못했습니다. 작성자 계정으로 로그인했는지 확인해주세요.</p>
        <button type="button" onClick={() => window.location.reload()}>다시 시도</button>
      </main>
    );
  }

  return (
    <>
      {recoveryDialog}
      <EditorPanes
        inert={Boolean(recovery) || publishOpen}
        left={
          <div className={styles.column}>
            <div className={styles.body}>
              <div ref={headerRef} className={styles.head}>
                <TitleTextarea value={title} onChange={setTitle} />
                <TagInput tags={tags} onChange={setTags} />
              </div>
              <Toolbar
                headerRef={headerRef}
                onCommand={(command) => editorRef.current?.applyCommand(command)}
                onImageFile={(file) => editorRef.current?.insertImageFile(file)}
              />
              <CodeMirrorEditor
                ref={editorRef}
                value={body}
                postId={postId}
                onChange={setBody}
                onUploadChange={(delta) => setBodyUploads(count => count + delta)}
                onUploadError={(message) => {
                  setPublishError(message);
                  showNotice(message, { error: true, duration: 6000 });
                }}
              />
            </div>
            <WriteFooter
              editing={editing}
              notice={notice ?? (uploading ? '이미지 업로드 중…' : null)}
              noticeError={noticeError}
              saving={saving || publishing}
              onGoBack={() => {
                if (window.history.length > 1) router.history.back();
                else void navigate({ to: "/" });
              }}
              onTempSave={() => {
                void tempSave();
              }}
              onPublish={offline ? undefined : openPublish}
            />
          </div>
        }
        rightRef={previewRef}
        right={
          <MarkdownPreview
            title={title}
            body={body}
            paneRef={previewRef}
            editorRef={editorRef}
          />
        }
      />
      <PublishModal
        editing={editing}
        open={publishOpen}
        requiresTurnstile={initial.requiresTurnstile}
        username={initial.user?.username}
        title={title}
        thumbnail={thumbnailPreview ?? thumbnail}
        uploading={uploading}
        uploadingThumbnail={thumbnailPreview !== null}
        description={description}
        isPrivate={isPrivate}
        urlSlug={urlSlug}
        seriesList={seriesList}
        selectedSeries={selectedSeries}
        publishing={publishing || saving}
        error={publishError}
        onChangeThumbnail={(value) => {
          setPublishError(null);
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
        onPublish={publish}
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
