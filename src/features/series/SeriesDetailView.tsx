import { optimizeImage } from '@/lib/optimizeImage';
import { useState } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { ArrowDown, ArrowUp, ChevronDown, ChevronUp } from 'lucide-react';
import { ConfirmModal } from '@/components/common/ConfirmModal';
import { editSeries, removeSeries } from '@/lib/graphql/series';
import type { SeriesDetail, SeriesPostPreview } from '@/lib/graphql/types';
import { DisplayDate } from '@/components/common/DisplayDate';
import styles from './SeriesDetailView.module.css';

export type SeriesDetailViewProps = {
  username: string;
  initialSeries: SeriesDetail | null;
  isOwner: boolean;
};

export function reorderItems<T>(list: T[], fromIndex: number, toIndex: number): T[] {
  if (fromIndex < 0 || toIndex < 0 || fromIndex >= list.length || toIndex >= list.length) {
    return list;
  }
  const copy = [...list];
  const [moved] = copy.splice(fromIndex, 1);
  copy.splice(toIndex, 0, moved);
  return copy;
}

export function SeriesDetailView({ username, initialSeries, isOwner }: SeriesDetailViewProps) {
  const navigate = useNavigate();
  const [series, setSeries] = useState<SeriesDetail | null>(initialSeries);
  const [asc, setAsc] = useState(true);
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState(initialSeries?.name ?? '');
  const [editPosts, setEditPosts] = useState<SeriesPostPreview[]>(initialSeries?.series_posts ?? []);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [askDelete, setAskDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!series) {
    return (
      <main className={styles.main}>
        <h1 className="sr-only">시리즈</h1>
        <div className={styles.empty}>시리즈를 찾을 수 없습니다.</div>
      </main>
    );
  }

  const displayPosts = asc ? series.series_posts : [...series.series_posts].reverse();

  const startEdit = () => {
    setEditName(series.name);
    setEditPosts(series.series_posts);
    setError(null);
    setEditing(true);
  };

  const handleApplyEdit = async () => {
    if (!editName.trim() || saving) return;
    setSaving(true);
    setError(null);
    try {
      const updated = await editSeries({
        id: series.id,
        name: editName.trim(),
        series_order: editPosts.map((sp) => sp.post.id),
      });
      if (updated) {
        setSeries(updated);
      } else {
        setSeries({ ...series, name: editName.trim(), series_posts: editPosts });
      }
      setEditing(false);
    } catch {
      setError('시리즈를 수정하지 못했습니다.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    setAskDelete(false);
    try {
      await removeSeries(series.id);
      void navigate({ to: ('/@' + username + '/series') as string });
    } catch {
      setError('시리즈를 삭제하지 못했습니다.');
    }
  };

  return (
    <main className={styles.main}>
      {editing && <h1 className="sr-only">{series.name}</h1>}
      <span className={styles.label}>시리즈</span>
      {editing ? (
        <input
          type="text"
          value={editName}
          onChange={(e) => setEditName(e.target.value)}
          className={styles.titleInput}
          aria-label="시리즈 제목"
        />
      ) : (
        <h1 className={styles.title}>{series.name}</h1>
      )}

      <div className={styles.divider} />

      <div className={styles.toolbar}>
        <div className={styles.ownerActions}>
          {isOwner && !editing && (
            <>
              <button type="button" className={styles.textBtn} onClick={startEdit}>
                수정
              </button>
              <button type="button" className={styles.textBtn} onClick={() => setAskDelete(true)}>
                삭제
              </button>
            </>
          )}
          {editing && (
            <>
              <button
                type="button"
                className={styles.cancelBtn}
                onClick={() => setEditing(false)}
              >
                취소
              </button>
              <button
                type="button"
                className={styles.applyBtn}
                disabled={saving}
                onClick={() => void handleApplyEdit()}
              >
                {saving ? '저장 중...' : '적용'}
              </button>
            </>
          )}
        </div>

        {!editing && (
          <button
            type="button"
            className={styles.sortBtn}
            onClick={() => setAsc((v) => !v)}
          >
            {asc ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
            {asc ? '오름차순' : '내림차순'}
          </button>
        )}
      </div>

      {error && <p className={styles.desc}>{error}</p>}

      {editing ? (
        <div className={styles.list}>
          {editPosts.map((sp, idx) => (
            <div
              key={sp.id}
              className={styles.editItem}
              draggable
              onDragStart={() => setDragIndex(idx)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                if (dragIndex !== null && dragIndex !== idx) {
                  setEditPosts((prev) => reorderItems(prev, dragIndex, idx));
                }
                setDragIndex(null);
              }}
            >
              <div className={styles.editItemTitle}>
                <span className={styles.number}>{idx + 1}.</span>
                <span>{sp.post.title}</span>
              </div>
              <div className={styles.reorderBtns}>
                <button
                  type="button"
                  className={styles.reorderBtn}
                  disabled={idx === 0}
                  aria-label="위로 이동"
                  onClick={() => setEditPosts((prev) => reorderItems(prev, idx, idx - 1))}
                >
                  <ArrowUp size={15} />
                </button>
                <button
                  type="button"
                  className={styles.reorderBtn}
                  disabled={idx === editPosts.length - 1}
                  aria-label="아래로 이동"
                  onClick={() => setEditPosts((prev) => reorderItems(prev, idx, idx + 1))}
                >
                  <ArrowDown size={15} />
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : displayPosts.length === 0 ? (
        <div className={styles.empty}>시리즈에 등록된 포스트가 없습니다.</div>
      ) : (
        <div className={styles.list}>
          {displayPosts.map((sp, idx) => {
            const displayNumber = asc ? idx + 1 : displayPosts.length - idx;
            return (
              <article key={sp.id} className={styles.item}>
                <h2 className={styles.postHeading}>
                  <span className={styles.number}>{displayNumber}.</span>
                  <Link
                    to="/$username/$urlSlug"
                    params={{ username: '@' + username, urlSlug: sp.post.url_slug }}
                  >
                    {sp.post.title}
                  </Link>
                </h2>
                <div className={styles.postBody}>
                  {sp.post.thumbnail && (
                    <Link
                      to="/$username/$urlSlug"
                      params={{ username: '@' + username, urlSlug: sp.post.url_slug }}
                    >
                      <img src={optimizeImage(sp.post.thumbnail)} alt={sp.post.title} className={styles.thumb} />
                    </Link>
                  )}
                  <div className={styles.postMeta}>
                    {sp.post.short_description && (
                      <p className={styles.desc}>{sp.post.short_description}</p>
                    )}
                    <div className={styles.date}><DisplayDate value={sp.post.released_at} /></div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <ConfirmModal
        visible={askDelete}
        title="시리즈 삭제"
        message="시리즈를 정말 삭제하시겠습니까? 시리즈 안의 포스트는 삭제되지 않습니다."
        confirmLabel="확인"
        cancelLabel="취소"
        destructive
        onCancel={() => setAskDelete(false)}
        onConfirm={() => void handleConfirmDelete()}
      />
    </main>
  );
}
