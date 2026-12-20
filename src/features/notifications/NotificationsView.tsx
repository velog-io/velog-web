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
  const action = item.action ?? {};
  if (action.comment) {
    const c = action.comment;
    return {
      actorThumbnail: c.actor_thumbnail ?? null,
      summary: (c.actor_display_name || c.actor_username || '누군가') + '님이 "' + (c.post_title || '포스트') + '"에 댓글을 남겼습니다.',
      quote: c.comment_text,
      href: c.post_writer_username && c.post_url_slug ? '/@' + c.post_writer_username + '/' + c.post_url_slug : '/',
    };
  }
  if (action.commentReply) {
    const r = action.commentReply;
    return {
      actorThumbnail: r.actor_thumbnail ?? null,
      summary: (r.actor_display_name || r.actor_username || '누군가') + '님이 답글을 남겼습니다.',
      quote: r.reply_comment_text,
      href: r.post_writer_username && r.post_url_slug ? '/@' + r.post_writer_username + '/' + r.post_url_slug : '/',
    };
  }
  if (action.postLike) {
    const l = action.postLike;
    return {
      actorThumbnail: l.actor_thumbnail ?? null,
      summary: (l.actor_display_name || l.actor_username || '누군가') + '님이 "' + (l.post_title || '포스트') + '"을 좋아합니다.',
      href: l.post_writer_username && l.post_url_slug ? '/@' + l.post_writer_username + '/' + l.post_url_slug : '/',
    };
  }
  if (action.follow) {
    const f = action.follow;
    return {
      actorThumbnail: f.actor_thumbnail ?? null,
      summary: (f.actor_display_name || f.actor_username || '누군가') + '님이 회원님을 팔로우했습니다.',
      href: f.actor_username ? '/@' + f.actor_username + '/posts' : '/',
    };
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
    void readNotification([id]).catch(() => {});
  };

  const handleReadAll = async () => {
    setItems((prev) => (filter === 'unread' ? [] : prev.map((item) => ({ ...item, is_read: true }))));
    try {
      await readAllNotifications();
    } catch {
      // ignore
    }
  };

  const handleRemoveAll = async () => {
    setAskRemoveAll(false);
    setItems([]);
    try {
      await removeAllNotifications();
    } catch {
      // ignore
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
                  src={desc.actorThumbnail || userThumbnail}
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
