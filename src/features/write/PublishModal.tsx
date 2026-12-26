import { challengePending } from '@/lib/api/challenge';
import { optimizeImage } from '@/lib/optimizeImage';
import { useEffect, useMemo, useRef, useState } from 'react';
import { uniqueSeries } from '@/lib/api/series';
import { SeriesMoreButton } from '@/features/series/SeriesMoreButton';
import { useUserSeries } from '@/features/series/useUserSeries';
import { Globe, Image as ImageIcon, LoaderCircle, Lock, Plus, Settings } from 'lucide-react';
import { usePublishTurnstile } from './usePublishTurnstile';
import type { WriteSeries } from './writeApi';
import styles from './PublishModal.module.css';

type SeriesSelection = {
  id: string;
  name: string;
};

type PublishModalProps = {
  editing: boolean;
  open: boolean;
  requiresTurnstile: boolean;
  username: string | undefined;
  title: string;
  thumbnail: string | null;
  uploading: boolean;
  uploadingThumbnail: boolean;
  description: string;
  isPrivate: boolean;
  urlSlug: string;
  createdSeries: WriteSeries[];
  selectedSeries: SeriesSelection | null;
  publishing: boolean;
  error: string | null;
  onChangeThumbnail: (thumbnail: string | null) => void;
  onUploadThumbnail: (file: File) => void;
  onChangeDescription: (description: string) => void;
  onChangePrivate: (isPrivate: boolean) => void;
  onChangeUrlSlug: (urlSlug: string) => void;
  onSelectSeries: (series: SeriesSelection | null) => void;
  onCreateSeries: (name: string) => Promise<void>;
  onClose: () => void;
  onPublish: (token: string | null) => void;
};

export function PublishModal({
  editing,
  open,
  requiresTurnstile,
  username,
  title,
  thumbnail,
  uploading,
  uploadingThumbnail,
  description,
  isPrivate,
  urlSlug,
  createdSeries,
  selectedSeries,
  publishing,
  error,
  onChangeThumbnail,
  onUploadThumbnail,
  onChangeDescription,
  onChangePrivate,
  onChangeUrlSlug,
  onSelectSeries,
  onCreateSeries,
  onClose,
  onPublish,
}: PublishModalProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [seriesOpen, setSeriesOpen] = useState(false);
  const [seriesName, setSeriesName] = useState('');
  const [seriesError, setSeriesError] = useState<string | null>(null);
  const [creatingSeries, setCreatingSeries] = useState(false);
  const [queued, setQueued] = useState(false);
  const seriesQuery = useUserSeries(username, { enabled: open && seriesOpen });
  const seriesList = useMemo(() => uniqueSeries([
    ...createdSeries,
    ...(seriesQuery.data?.pages.flatMap(page => page.items) ?? []),
  ]), [createdSeries, seriesQuery.data]);
  const verify = requiresTurnstile && !isPrivate;
  // A submitted token is single-use, even if the save response never arrives.
  const turnstile = usePublishTurnstile(open && verify && !publishing);
  const waitingForToken = verify && !turnstile.token;
  const busy = publishing || queued;
  const submitLabel = editing ? '수정하기' : '출간하기';
  const busyLabel = editing ? '수정 중…' : '작성 중…';

  // Wait for the render containing the final image URLs and the current token.
  useEffect(() => {
    if (!queued) return;
    if (!open || error || turnstile.failed || challengePending()) {
      setQueued(false);
      return;
    }
    if (uploading || waitingForToken || publishing) return;
    setQueued(false);
    onPublish(verify ? turnstile.token : null);
  }, [queued, open, error, uploading, waitingForToken, publishing, verify, turnstile.failed, turnstile.token, onPublish]);

  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !publishing) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose, publishing]);

  if (!open) return null;

  const openFilePicker = () => fileRef.current?.click();

  return (
    <div className={styles.overlay} role="dialog" aria-modal="true" aria-labelledby="publish-title">
      <div className={styles.sheet}>
        <section className={styles.column} inert={busy}>
          <div className={styles.section}>
            <h3 id="publish-title">포스트 미리보기</h3>
            {thumbnail ? (
              <div className={styles.thumbActions}>
                <button type="button" onClick={openFilePicker}>
                  재업로드
                </button>
                <span className={styles.dot} />
                <button type="button" onClick={() => onChangeThumbnail(null)}>
                  제거
                </button>
              </div>
            ) : null}
            <div className={styles.frame} aria-busy={uploadingThumbnail}>
              {thumbnail ? (
                <img src={optimizeImage(thumbnail)} alt="" />
              ) : (
                <div className={styles.missing}>
                  <ImageIcon size={36} aria-hidden="true" />
                  <button type="button" className={styles.upload} onClick={openFilePicker}>
                    썸네일 업로드
                  </button>
                </div>
              )}
              {uploadingThumbnail && (
                <span className={styles.uploadBadge}>
                  <LoaderCircle size={16} className={styles.spinner} aria-hidden="true" />
                  썸네일 업로드 중…
                </span>
              )}
            </div>
            <h4 className={styles.postTitle}>{title}</h4>
            <textarea
              className={styles.description}
              value={description}
              maxLength={150}
              placeholder="당신의 포스트를 짧게 소개해보세요."
              onChange={(event) => onChangeDescription(event.target.value.slice(0, 150))}
              onKeyDown={(event) => {
                if (event.key === 'Enter') event.preventDefault();
              }}
            />
            <div className={description.length === 150 ? `${styles.counter} ${styles.counterLimit}` : styles.counter}>
              {description.length}/150
            </div>
            <input
              ref={fileRef}
              className={styles.file}
              type="file"
              accept="image/*"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (file) onUploadThumbnail(file);
              }}
            />
          </div>
        </section>
        <section className={`${styles.column} ${styles.right}`}>
          <div>
            <div className={styles.section} inert={busy}>
              <h3>공개 설정</h3>
              <div className={styles.privacy}>
                <button
                  type="button"
                  className={isPrivate ? styles.privacyButton : `${styles.privacyButton} ${styles.privacyButtonActive}`}
                  onClick={() => onChangePrivate(false)}
                >
                  <Globe size={20} aria-hidden="true" />
                  <span>전체 공개</span>
                </button>
                <button
                  type="button"
                  className={isPrivate ? `${styles.privacyButton} ${styles.privacyButtonActive}` : styles.privacyButton}
                  onClick={() => onChangePrivate(true)}
                >
                  <Lock size={20} aria-hidden="true" />
                  <span>비공개</span>
                </button>
              </div>
            </div>
            <div className={styles.section} inert={busy}>
              <h3>URL 설정</h3>
              <div className={styles.urlBox}>
                <div className={styles.prefix}>/@{username || 'username'}/</div>
                <input
                  className={styles.slug}
                  value={urlSlug}
                  aria-label="URL 슬러그"
                  onChange={(event) => onChangeUrlSlug(event.target.value)}
                />
              </div>
            </div>
            <div className={styles.section} inert={busy}>
              <h3>시리즈 설정</h3>
              {selectedSeries ? (
                <>
                  <div className={styles.seriesName}>
                    <span>{selectedSeries.name}</span>
                    <button
                      type="button"
                      aria-label="시리즈 변경"
                      aria-expanded={seriesOpen}
                      onClick={() => setSeriesOpen((current) => !current)}
                    >
                      <Settings size={18} />
                    </button>
                  </div>
                  <div className={styles.removeSeries}>
                    <button
                      type="button"
                      onClick={() => {
                        onSelectSeries(null);
                        setSeriesOpen(false);
                      }}
                    >
                      시리즈에서 제거
                    </button>
                  </div>
                </>
              ) : (
                <button
                  type="button"
                  className={styles.seriesButton}
                  aria-expanded={seriesOpen}
                  onClick={() => setSeriesOpen((current) => !current)}
                >
                  <Plus size={18} aria-hidden="true" />
                  시리즈에 추가하기
                </button>
              )}
              {seriesOpen ? (
                <div className={styles.seriesPanel}>
                  {seriesQuery.isError && !seriesQuery.isFetchNextPageError ? (
                    <div className={styles.empty} role="alert">
                      시리즈 목록을 불러오지 못했습니다.{' '}
                      <button type="button" className={styles.retry} onClick={() => void seriesQuery.refetch()}>
                        다시 시도
                      </button>
                    </div>
                  ) : null}
                  {seriesList.length > 0 || seriesQuery.hasNextPage ? (
                    <ul className={styles.seriesList}>
                      {seriesList.map((series) => {
                        const active = selectedSeries?.id === series.id;
                        return (
                          <li key={series.id}>
                            <button
                              type="button"
                              aria-pressed={active}
                              className={active ? styles.seriesItemActive : styles.seriesItem}
                              onClick={() => {
                                onSelectSeries({ id: series.id, name: series.name });
                                setSeriesOpen(false);
                              }}
                            >
                              {series.name}
                            </button>
                          </li>
                        );
                      })}
                      {seriesQuery.hasNextPage && (
                        <li>
                          <SeriesMoreButton query={seriesQuery} className={styles.seriesItem} />
                        </li>
                      )}
                    </ul>
                  ) : username && (seriesQuery.isPending || seriesQuery.isFetching) ? (
                    <div className={styles.empty} role="status">시리즈 목록을 불러오는 중입니다.</div>
                  ) : seriesQuery.isError ? null : (
                    <div className={styles.empty}>등록된 시리즈가 없습니다.</div>
                  )}
                  <form
                    className={styles.creator}
                    onSubmit={(event) => {
                      event.preventDefault();
                      const name = seriesName.trim();
                      if (!name || creatingSeries) return;
                      setCreatingSeries(true);
                      setSeriesError(null);
                      void onCreateSeries(name)
                        .then(() => {
                          setSeriesName('');
                          setSeriesOpen(false);
                        })
                        .catch((cause: unknown) => {
                          setSeriesError(cause instanceof Error ? cause.message : '시리즈를 만들지 못했습니다.');
                        })
                        .finally(() => setCreatingSeries(false));
                    }}
                  >
                    <input
                      value={seriesName}
                      placeholder="새로운 시리즈 이름을 입력하세요"
                      onChange={(event) => setSeriesName(event.target.value)}
                    />
                    <button type="submit" disabled={creatingSeries || seriesName.trim() === ''}>
                      시리즈 추가
                    </button>
                  </form>
                </div>
              ) : null}
              {seriesError ? <p className={styles.error}>{seriesError}</p> : null}
            </div>
            {verify ? (
              <div className={styles.section}>
                <div className={styles.turnstile} ref={turnstile.container} />
                {turnstile.failed ? (
                  <p className={styles.error} role="alert">
                    보안 인증에 실패했습니다.{' '}
                    <button type="button" className={styles.retry} onClick={turnstile.retry}>다시 시도</button>
                  </p>
                ) : null}
              </div>
            ) : null}
            {error ? (
              <p className={styles.error} role="alert">
                {error}
              </p>
            ) : null}
          </div>
          <div className={styles.bottom}>
            {uploading && (
              <p role="status" className={styles.uploadStatus}>
                {queued
                  ? `이미지 업로드가 끝나면 자동으로 ${editing ? '수정됩니다' : '출간됩니다'}.`
                  : '이미지를 업로드하고 있습니다.'}
              </p>
            )}
            <div className={styles.actions}>
              <button type="button" className={styles.cancel} disabled={publishing} onClick={onClose}>
                취소
              </button>
              <button
                type="button"
                className={styles.submit}
                aria-busy={busy}
                disabled={busy || waitingForToken || creatingSeries}
                onClick={() => uploading ? setQueued(true) : onPublish(verify ? turnstile.token : null)}
              >
                {waitingForToken && !publishing ? '인증 대기 중' : busy ? busyLabel : submitLabel}
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
