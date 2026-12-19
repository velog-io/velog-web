import { useEffect, useRef, useState } from 'react';
import { Globe, Image as ImageIcon, Lock, Plus, Settings } from 'lucide-react';
import type { WriteSeries } from './writeApi';
import styles from './PublishModal.module.css';

type SeriesSelection = {
  id: string;
  name: string;
};

type PublishModalProps = {
  open: boolean;
  username: string;
  title: string;
  thumbnail: string | null;
  description: string;
  isPrivate: boolean;
  urlSlug: string;
  seriesList: WriteSeries[];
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
  onPublish: () => void;
};

export function PublishModal({
  open,
  username,
  title,
  thumbnail,
  description,
  isPrivate,
  urlSlug,
  seriesList,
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

  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  const openFilePicker = () => fileRef.current?.click();

  return (
    <div className={styles.overlay} role="dialog" aria-modal="true" aria-labelledby="publish-title">
      <div className={styles.sheet}>
        <section className={styles.column}>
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
            <div className={styles.frame}>
              {thumbnail ? (
                <img src={thumbnail} alt="" />
              ) : (
                <div className={styles.missing}>
                  <ImageIcon size={36} aria-hidden="true" />
                  <button type="button" className={styles.upload} onClick={openFilePicker}>
                    썸네일 업로드
                  </button>
                </div>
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
            <div className={styles.section}>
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
            <div className={styles.section}>
              <h3>URL 설정</h3>
              <div className={styles.urlBox}>
                <div className={styles.prefix}>/@{username}/</div>
                <input
                  className={styles.slug}
                  value={urlSlug}
                  aria-label="URL 슬러그"
                  onChange={(event) => onChangeUrlSlug(event.target.value)}
                />
              </div>
            </div>
            <div className={styles.section}>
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
                  {seriesList.length > 0 ? (
                    <ul className={styles.seriesList}>
                      {seriesList.map((series) => {
                        const active = selectedSeries?.id === series.id;
                        return (
                          <li key={series.id}>
                            <button
                              type="button"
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
                    </ul>
                  ) : (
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
            {error ? (
              <p className={styles.error} role="alert">
                {error}
              </p>
            ) : null}
          </div>
          <div className={styles.actions}>
            <button type="button" className={styles.cancel} onClick={onClose}>
              취소
            </button>
            <button type="button" className={styles.submit} disabled={publishing} onClick={onPublish}>
              {publishing ? '출간 중...' : '출간하기'}
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
