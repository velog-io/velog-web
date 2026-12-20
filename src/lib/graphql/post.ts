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

export const WRITE_POST = `
  mutation WritePost(
    $title: String
    $body: String
    $tags: [String]
    $is_markdown: Boolean
    $is_temp: Boolean
    $is_private: Boolean
    $url_slug: String
    $thumbnail: String
    $meta: JSON
    $series_id: ID
    $token: String
  ) {
    writePost(
      title: $title
      body: $body
      tags: $tags
      is_markdown: $is_markdown
      is_temp: $is_temp
      is_private: $is_private
      url_slug: $url_slug
      thumbnail: $thumbnail
      meta: $meta
      series_id: $series_id
      token: $token
    ) {
      id
      user {
        id
        username
      }
      url_slug
    }
  }
`;

export const EDIT_POST = `
  mutation EditPost(
    $id: ID!
    $title: String
    $body: String
    $tags: [String]
    $is_markdown: Boolean
    $is_temp: Boolean
    $is_private: Boolean
    $url_slug: String
    $thumbnail: String
    $meta: JSON
    $series_id: ID
    $token: String
  ) {
    editPost(
      id: $id
      title: $title
      body: $body
      tags: $tags
      is_markdown: $is_markdown
      is_temp: $is_temp
      is_private: $is_private
      url_slug: $url_slug
      thumbnail: $thumbnail
      meta: $meta
      series_id: $series_id
      token: $token
    ) {
      id
      user {
        id
        username
      }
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
  mutation LikePost($id: ID!) {
    likePost(id: $id) {
      id
      likes
      liked
    }
  }
`;

export const UNLIKE_POST = `
  mutation UnlikePost($id: ID!) {
    unlikePost(id: $id) {
      id
      likes
      liked
    }
  }
`;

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

export const GET_USER_SERIES_LIST = `
  query GetSeriesList($username: String) {
    seriesList(username: $username) {
      id
      url_slug
      name
      created_at
    }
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
    }
  }
`;

export const GET_READING_LIST = `
  query ReadingList($type: ReadingListOption, $cursor: ID, $limit: Int) {
    readingList(type: $type, cursor: $cursor, limit: $limit) {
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
