import { graphqlFetch } from '@/lib/graphql/client';
import { EDIT_COMMENT, REMOVE_COMMENT } from '@/lib/graphql/post';
import type { Comment } from '@/lib/graphql/types';

export function commentPermissions(comment: Comment, viewerId: string | undefined, authorId: string) {
  const own = !!viewerId && !comment.deleted && viewerId === comment.user?.id;
  return {
    edit: own,
    remove: own || (!!viewerId && !comment.deleted && viewerId === authorId),
  };
}

export async function editComment(postId: string, id: string, text: string) {
  if (postId.startsWith('demo-')) return text;
  const { editComment } = await graphqlFetch<{ editComment: Pick<Comment, 'id' | 'text'> | null }>({
    query: EDIT_COMMENT,
    variables: { id, text },
  });
  if (editComment?.id !== id || editComment.text == null) throw new Error('Comment update failed');
  return editComment.text;
}

export async function removeComment(postId: string, id: string) {
  if (postId.startsWith('demo-')) return;
  const { removeComment } = await graphqlFetch<{ removeComment: boolean | null }>({
    query: REMOVE_COMMENT,
    variables: { id },
  });
  if (removeComment !== true) throw new Error('Comment removal failed');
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
