import { optimizeImage } from '@/lib/optimizeImage';
import { useEffect, useLayoutEffect, useRef, useState, type ComponentPropsWithoutRef } from 'react';
import { Link } from '@tanstack/react-router';
import { Minus, Plus } from 'lucide-react';
import { ApiError } from '@/lib/api/rest';
import type { Comment } from '@/lib/graphql/types';
import { DisplayDate } from '@/components/common/DisplayDate';
import { ConfirmModal } from '@/components/common/ConfirmModal';
import { commentPermissions, editComment, getReplies, removeComment, updateComment, writeComment } from './commentActions';
import styles from './PostComments.module.css';

type PostCommentsProps = {
  postId: string;
  viewerId?: string;
  authorId: string;
  comments: Comment[];
  commentHtml?: string[];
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
      const local = (comment.replies ?? []).filter((reply) => !replies.some(item => item.id === reply.id));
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

export async function submitComment(postId: string, text: string, parentId: string | null, level: number) {
  if (postId.startsWith('demo-')) return createLocalComment(text, level);
  return writeComment(postId, text, parentId);
}

function useComposer(onSubmit: (value: string) => Promise<void>, isReply = false) {
  const [text, setText] = useState('');
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');
  const submit = async () => {
    if (pending || !text.trim()) return;
    setPending(true);
    setMessage('');
    try {
      await onSubmit(text.trim());
      setText('');
    } catch (error) {
      setMessage(isReply && error instanceof ApiError && error.status === 404
        ? '답글을 달 댓글을 찾을 수 없습니다. 새로고침 후 확인해주세요.'
        : '댓글 등록에 실패했습니다. 다시 시도해주세요.');
    } finally {
      setPending(false);
    }
  };
  const error = message && <p role="alert">{message}</p>;
  return { text, setText, pending, submit, error };
}

function fitComment(field: HTMLTextAreaElement) {
  field.style.height = 'auto';
  if (field.scrollHeight > field.clientHeight) {
    const borders = field.offsetHeight - field.clientHeight;
    field.style.height = `${field.scrollHeight + borders}px`;
  }
}

function CommentTextarea(props: ComponentPropsWithoutRef<'textarea'>) {
  const ref = useRef<HTMLTextAreaElement>(null);

  // Older browsers need an explicit measurement on edits and when lines rewrap.
  useLayoutEffect(() => {
    if (!CSS.supports('field-sizing', 'content')) fitComment(ref.current!);
  }, [props.value]);

  useLayoutEffect(() => {
    if (CSS.supports('field-sizing', 'content') || typeof ResizeObserver === 'undefined') return;
    const field = ref.current!;
    let width = field.clientWidth;
    const observer = new ResizeObserver(() => {
      if (width === field.clientWidth) return;
      width = field.clientWidth;
      fitComment(field);
    });
    observer.observe(field);
    return () => observer.disconnect();
  }, []);

  return <textarea ref={ref} maxLength={10000} rows={3} {...props} />;
}

function Avatar({ src, name }: { src: string | null | undefined; name: string }) {
  if (src) {
    return <img src={optimizeImage(src)} alt={name} width={54} height={54} loading="lazy" decoding="async" />;
  }
  const letter = name.trim().charAt(0).toUpperCase() || '?';
  return <span aria-hidden="true">{letter}</span>;
}

type Thread = Pick<PostCommentsProps, 'postId' | 'viewerId' | 'authorId' | 'renderedAt'> & {
  initialHtml: Map<string, string>;
  onReply: (parentId: string, text: string, parentLevel: number) => Promise<void>;
  onLoadReplies: (parentId: string) => void;
  onChange: (id: string, text: string | null) => void;
};

// The server renders the initial list. Load the parser only for replies, edits
// and new comments, and show escaped text if the chunk cannot be loaded.
function CommentMarkdown({ text, initialHtml }: { text: string; initialHtml?: string }) {
  const [html, setHtml] = useState(initialHtml);
  useEffect(() => {
    if (initialHtml !== undefined) return;
    let active = true;
    void import('@/lib/markdown/renderCommentMarkdown')
      .then(({ renderCommentMarkdown }) => {
        if (active) setHtml(renderCommentMarkdown(text));
      })
      .catch(() => {
        // Leave the original text visible if the dynamic import fails.
      });
    return () => { active = false; };
  }, [initialHtml, text]);

  if (html === undefined) return <p className={styles.plain}>{text}</p>;
  return <div className={`${styles.text} velog-typography atom-one`} dangerouslySetInnerHTML={{ __html: html }} />;
}

function CommentBody({ comment, thread }: { comment: Comment; thread: Thread }) {
  const { postId, renderedAt, onReply, onLoadReplies, onChange } = thread;
  const can = commentPermissions(comment, thread.viewerId, thread.authorId);
  const [draft, setDraft] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);
  const composer = useComposer(value => onReply(comment.id, value, comment.level), true);
  const user = comment.user;
  const name = user?.profile?.display_name || user?.username || '알 수 없음';
  const replies = comment.replies ?? [];
  const label = comment.replies_count > 0 ? `${comment.replies_count}개의 답글` : '답글 달기';

  if (comment.deleted && comment.replies_count === 0) return null;

  const toggleReplies = () => {
    if (!open && !replies.length && comment.replies_count > 0 && !postId.startsWith('demo-')) {
      onLoadReplies(comment.id);
    }
    setOpen(!open);
  };

  const saveEdit = async () => {
    if (pending || !can.edit || !draft?.trim()) return;
    setPending(true);
    setError('');
    try {
      const text = await editComment(postId, comment.id, draft.trim());
      onChange(comment.id, text);
      setDraft(null);
    } catch {
      setError('댓글을 수정하지 못했습니다. 다시 시도해주세요.');
    } finally {
      setPending(false);
    }
  };

  const confirmRemoval = async () => {
    if (pending || !can.remove) return;
    setConfirming(false);
    setPending(true);
    setError('');
    try {
      await removeComment(postId, comment.id);
      onChange(comment.id, null);
    } catch {
      setError('댓글을 삭제하지 못했습니다. 다시 시도해주세요.');
    } finally {
      setPending(false);
    }
  };

  return (
    <article id={`comment-${comment.id}`} tabIndex={-1} className={styles.item}>
      {!comment.deleted && (
        <div className={styles.itemHead}>
          <div className={styles.person}>
            {user ? (
              <Link rel="author" to={`/@${user.username}/posts` as string} className={styles.avatar} aria-label={`${user.username} 프로필`}>
                <Avatar src={user.profile?.thumbnail ?? null} name={name} />
              </Link>
            ) : (
              <span className={styles.avatar}>
                <Avatar src={null} name={name} />
              </span>
            )}
            <div>
              <div className={styles.name}>
                {user ? <Link rel="author" to={`/@${user.username}/posts` as string}>{name}</Link> : name}
              </div>
              <div className={styles.date}><DisplayDate value={comment.created_at} renderedAt={renderedAt} /></div>
            </div>
          </div>
          {draft === null && can.remove && (
            <div className={styles.manage}>
              {can.edit && (
                <button type="button" disabled={pending} onClick={() => {
                  setError('');
                  setDraft(comment.text ?? '');
                }}>수정</button>
              )}
              <button type="button" disabled={pending} onClick={() => setConfirming(true)}>삭제</button>
            </div>
          )}
        </div>
      )}
      {draft !== null && can.edit ? (
        <div className={styles.composer}>
          <CommentTextarea
            autoFocus
            aria-label="댓글 수정"
            value={draft}
            disabled={pending}
            onChange={event => setDraft(event.target.value)}
          />
          <div className={styles.actions}>
            <button type="button" className={styles.cancel} disabled={pending} onClick={() => {
              setDraft(null);
              setError('');
            }}>취소</button>
            <button type="button" className={styles.submit} disabled={pending || !draft.trim()} onClick={saveEdit}>
              {pending ? '수정 중...' : '댓글 수정'}
            </button>
          </div>
        </div>
      ) : comment.deleted ? (
        <p className={styles.deleted}>삭제된 댓글입니다.</p>
      ) : (
        <CommentMarkdown
          key={comment.text}
          text={comment.text ?? ''}
          initialHtml={thread.initialHtml.get(comment.text ?? '')}
        />
      )}
      {error && <p role="alert" className={styles.error}>{error}</p>}
      {confirming && (
        <ConfirmModal
          visible
          destructive
          title="댓글 삭제"
          message="댓글을 정말로 삭제하시겠습니까?"
          confirmLabel="삭제"
          onCancel={() => setConfirming(false)}
          onConfirm={confirmRemoval}
        />
      )}
      {comment.level < 2 && (
        <button type="button" className={styles.replyToggle} disabled={composer.pending} onClick={toggleReplies}>
          {open ? <Minus size={16} /> : <Plus size={16} />}
          {open ? '숨기기' : label}
        </button>
      )}
      {open && (
        <div className={styles.replies}>
          {replies.map((child) => (
            <CommentBody key={child.id} comment={child} thread={thread} />
          ))}
          <div className={styles.replyBox}>
            <CommentTextarea
              value={composer.text}
              disabled={composer.pending}
              onChange={(event) => composer.setText(event.target.value)}
              placeholder="답글을 작성하세요"
            />
            {composer.error}
            <div className={styles.actions}>
              <button type="button" className={styles.submit} disabled={composer.pending} onClick={composer.submit}>
                답글 작성
              </button>
            </div>
          </div>
        </div>
      )}
    </article>
  );
}

export function PostComments({ postId, viewerId, authorId, comments, commentHtml, count, renderedAt }: PostCommentsProps) {
  // Key by source so edited comments never reuse the old rendering.
  const [initialHtml] = useState(() => {
    const entries = new Map<string, string>();
    comments.forEach(({ text, deleted }, index) => {
      const html = commentHtml?.[index];
      if (text && !deleted && html !== undefined) entries.set(text, html);
    });
    return entries;
  });
  const [items, setItems] = useState<Comment[]>(() =>
    comments.map((comment) => ({
      ...comment,
      replies: comment.replies ? [...comment.replies] : [],
    })),
  );
  const [total, setTotal] = useState(count);
  const publishedId = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (!publishedId.current) return;
    const item = document.getElementById(`comment-${publishedId.current}`);
    publishedId.current = null;
    if (!item) return;
    item.focus({ preventScroll: true });
    item.scrollIntoView({
      block: item.offsetHeight > window.innerHeight ? 'start' : 'center',
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    });
  }, [items]);

  const publish = async (parentId: string | null, value: string, parentLevel = -1) => {
    const comment = await submitComment(postId, value, parentId, parentLevel + 1);
    publishedId.current = comment.id;
    if (!parentId) {
      setItems((current) => [...current, comment]);
    } else {
      setItems((current) => insertReply(current, parentId, comment));
    }
    setTotal((current) => current + 1);
  };
  const composer = useComposer(value => publish(null, value));

  const onLoadReplies = (parentId: string) => {
    void getReplies(parentId)
      .then((replies) => {
        setItems((current) => mergeReplies(current, parentId, replies));
      })
      .catch(() => {
        // Local replies stay visible.
      });
  };

  const thread: Thread = {
    postId, viewerId, authorId, renderedAt, initialHtml, onReply: publish, onLoadReplies,
    onChange(id, text) {
      setItems(current => updateComment(current, id, text));
      if (text === null) setTotal(current => Math.max(0, current - 1));
    },
  };

  return (
    <section className={styles.comments}>
      <h2>{total}개의 댓글</h2>
      <div className={styles.composer}>
        <CommentTextarea
          value={composer.text}
          disabled={composer.pending}
          onChange={(event) => composer.setText(event.target.value)}
          placeholder="댓글을 작성하세요"
          rows={4}
        />
        {composer.error}
        <div className={styles.actions}>
          <button type="button" className={styles.submit} disabled={composer.pending} onClick={composer.submit}>
            댓글 작성
          </button>
        </div>
      </div>
      <div>
        {items.map((comment) => (
          <CommentBody key={comment.id} comment={comment} thread={thread} />
        ))}
      </div>
    </section>
  );
}
