import { graphqlFetch } from './client';
import type { Post } from './types';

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

export async function getPostBySlug(
  username: string,
  urlSlug: string,
  cookieHeader?: string,
): Promise<Post | null> {
  try {
    const data = await graphqlFetch<{ post: Post | null }>({
      endpoint: 'v2',
      query: READ_POST,
      variables: { username, url_slug: urlSlug },
      cookieHeader,
    });
    return data.post;
  } catch {
    return null;
  }
}
