import { apiFetch, apiNoContent } from '@/lib/api/rest';
import type { Comment } from '@/lib/graphql/types';

export function commentPermissions(comment: Comment, viewerId: string | undefined, authorId: string) {
  const own = !!viewerId && !comment.deleted && viewerId === comment.user?.id;
  return {
    edit: own,
    remove: own || (!!viewerId && !comment.deleted && viewerId === authorId),
  };
}

const commentsPath = '/api/comments/v3';

export async function writeComment(postId: string, text: string, parentId: string | null) {
  const comment = await apiFetch<Comment>(commentsPath, {
    method: 'POST',
    body: { post_id: postId, text, comment_id: parentId },
  });
  if (!comment?.id) throw new Error('Missing comment ID');
  return comment;
}

export async function getReplies(parentId: string) {
  const replies = await apiFetch<Comment[]>(`${commentsPath}/${encodeURIComponent(parentId)}/replies`);
  if (!Array.isArray(replies)) throw new Error('Invalid comment replies');
  return replies;
}

export async function editComment(postId: string, id: string, text: string) {
  if (postId.startsWith('demo-')) return text;
  const comment = await apiFetch<Pick<Comment, 'id' | 'text'>>(`${commentsPath}/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: { text },
  });
  if (comment?.id !== id || comment.text == null) throw new Error('Comment update failed');
  return comment.text;
}

export async function removeComment(postId: string, id: string) {
  if (postId.startsWith('demo-')) return;
  await apiNoContent(`${commentsPath}/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

// A deleted parent remains visible until its last reply is removed.
export function updateComment(items: Comment[], id: string, text: string | null): Comment[] {
  return items.map(item => {
    if (item.id === id) {
      return text === null ? { ...item, deleted: true, user: null, text: null } : { ...item, text };
    }
    if (!item.replies?.length) return item;
    const replies = updateComment(item.replies, id, text);
    const replies_count = item.replies_count - (item.replies.length - replies.length);
    return { ...item, replies, replies_count };
  }).filter(item => !item.deleted || item.replies_count > 0);
}
