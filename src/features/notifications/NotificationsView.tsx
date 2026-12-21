import { ChallengeRequiredError } from '@/lib/api/challenge';
import { optimizeImage } from '@/lib/optimizeImage';
import { useEffect, useState } from 'react';
import { Link } from '@tanstack/react-router';
import userThumbnail from '@/assets/user-thumbnail.png';
import { ConfirmModal } from '@/components/common/ConfirmModal';
import {
  readAllNotifications,
  readNotification,
  removeAllNotifications,
  type NotificationItem,
} from '@/lib/graphql/v3';
import { DisplayDate } from '@/components/common/DisplayDate';
import styles from './NotificationsView.module.css';

export type NotificationsViewProps = {
  filter: 'all' | 'unread';
  initialItems: NotificationItem[];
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

export function NotificationsView({ filter, initialItems }: NotificationsViewProps) {
  const [items, setItems] = useState<NotificationItem[]>(initialItems);
  const [askRemoveAll, setAskRemoveAll] = useState(false);

  useEffect(() => {
    setItems(initialItems);
  }, [initialItems, filter]);

  const handleReadOne = (id: string) => {
    setItems((prev) =>
      filter === 'unread'
        ? prev.filter((item) => item.id !== id)
        : prev.map((item) => (item.id === id ? { ...item, is_read: true } : item)),
    );
    void readNotification([id]).catch(cause => {
      if (cause instanceof ChallengeRequiredError) setItems(items);
    });
  };

  const handleReadAll = async () => {
    setItems((prev) => (filter === 'unread' ? [] : prev.map((item) => ({ ...item, is_read: true }))));
    try {
      await readAllNotifications();
    } catch (cause) {
      if (cause instanceof ChallengeRequiredError) setItems(items);
    }
  };

  const handleRemoveAll = async () => {
    setAskRemoveAll(false);
    setItems([]);
    try {
      await removeAllNotifications();
    } catch (cause) {
      if (cause instanceof ChallengeRequiredError) setItems(items);
    }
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
          <button type="button" className={styles.actionBtn} onClick={() => void handleReadAll()}>
            모두 읽음
          </button>
          <button type="button" className={styles.actionBtn} onClick={() => setAskRemoveAll(true)}>
            모두 삭제
          </button>
        </div>
      </div>

      {items.length === 0 ? (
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
                onClick={() => handleReadOne(item.id)}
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

      <ConfirmModal
        visible={askRemoveAll}
        title="알림 전체 삭제"
        message="모든 알림을 삭제하시겠습니까?"
        confirmLabel="확인"
        cancelLabel="취소"
        destructive
        onCancel={() => setAskRemoveAll(false)}
        onConfirm={() => void handleRemoveAll()}
      />
    </main>
  );
}
