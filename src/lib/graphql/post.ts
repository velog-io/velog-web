import { graphqlFetch } from './client';
import type { PartialPost, Post, PostStats, ReadingListType } from './types';

export const READ_POST = `
  query ReadPost($username: String, $url_slug: String) {
    post(username: $username, url_slug: $url_slug) {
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
      liked
      user {
        id
        username
        is_followed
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

export const POST_VIEW = `
  mutation PostView($id: ID!) {
    postView(id: $id)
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

export const REMOVE_POST = `
  mutation RemovePost($id: ID!) {
    removePost(id: $id)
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
    endpoint: 'v3',
    query: liked ? LIKE_POST : UNLIKE_POST,
    variables: { input: { postId } },
  });
  const post = liked ? data.likePost : data.unlikePost;
  if (post?.id !== postId || typeof post.likes !== 'number' || typeof post.is_liked !== 'boolean') {
    throw new Error('Invalid GraphQL post like result');
  }
  return { liked: post.is_liked, likes: post.likes };
}

export const WRITE_COMMENT = `
  mutation WriteComment($post_id: ID!, $text: String!, $comment_id: ID) {
    writeComment(post_id: $post_id, text: $text, comment_id: $comment_id) {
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
  }
`;

export const EDIT_COMMENT = `
  mutation EditComment($id: ID!, $text: String!) {
    editComment(id: $id, text: $text) {
      id
      text
    }
  }
`;

export const REMOVE_COMMENT = `
  mutation RemoveComment($id: ID!) {
    removeComment(id: $id)
  }
`;

export const GET_REPLIES = `
  query ReloadReplies($id: ID!) {
    comment(comment_id: $id) {
      id
      replies {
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
        created_at
        level
        deleted
      }
    }
  }
`;

export const GET_LAST_POST_HISTORY = `
  query GetLastPostHistory($post_id: ID!) {
    lastPostHistory(post_id: $post_id) {
      title
      body
      created_at
    }
  }
`;

export const CREATE_POST_HISTORY = `
  mutation CreatePostHistory(
    $post_id: ID!
    $title: String!
    $body: String!
    $is_markdown: Boolean!
  ) {
    createPostHistory(
      post_id: $post_id
      title: $title
      body: $body
      is_markdown: $is_markdown
    ) {
      id
    }
  }
`;

const WRITE_SERIES_LIST = `
  seriesList(username: $username) {
    id
    url_slug
    name
  }
`;

export const GET_WRITE_SERIES_LIST = `
  query GetWriteSeriesList($username: String!) {
    ${WRITE_SERIES_LIST}
  }
`;

export const GET_PUBLISH_SETTINGS = `
  query GetPublishSettings($username: String) {
    auth {
      id
      is_trusted
    }
    ${WRITE_SERIES_LIST}
  }
`;

export const CREATE_SERIES = `
  mutation CreateSeries($name: String!, $url_slug: String!) {
    createSeries(name: $name, url_slug: $url_slug) {
      id
      name
      url_slug
      created_at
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
  query GetRecommendedPosts($id: ID) {
    post(id: $id) {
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
    variables: { id },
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

export const GET_POST_LIST = `
  query Posts(
    $cursor: ID
    $username: String
    $temp_only: Boolean
    $tag: String
    $limit: Int
  ) {
    posts(
      cursor: $cursor
      username: $username
      temp_only: $temp_only
      tag: $tag
      limit: $limit
    ) {
      ${POST_CARD_FIELDS}
    }
  }
`;

export const GET_READING_LIST = `
  query ReadingList($type: ReadingListOption, $cursor: ID, $limit: Int) {
    readingList(type: $type, cursor: $cursor, limit: $limit) {
      ${POST_CARD_FIELDS}
    }
  }
`;

export const GET_STATS = `
  query GetStats($post_id: ID!) {
    getStats(post_id: $post_id) {
      total
      count_by_day {
        count
        day
      }
    }
  }
`;

export type PostListInput = {
  username?: string;
  temp_only?: boolean;
  tag?: string;
  cursor?: string | null;
  limit?: number;
  cookieHeader?: string;
};

export async function getPostList(
  input: PostListInput = {},
  cookieHeader?: string,
): Promise<PartialPost[]> {
  const data = await graphqlFetch<{ posts: PartialPost[] | null }>({
    endpoint: 'v2',
    query: GET_POST_LIST,
    variables: {
      username: input.username,
      temp_only: input.temp_only,
      tag: input.tag,
      cursor: input.cursor,
      limit: input.limit,
    },
    cookieHeader: cookieHeader ?? input.cookieHeader,
  });
  return data.posts ?? [];
}

export type ReadingListInput = {
  type: ReadingListType;
  cursor?: string | null;
  limit?: number;
  cookieHeader?: string;
};

export async function getReadingList(
  input: ReadingListInput,
  cookieHeader?: string,
): Promise<PartialPost[]> {
  const data = await graphqlFetch<{ readingList: PartialPost[] | null }>({
    endpoint: 'v2',
    query: GET_READING_LIST,
    variables: {
      type: input.type,
      cursor: input.cursor,
      limit: input.limit,
    },
    cookieHeader: cookieHeader ?? input.cookieHeader,
  });
  return data.readingList ?? [];
}

export async function getPostStats(postId: string, cookieHeader?: string): Promise<PostStats> {
  const data = await graphqlFetch<{ getStats: PostStats }>({
    endpoint: 'v2',
    query: GET_STATS,
    variables: { post_id: postId },
    cookieHeader,
  });
  return data.getStats;
}

export async function postView(id: string): Promise<boolean> {
  const data = await graphqlFetch<{ postView: boolean }>({
    endpoint: 'v2',
    query: POST_VIEW,
    variables: { id },
  });
  return data.postView;
}

export async function removePost(id: string, cookieHeader?: string): Promise<boolean> {
  const data = await graphqlFetch<{ removePost: boolean }>({
    endpoint: 'v2',
    query: REMOVE_POST,
    variables: { id },
    cookieHeader,
  });
  return data.removePost;
}

export async function getPostBySlug(
  username: string,
  urlSlug: string,
  cookieHeader?: string,
): Promise<Post | null> {
  const data = await graphqlFetch<{ post: Post | null }>({
    endpoint: 'v2',
    query: READ_POST,
    variables: { username, url_slug: urlSlug },
    cookieHeader,
  });
  if (data.post !== null && !data.post?.id) throw new Error('Invalid GraphQL post field');
  return data.post;
}
