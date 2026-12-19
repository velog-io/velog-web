import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { Minus, Plus } from 'lucide-react';
import { graphqlFetch } from '@/lib/graphql/client';
import { GET_REPLIES, WRITE_COMMENT } from '@/lib/graphql/post';
import type { Comment } from '@/lib/graphql/types';
import { formatDate } from '@/lib/utils/formatDate';
import styles from './PostComments.module.css';

type PostCommentsProps = {
  postId: string;
  comments: Comment[];
  count: number;
  renderedAt: string;
};

function createId() {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function insertReply(comments: Comment[], parentId: string, reply: Comment): Comment[] {
  return comments.map((comment) => {
    if (comment.id === parentId) {
      return {
        ...comment,
        replies_count: comment.replies_count + 1,
        replies: [...(comment.replies ?? []), reply],
      };
    }
    if (!comment.replies?.length) return comment;
    return {
      ...comment,
      replies: insertReply(comment.replies, parentId, reply),
    };
  });
}

function mergeReplies(comments: Comment[], parentId: string, replies: Comment[]): Comment[] {
  return comments.map((comment) => {
    if (comment.id === parentId) {
      const local = (comment.replies ?? []).filter((reply) => reply.id.startsWith('local-'));
      return { ...comment, replies: [...replies, ...local] };
    }
    if (!comment.replies?.length) return comment;
    return { ...comment, replies: mergeReplies(comment.replies, parentId, replies) };
  });
}

function createLocalComment(text: string, level: number): Comment {
  return {
    id: `local-${createId()}`,
    user: {
      id: 'local-user',
      username: 'me',
      profile: {
        id: 'local-profile',
        thumbnail: null,
        display_name: '나',
      },
    },
    text,
    replies_count: 0,
    replies: [],
    created_at: new Date().toISOString(),
    deleted: false,
    level,
  };
}

function Avatar({ src, name }: { src: string | null | undefined; name: string }) {
  if (src) return <img src={src} alt="" />;
  const letter = name.trim().charAt(0).toUpperCase() || '?';
  return <span aria-hidden="true">{letter}</span>;
}

function CommentBody({
  comment,
  renderedAt,
  postId,
  onReply,
  onLoadReplies,
}: {
  comment: Comment;
  renderedAt: string;
  postId: string;
  onReply: (parentId: string, text: string, parentLevel: number) => void;
  onLoadReplies: (parentId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [reply, setReply] = useState('');
  const user = comment.user;
  const name = user?.profile.display_name || '알 수 없음';
  const replies = comment.replies ?? [];
  const label = comment.replies_count > 0 ? `${comment.replies_count}개의 답글` : '답글 달기';

  if (comment.deleted && comment.replies_count === 0) return null;

  const toggleReplies = () => {
    setOpen((value) => {
      const next = !value;
      if (
        next &&
        replies.length === 0 &&
        comment.replies_count > 0 &&
        !postId.startsWith('demo-') &&
        !comment.id.startsWith('local-')
      ) {
        onLoadReplies(comment.id);
      }
      return next;
    });
  };

  const submitReply = () => {
    const text = reply.trim();
    if (!text) return;
    onReply(comment.id, text, comment.level);
    setReply('');
    setOpen(true);
  };

  return (
    <article className={styles.item}>
      <div className={styles.itemHead}>
        <div className={styles.person}>
          {user ? (
            <Link to={`/@${user.username}/posts` as string} className={styles.avatar}>
              <Avatar src={user.profile.thumbnail} name={name} />
            </Link>
          ) : (
            <span className={styles.avatar}>
              <Avatar src={null} name={name} />
            </span>
          )}
          <div>
            <div className={styles.name}>
              {user ? <Link to={`/@${user.username}/posts` as string}>{name}</Link> : name}
            </div>
            <div className={styles.date}>{formatDate(comment.created_at, new Date(renderedAt))}</div>
          </div>
        </div>
      </div>
      <p className={comment.deleted ? styles.deleted : styles.text}>
        {comment.deleted ? '삭제된 댓글입니다.' : comment.text}
      </p>
      {comment.level < 2 && (
        <button type="button" className={styles.replyToggle} onClick={toggleReplies}>
          {open ? <Minus size={16} /> : <Plus size={16} />}
          {open ? '숨기기' : label}
        </button>
      )}
      {open && (
        <div className={styles.replies}>
          {replies.map((child) => (
            <CommentBody
              key={child.id}
              comment={child}
              renderedAt={renderedAt}
              postId={postId}
              onReply={onReply}
              onLoadReplies={onLoadReplies}
            />
          ))}
          <div className={styles.replyBox}>
            <textarea
              value={reply}
              onChange={(event) => setReply(event.target.value)}
              placeholder="답글을 작성하세요"
              rows={3}
            />
            <div className={styles.actions}>
              <button type="button" className={styles.submit} onClick={submitReply}>
                답글 작성
              </button>
            </div>
          </div>
        </div>
      )}
    </article>
  );
}

export function PostComments({ postId, comments, count, renderedAt }: PostCommentsProps) {
  const [items, setItems] = useState<Comment[]>(() =>
    comments.map((comment) => ({
      ...comment,
      replies: comment.replies ? [...comment.replies] : [],
    })),
  );
  const [total, setTotal] = useState(count);
  const [text, setText] = useState('');

  const publish = (parentId: string | null, value: string, parentLevel = -1) => {
    const comment = createLocalComment(value, parentLevel + 1);
    if (!parentId) {
      setItems((current) => [...current, comment]);
      setTotal((current) => current + 1);
    } else {
      setItems((current) => insertReply(current, parentId, comment));
    }

    if (postId.startsWith('demo-') || parentId?.startsWith('local-')) return;

    void graphqlFetch({
      endpoint: 'v2',
      query: WRITE_COMMENT,
      variables: parentId
        ? { post_id: postId, text: value, comment_id: parentId }
        : { post_id: postId, text: value },
    }).catch(() => {
      // Keep the optimistic comment when the API is unavailable.
    });
  };

  const onLoadReplies = (parentId: string) => {
    void graphqlFetch<{ comment: { replies: Comment[] } | null }>({
      endpoint: 'v2',
      query: GET_REPLIES,
      variables: { id: parentId },
    })
      .then((data) => {
        const replies = data.comment?.replies;
        if (!replies) return;
        setItems((current) => mergeReplies(current, parentId, replies));
      })
      .catch(() => {
        // Local replies stay visible.
      });
  };

  const onWrite = () => {
    const value = text.trim();
    if (!value) return;
    publish(null, value);
    setText('');
  };

  return (
    <section className={styles.comments}>
      <h2>{total}개의 댓글</h2>
      <div className={styles.composer}>
        <textarea
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder="댓글을 작성하세요"
          rows={4}
        />
        <div className={styles.actions}>
          <button type="button" className={styles.submit} onClick={onWrite}>
            댓글 작성
          </button>
        </div>
      </div>
      <div>
        {items.map((comment) => (
          <CommentBody
            key={comment.id}
            comment={comment}
            renderedAt={renderedAt}
            postId={postId}
            onReply={publish}
            onLoadReplies={onLoadReplies}
          />
        ))}
      </div>
    </section>
  );
}
