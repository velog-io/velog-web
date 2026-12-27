import { ChallengeRequiredError } from '@/lib/api/challenge';
import { optimizeImage } from '@/lib/optimizeImage';
import { useEffect, useOptimistic, useRef, useState, useTransition } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useViewer } from '@/lib/currentViewer';
import { Link } from '@tanstack/react-router';
import userThumbnail from '@/assets/user-thumbnail.png';
import { ConfirmModal } from '@/components/common/ConfirmModal';
import {
  getNotifications,
  readAllNotifications,
  readNotifications,
  removeAllNotifications,
  type NotificationItem,
  type NotificationPage,
} from '@/lib/api/notifications';
import { clearNotificationCount, noticeNotifications } from './notificationCount';
import { updateNotificationList, type NotificationChange, type NotificationFilter } from './notificationList';
import { DisplayDate } from '@/components/common/DisplayDate';
import styles from './NotificationsView.module.css';

export type NotificationsViewProps = {
  filter: NotificationFilter;
  firstPage: NotificationPage;
};

function describeNotification(item: NotificationItem): {
  actorThumbnail: string | null;
  summary: string;
  quote?: string;
  href: string;
} {
  const { type, action } = item;
  if (action) {
    const actor = action.actor_display_name || action.actor_username || '누군가';
    const actorThumbnail = action.actor_thumbnail ?? null;
    const postTitle = action.post_title || '포스트';
    const postHref = action.post_writer_username && action.post_url_slug
      ? `/@${action.post_writer_username}/${action.post_url_slug}`
      : '/';

    switch (type) {
      case 'comment':
        return {
          actorThumbnail,
          summary: `${actor}님이 "${postTitle}"에 댓글을 남겼습니다.`,
          quote: action.comment_text,
          href: postHref,
        };
      case 'commentReply':
        return {
          actorThumbnail,
          summary: `${actor}님이 답글을 남겼습니다.`,
          quote: action.reply_comment_text,
          href: postHref,
        };
      case 'postLike':
        return {
          actorThumbnail,
          summary: `${actor}님이 "${postTitle}"을 좋아합니다.`,
          href: postHref,
        };
      case 'follow':
        return {
          actorThumbnail,
          summary: `${actor}님이 회원님을 팔로우했습니다.`,
          href: action.actor_username ? `/@${action.actor_username}/posts` : '/',
        };
    }
  }
  return {
    actorThumbnail: null,
    summary: '새로운 알림이 도착했습니다.',
    href: '/',
  };
}

export function NotificationsView({ filter, firstPage }: NotificationsViewProps) {
  const viewerId = useViewer()?.id;
  const queryClient = useQueryClient();
  const [page, setPage] = useState(firstPage);
  const [loadState, setLoadState] = useState<'idle' | 'loading' | 'error'>('idle');
  const [askRemoveAll, setAskRemoveAll] = useState(false);
  const [saving, startTransition] = useTransition();
  const [saveFailed, setSaveFailed] = useState(false);
  const applyChange = (current: NotificationPage, change: NotificationChange) =>
    updateNotificationList(current, filter, change);
  const [{ items, next }, applyOptimistic] = useOptimistic(page, applyChange);
  const busy = saving || loadState === 'loading';

  const noticedViewer = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (viewerId && noticedViewer.current !== viewerId) {
      void noticeNotifications(queryClient, viewerId);
    }
    noticedViewer.current = viewerId;
  }, [queryClient, viewerId]);

  const loadMore = async () => {
    if (!next || busy) return;
    setLoadState('loading');
    try {
      const result = await getNotifications({ cursor: next, isRead: filter === 'unread' ? false : undefined });
      setPage(current => ({ items: [...current.items, ...result.items], next: result.next }));
      setLoadState('idle');
    } catch {
      setLoadState('error');
    }
  };

  const save = (change: NotificationChange) => {
    setSaveFailed(false);
    startTransition(async () => {
      applyOptimistic(change);
      try {
        if (change.type === 'read') await readNotifications([change.id]);
        else if (change.type === 'read-all') await readAllNotifications();
        else {
          await removeAllNotifications();
          if (viewerId) clearNotificationCount(queryClient, viewerId);
        }
        setPage(current => applyChange(current, change));
      } catch (cause) {
        if (!(cause instanceof ChallengeRequiredError)) setSaveFailed(true);
      }
    });
  };

  return (
    <main className={styles.main}>
      <h1 className={styles.heading}>알림</h1>

      <div className={styles.topRow}>
        <nav className={styles.tabs} aria-label="알림 필터">
          <Link
            to="/notifications"
            className={[styles.tab, filter === 'all' ? styles.tabActive : ''].filter(Boolean).join(' ')}
          >
            전체
          </Link>
          <Link
            to="/notifications/not-read"
            className={[styles.tab, filter === 'unread' ? styles.tabActive : ''].filter(Boolean).join(' ')}
          >
            읽지 않음
          </Link>
        </nav>

        <div className={styles.actions}>
          <button type="button" className={styles.actionBtn} disabled={busy} onClick={() => save({ type: 'read-all' })}>
            모두 읽음
          </button>
          <button type="button" className={styles.actionBtn} disabled={busy} onClick={() => setAskRemoveAll(true)}>
            모두 삭제
          </button>
        </div>
      </div>

      {saveFailed && <p role="alert">알림을 변경하지 못했습니다. 다시 시도해 주세요.</p>}
      {items.length === 0 && !next ? (
        <div className={styles.empty}>
          {filter === 'unread' ? '읽지 않은 알림이 없습니다.' : '알림이 없습니다.'}
        </div>
      ) : (
        <div className={styles.list}>
          {items.map((item) => {
            const desc = describeNotification(item);
            return (
              <Link
                key={item.id}
                to={desc.href as string}
                className={[styles.item, !item.is_read ? styles.itemUnread : ''].filter(Boolean).join(' ')}
                onClick={() => { if (!item.is_read) save({ type: 'read', id: item.id }); }}
              >
                <img
                  src={optimizeImage(desc.actorThumbnail) || userThumbnail}
                  alt=""
                  className={styles.avatar}
                />
                <div className={styles.body}>
                  <p className={styles.text}>{desc.summary}</p>
                  {desc.quote && <p className={styles.quote}>{desc.quote}</p>}
                  <span className={styles.date}><DisplayDate value={item.created_at} /></span>
                </div>
              </Link>
            );
          })}
        </div>
      )}

      {next && (
        <button type="button" className={styles.moreButton} disabled={busy} onClick={loadMore}>
          {loadState === 'loading' ? '알림을 불러오는 중입니다.'
            : loadState === 'error' ? '불러오기 실패 · 다시 시도' : '더 보기'}
        </button>
      )}

      <ConfirmModal
        visible={askRemoveAll}
        title="알림 전체 삭제"
        message="모든 알림을 삭제하시겠습니까?"
        confirmLabel="확인"
        cancelLabel="취소"
        destructive
        onCancel={() => setAskRemoveAll(false)}
        onConfirm={() => {
          setAskRemoveAll(false);
          save({ type: 'remove-all' });
        }}
      />
    </main>
  );
}
