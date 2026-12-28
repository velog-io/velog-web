import { graphqlFetch } from './client';
import type { PartialPost, Post, ReadingListType } from './types';

export type PostPreview = Pick<Post,
  'title' | 'short_description' | 'thumbnail' | 'url_slug' | 'is_private' | 'is_temp'
> & { user: { username: string } };

// Link cards never need the viewer's session, post body or comments.
export async function getPostPreview(username: string, urlSlug: string, signal: AbortSignal) {
  const { post } = await graphqlFetch<{ post: PostPreview | null }>({
    query: `
      query PostPreview($input: ReadPostInput!) {
        post(input: $input) {
          title short_description thumbnail url_slug is_private is_temp
          user { username }
        }
      }
    `,
    variables: { input: { username, url_slug: urlSlug } },
    signal,
  });
  return post;
}

export const READ_POST = `
  query ReadPost($input: ReadPostInput!) {
    post(input: $input) {
      id
      title
      released_at
      updated_at
      tags
      body
      short_description
      is_markdown
      is_private
      is_temp
      thumbnail
      comments_count
      url_slug
      likes
      liked: is_liked
      user {
        id
        username
        is_followed
        is_trusted_writer
        profile {
          id
          display_name
          thumbnail
          short_bio
          profile_links
        }
        velog_config {
          title
        }
      }
      comments {
        id
        user {
          id
          username
          profile {
            id
            thumbnail
            display_name
          }
        }
        text
        replies_count
        level
        created_at
        deleted
      }
      series {
        id
        name
        url_slug
        series_posts {
          id
          post {
            id
            title
            url_slug
            user {
              id
              username
            }
          }
        }
      }
      linked_posts {
        previous {
          id
          title
          url_slug
          user {
            id
            username
          }
        }
        next {
          id
          title
          url_slug
          user {
            id
            username
          }
        }
      }
    }
  }
`;

export const WRITE_POST = `
  mutation WritePost($input: WritePostInput!) {
    writePost(input: $input) {
      id
      user { id username }
      url_slug
    }
  }
`;

export const EDIT_POST = `
  mutation EditPost($input: EditPostInput!) {
    editPost(input: $input) {
      id
      user { id username }
      url_slug
    }
  }
`;

export const LIKE_POST = `
  mutation LikePost($input: LikePostInput!) {
    likePost(input: $input) {
      id
      likes
      is_liked
    }
  }
`;

export const UNLIKE_POST = `
  mutation UnlikePost($input: UnlikePostInput!) {
    unlikePost(input: $input) {
      id
      likes
      is_liked
    }
  }
`;

export async function setPostLiked(postId: string, liked: boolean) {
  type Result = { id: string; likes: number | null; is_liked: boolean | null };
  const data = await graphqlFetch<{ likePost?: Result; unlikePost?: Result }>({
    query: liked ? LIKE_POST : UNLIKE_POST,
    variables: { input: { postId } },
  });
  const post = liked ? data.likePost : data.unlikePost;
  if (post?.id !== postId || typeof post.likes !== 'number' || typeof post.is_liked !== 'boolean') {
    throw new Error('Invalid GraphQL post like result');
  }
  return { liked: post.is_liked, likes: post.likes };
}

export const GET_PUBLISH_SETTINGS = `
  query GetPublishSettings {
    currentUser {
      id
      is_trusted
    }
  }
`;

const POST_CARD_FIELDS = `
      id
      title
      short_description
      thumbnail
      user {
        id
        username
        profile {
          id
          thumbnail
          display_name
        }
      }
      url_slug
      released_at
      updated_at
      comments_count
      tags
      is_private
      likes
`;

export const GET_RECOMMENDED_POSTS = `
  query GetRecommendedPosts($input: ReadPostInput!) {
    post(input: $input) {
      recommended_posts {
        ${POST_CARD_FIELDS}
        is_temp
      }
    }
  }
`;

export async function getRecommendedPosts(id: string, signal?: AbortSignal): Promise<PartialPost[]> {
  type Recommendation = PartialPost & { is_temp: boolean };
  const { post } = await graphqlFetch<{
    post: { recommended_posts: Array<Recommendation | null> | null } | null;
  }>({
    query: GET_RECOMMENDED_POSTS,
    variables: { input: { id } },
    signal,
  });
  const seen = new Set([id]);
  return (post?.recommended_posts ?? []).filter((item): item is Recommendation => {
    if (!item?.id || seen.has(item.id) || item.is_temp || item.is_private) return false;
    if (!item.user?.username || !item.url_slug) return false;
    seen.add(item.id);
    return true;
  });
}

export const GET_READING_LIST = `
  query ReadingList($input: ReadingListInput!) {
    readingList(input: $input) {
      ${POST_CARD_FIELDS}
    }
  }
`;

export type ReadingListInput = {
  type: ReadingListType;
  cursor?: string | null;
  limit?: number;
};

export async function getReadingList(
  input: ReadingListInput,
  cookieHeader?: string,
): Promise<PartialPost[]> {
  const data = await graphqlFetch<{ readingList: PartialPost[] | null }>({
    query: GET_READING_LIST,
    variables: { input },
    cookieHeader,
  });
  return data.readingList ?? [];
}

export async function getPostBySlug(
  username: string,
  urlSlug: string,
  cookieHeader?: string,
): Promise<Post | null> {
  const data = await graphqlFetch<{ post: Post | null }>({
    query: READ_POST,
    variables: { input: { username, url_slug: urlSlug } },
    cookieHeader,
  });
  if (data.post !== null && !data.post?.id) throw new Error('Invalid GraphQL post field');
  return data.post;
}
