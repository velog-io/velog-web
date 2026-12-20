import { graphqlFetch } from './client';
import type { PartialPost, ProfileLinks, Tag } from './types';

export type TrendingTimeframe = 'day' | 'week' | 'month' | 'year';

export type TrendingWriter = {
  index: number;
  id: string;
  user: {
    id: string;
    username: string;
    profile: {
      display_name: string;
      thumbnail: string | null;
    };
  };
  posts: Array<{
    title: string;
    url_slug: string;
  }>;
};

export type SearchPostsResult = {
  count: number;
  posts: PartialPost[];
};

export type UserFollowInfo = {
  id: string;
  username: string;
  profile: {
    id: string;
    display_name: string;
    short_bio: string;
    thumbnail: string | null;
    profile_links: ProfileLinks | null;
  };
  followers_count: number;
  followings_count: number;
  is_followed: boolean;
};

export type FollowUserItem = {
  id: string;
  userId: string;
  username: string;
  profile: {
    short_bio: string;
    thumbnail: string | null;
    display_name: string;
  };
  is_followed: boolean;
};

export type VelogConfig = {
  title: string | null;
  logo_image: string | null;
};

export type UserSeriesItem = {
  id: string;
  name: string;
  description: string | null;
  url_slug: string;
  thumbnail: string | null;
  updated_at: string;
  posts_count: number;
};

export type UserTagsResult = {
  tags: Tag[];
  posts_count: number;
};

export type NotificationAction = {
  comment?: {
    actor_display_name?: string;
    actor_thumbnail?: string | null;
    actor_username?: string;
    comment_text?: string;
    post_title?: string;
    post_url_slug?: string;
    post_writer_username?: string;
  };
  commentReply?: {
    actor_display_name?: string;
    actor_thumbnail?: string | null;
    actor_username?: string;
    reply_comment_text?: string;
    post_url_slug?: string;
    post_writer_username?: string;
  };
  postLike?: {
    actor_display_name?: string;
    actor_thumbnail?: string | null;
    actor_username?: string;
    post_title?: string;
    post_url_slug?: string;
    post_writer_username?: string;
  };
  follow?: {
    actor_display_name?: string;
    actor_thumbnail?: string | null;
    actor_username?: string;
  };
};

export type NotificationItem = {
  id: string;
  type: string;
  action: NotificationAction | null;
  actor_id: string | null;
  action_id: string | null;
  is_read: boolean;
  created_at: string;
};

export type V3CurrentUser = {
  id: string;
  username: string;
  email: string | null;
  profile: {
    id: string;
    thumbnail: string | null;
    display_name: string;
    short_bio: string;
    profile_links: ProfileLinks | null;
  };
  user_meta: {
    id: string;
    email_notification: boolean;
    email_promotion: boolean;
  } | null;
};

const POST_CARD_FIELDS = `
  id
  title
  short_description
  thumbnail
  likes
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
  is_private
  comments_count
`;

export const TRENDING_POSTS = `
  query trendingPosts($input: TrendingPostsInput!) {
    trendingPosts(input: $input) {
      ${POST_CARD_FIELDS}
    }
  }
`;

export const RECENT_POSTS = `
  query recentPosts($input: RecentPostsInput!) {
    recentPosts(input: $input) {
      ${POST_CARD_FIELDS}
    }
  }
`;

export const FEED_POSTS = `
  query feedPosts($input: FeedPostsInput!) {
    feedPosts(input: $input) {
      ${POST_CARD_FIELDS}
    }
  }
`;

export const TRENDING_WRITERS = `
  query trendingWriters($input: TrendingWritersInput!) {
    trendingWriters(input: $input) {
      index
      id
      user {
        id
        username
        profile {
          display_name
          thumbnail
        }
      }
      posts {
        title
        url_slug
      }
    }
  }
`;

// Some published posts have a null updated_at even though the schema marks it
// non-null, and selecting it fails the whole searchPosts response.
const SEARCH_POST_FIELDS = `
  id
  title
  short_description
  thumbnail
  likes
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
  is_private
  comments_count
  tags
`;

export const SEARCH_POSTS = `
  query searchPosts($input: GetSearchPostsInput!) {
    searchPosts(input: $input) {
      count
      posts {
        ${SEARCH_POST_FIELDS}
      }
    }
  }
`;

export const VELOG_POSTS = `
  query velogPosts($input: GetPostsInput!) {
    posts(input: $input) {
      ${POST_CARD_FIELDS}
      tags
    }
  }
`;

export const GET_USER_FOLLOW_INFO = `
  query getUserFollowInfo($input: GetUserInput!) {
    user(input: $input) {
      id
      username
      profile {
        id
        display_name
        short_bio
        thumbnail
        profile_links
      }
      followers_count
      followings_count
      is_followed
    }
  }
`;

export const GET_VELOG_CONFIG = `
  query velogConfig($input: GetVelogConfigInput!) {
    velogConfig(input: $input) {
      title
      logo_image
    }
  }
`;

export const GET_USER_TAGS = `
  query userTags($input: UserTagsInput!) {
    userTags(input: $input) {
      tags {
        id
        name
        description
        posts_count
        thumbnail
      }
      posts_count
    }
  }
`;

export const GET_USER_SERIES_LIST_V3 = `
  query getUserSeriesList($input: GetUserInput!) {
    user(input: $input) {
      id
      series_list {
        id
        name
        description
        url_slug
        thumbnail
        updated_at
        posts_count
      }
    }
  }
`;

export const GET_USER_ABOUT = `
  query getUserAbout($input: GetUserInput!) {
    user(input: $input) {
      id
      profile {
        id
        about
        display_name
      }
    }
  }
`;

export const UPDATE_ABOUT = `
  mutation updateAbout($input: UpdateAboutInput!) {
    updateAbout(input: $input) {
      id
      about
    }
  }
`;

export const GET_FOLLOWERS = `
  query getFollowers($input: GetFollowInput!) {
    followers(input: $input) {
      id
      userId
      username
      profile {
        short_bio
        thumbnail
        display_name
      }
      is_followed
    }
  }
`;

export const GET_FOLLOWINGS = `
  query getFollowings($input: GetFollowInput!) {
    followings(input: $input) {
      id
      userId
      username
      profile {
        short_bio
        thumbnail
        display_name
      }
      is_followed
    }
  }
`;

export const FOLLOW_USER = `
  mutation follow($input: FollowInput!) {
    follow(input: $input)
  }
`;

export const UNFOLLOW_USER = `
  mutation unfollow($input: UnfollowInput!) {
    unfollow(input: $input)
  }
`;

export const GET_NOTIFICATIONS = `
  query notification($input: NotificationsInput!) {
    notifications(input: $input) {
      id
      type
      action
      actor_id
      action_id
      is_read
      created_at
    }
  }
`;

export const GET_NOT_NOTICE_NOTIFICATION_COUNT = `
  query notNoticeNotificationCount {
    notNoticeNotificationCount
  }
`;

export const READ_NOTIFICATION = `
  mutation readNotication($input: ReadNotificationInput!) {
    readNotification(input: $input)
  }
`;

export const READ_ALL_NOTIFICATIONS = `
  mutation readAllNotifications {
    readAllNotifications
  }
`;

export const REMOVE_ALL_NOTIFICATIONS = `
  mutation removeAllNotifications {
    removeAllNotifications
  }
`;

export const V3_CURRENT_USER = `
  query currentUser {
    currentUser {
      id
      username
      email
      profile {
        id
        thumbnail
        display_name
        short_bio
        profile_links
      }
      user_meta {
        id
        email_notification
        email_promotion
      }
    }
  }
`;

export const UPDATE_PROFILE = `
  mutation updateProfile($input: UpdateProfileInput!) {
    updateProfile(input: $input) {
      id
      display_name
      short_bio
    }
  }
`;

export const UPDATE_THUMBNAIL = `
  mutation updateThumbnail($input: UpdateThumbnailInput!) {
    updateThumbnail(input: $input) {
      id
      thumbnail
    }
  }
`;

export const UPDATE_VELOG_TITLE = `
  mutation updateVelogTitle($input: UpdateVelogTitleInput!) {
    updateVelogTitle(input: $input) {
      id
      title
    }
  }
`;

export const UPDATE_SOCIAL_INFO = `
  mutation updateSocialInfo($input: UpdateSocialInfoInput!) {
    updateSocialInfo(input: $input) {
      id
      profile_links
    }
  }
`;

export const UPDATE_EMAIL_RULES = `
  mutation updateEmailRules($input: UpdateEmailRulesInput!) {
    updateEmailRules(input: $input) {
      email_notification
      email_promotion
    }
  }
`;

export const INITIATE_CHANGE_EMAIL = `
  mutation initiateChangeEmail($input: InitiateChangeEmailInput!) {
    initiateChangeEmail(input: $input)
  }
`;

export const CONFIRM_CHANGE_EMAIL = `
  mutation confirmChangeEmail($input: ConfirmChangeEmailInput!) {
    confirmChangeEmail(input: $input)
  }
`;

export const GET_UNREGISTER_TOKEN = `
  query unregisterToken {
    unregisterToken
  }
`;

export const UNREGISTER = `
  mutation unregister($input: UnregisterInput!) {
    unregister(input: $input)
  }
`;

export const V3_LOGOUT = `
  mutation logout {
    logout
  }
`;

export async function getTrendingPosts(
  input: { timeframe?: TrendingTimeframe; limit?: number; offset?: number },
  cookieHeader?: string,
): Promise<PartialPost[]> {
  const data = await graphqlFetch<{ trendingPosts: PartialPost[] | null }>({
    endpoint: 'v3',
    query: TRENDING_POSTS,
    variables: { input: { timeframe: input.timeframe ?? 'week', limit: input.limit ?? 20, offset: input.offset ?? 0 } },
    cookieHeader,
  });
  if (!Array.isArray(data.trendingPosts)) throw new Error('Invalid GraphQL trendingPosts field');
  return data.trendingPosts;
}

export async function getRecentPosts(
  input: { cursor?: string; limit?: number },
  cookieHeader?: string,
): Promise<PartialPost[]> {
  const data = await graphqlFetch<{ recentPosts: PartialPost[] | null }>({
    endpoint: 'v3',
    query: RECENT_POSTS,
    variables: { input: { cursor: input.cursor, limit: input.limit ?? 20 } },
    cookieHeader,
  });
  if (!Array.isArray(data.recentPosts)) throw new Error('Invalid GraphQL recentPosts field');
  return data.recentPosts;
}

export async function getFeedPosts(
  input: { offset?: number; limit?: number },
  cookieHeader?: string,
): Promise<PartialPost[]> {
  const data = await graphqlFetch<{ feedPosts: PartialPost[] | null }>({
    endpoint: 'v3',
    query: FEED_POSTS,
    variables: { input: { offset: input.offset ?? 0, limit: input.limit ?? 20 } },
    cookieHeader,
  });
  if (!Array.isArray(data.feedPosts)) throw new Error('Invalid GraphQL feedPosts field');
  return data.feedPosts;
}

export async function getTrendingWriters(
  input: { cursor?: number; limit?: number },
  cookieHeader?: string,
): Promise<TrendingWriter[]> {
  const data = await graphqlFetch<{ trendingWriters: TrendingWriter[] | null }>({
    endpoint: 'v3',
    query: TRENDING_WRITERS,
    variables: { input: { cursor: input.cursor ?? 0, limit: input.limit ?? 20 } },
    cookieHeader,
  });
  return data.trendingWriters ?? [];
}

export async function searchPosts(
  input: { keyword: string; username?: string; offset?: number; limit?: number },
  cookieHeader?: string,
): Promise<SearchPostsResult> {
  const data = await graphqlFetch<{
    searchPosts: { count: number; posts: Array<PartialPost & { updated_at?: string | null }> } | null;
  }>({
    endpoint: 'v3',
    query: SEARCH_POSTS,
    variables: {
      input: {
        keyword: input.keyword,
        username: input.username || undefined,
        offset: input.offset ?? 0,
        limit: input.limit ?? 20,
      },
    },
    cookieHeader,
  });
  const result = data.searchPosts ?? { count: 0, posts: [] };
  return {
    count: result.count,
    posts: result.posts.map((post) => ({
      ...post,
      updated_at: post.updated_at || post.released_at,
    })),
  };
}

export async function getUserPosts(
  input: { username: string; tag?: string; cursor?: string; limit?: number },
  cookieHeader?: string,
): Promise<PartialPost[]> {
  const data = await graphqlFetch<{ posts: PartialPost[] | null }>({
    endpoint: 'v3',
    query: VELOG_POSTS,
    variables: {
      input: {
        username: input.username,
        tag: input.tag || undefined,
        cursor: input.cursor,
        limit: input.limit ?? 20,
      },
    },
    cookieHeader,
  });
  return data.posts ?? [];
}

export async function getUserFollowInfo(
  username: string,
  cookieHeader?: string,
): Promise<UserFollowInfo | null> {
  const data = await graphqlFetch<{ user: UserFollowInfo | null }>({
    endpoint: 'v3',
    query: GET_USER_FOLLOW_INFO,
    variables: { input: { username } },
    cookieHeader,
  });
  return data.user ?? null;
}

export async function getVelogConfig(
  username: string,
  cookieHeader?: string,
): Promise<VelogConfig | null> {
  const data = await graphqlFetch<{ velogConfig: VelogConfig | null }>({
    endpoint: 'v3',
    query: GET_VELOG_CONFIG,
    variables: { input: { username } },
    cookieHeader,
  });
  return data.velogConfig ?? null;
}

export async function getUserTags(
  username: string,
  cookieHeader?: string,
): Promise<UserTagsResult> {
  const data = await graphqlFetch<{ userTags: UserTagsResult | null }>({
    endpoint: 'v3',
    query: GET_USER_TAGS,
    variables: { input: { username } },
    cookieHeader,
  });
  return data.userTags ?? { tags: [], posts_count: 0 };
}

export async function getUserSeriesListV3(
  username: string,
  cookieHeader?: string,
): Promise<UserSeriesItem[]> {
  const data = await graphqlFetch<{ user: { series_list: UserSeriesItem[] | null } | null }>({
    endpoint: 'v3',
    query: GET_USER_SERIES_LIST_V3,
    variables: { input: { username } },
    cookieHeader,
  });
  return data.user?.series_list ?? [];
}

export async function getUserAbout(
  username: string,
  cookieHeader?: string,
): Promise<{ id: string; about: string; display_name: string } | null> {
  const data = await graphqlFetch<{
    user: { id: string; profile: { id: string; about: string | null; display_name: string } } | null;
  }>({
    endpoint: 'v3',
    query: GET_USER_ABOUT,
    variables: { input: { username } },
    cookieHeader,
  });
  if (!data.user) return null;
  return {
    id: data.user.id,
    about: data.user.profile.about ?? '',
    display_name: data.user.profile.display_name,
  };
}

export async function updateAbout(about: string, cookieHeader?: string): Promise<string> {
  const data = await graphqlFetch<{ updateAbout: { id: string; about: string } }>({
    endpoint: 'v3',
    query: UPDATE_ABOUT,
    variables: { input: { about } },
    cookieHeader,
  });
  return data.updateAbout.about;
}

export async function getFollowers(
  input: { username: string; cursor?: string; limit?: number },
  cookieHeader?: string,
): Promise<FollowUserItem[]> {
  const data = await graphqlFetch<{ followers: FollowUserItem[] | null }>({
    endpoint: 'v3',
    query: GET_FOLLOWERS,
    variables: { input: { username: input.username, cursor: input.cursor, limit: input.limit ?? 30 } },
    cookieHeader,
  });
  return data.followers ?? [];
}

export async function getFollowings(
  input: { username: string; cursor?: string; limit?: number },
  cookieHeader?: string,
): Promise<FollowUserItem[]> {
  const data = await graphqlFetch<{ followings: FollowUserItem[] | null }>({
    endpoint: 'v3',
    query: GET_FOLLOWINGS,
    variables: { input: { username: input.username, cursor: input.cursor, limit: input.limit ?? 30 } },
    cookieHeader,
  });
  return data.followings ?? [];
}

export async function followUser(followUserId: string, cookieHeader?: string): Promise<boolean> {
  const data = await graphqlFetch<{ follow: boolean }>({
    endpoint: 'v3',
    query: FOLLOW_USER,
    variables: { input: { followUserId } },
    cookieHeader,
  });
  return Boolean(data.follow);
}

export async function unfollowUser(followUserId: string, cookieHeader?: string): Promise<boolean> {
  const data = await graphqlFetch<{ unfollow: boolean }>({
    endpoint: 'v3',
    query: UNFOLLOW_USER,
    variables: { input: { followUserId } },
    cookieHeader,
  });
  return Boolean(data.unfollow);
}

export async function getNotifications(
  input: { is_read?: boolean },
  cookieHeader?: string,
): Promise<NotificationItem[]> {
  const data = await graphqlFetch<{ notifications: NotificationItem[] | null }>({
    endpoint: 'v3',
    query: GET_NOTIFICATIONS,
    variables: { input: { is_read: input.is_read } },
    cookieHeader,
  });
  return data.notifications ?? [];
}

export async function getNotNoticeNotificationCount(cookieHeader?: string): Promise<number> {
  const data = await graphqlFetch<{ notNoticeNotificationCount: number | null }>({
    endpoint: 'v3',
    query: GET_NOT_NOTICE_NOTIFICATION_COUNT,
    cookieHeader,
  });
  return data.notNoticeNotificationCount ?? 0;
}

export async function readNotification(notificationIds: string[], cookieHeader?: string): Promise<boolean> {
  const data = await graphqlFetch<{ readNotification: boolean }>({
    endpoint: 'v3',
    query: READ_NOTIFICATION,
    variables: { input: { notification_ids: notificationIds } },
    cookieHeader,
  });
  return Boolean(data.readNotification);
}

export async function readAllNotifications(cookieHeader?: string): Promise<boolean> {
  const data = await graphqlFetch<{ readAllNotifications: boolean }>({
    endpoint: 'v3',
    query: READ_ALL_NOTIFICATIONS,
    cookieHeader,
  });
  return Boolean(data.readAllNotifications);
}

export async function removeAllNotifications(cookieHeader?: string): Promise<boolean> {
  const data = await graphqlFetch<{ removeAllNotifications: boolean }>({
    endpoint: 'v3',
    query: REMOVE_ALL_NOTIFICATIONS,
    cookieHeader,
  });
  return Boolean(data.removeAllNotifications);
}

export async function getV3CurrentUser(cookieHeader?: string): Promise<V3CurrentUser | null> {
  const data = await graphqlFetch<{ currentUser: V3CurrentUser | null }>({
    endpoint: 'v3',
    query: V3_CURRENT_USER,
    cookieHeader,
  });
  if (data.currentUser === undefined) throw new Error('Missing GraphQL currentUser field');
  return data.currentUser;
}

export async function updateProfile(
  input: { display_name: string; short_bio: string },
  cookieHeader?: string,
): Promise<{ id: string; display_name: string; short_bio: string }> {
  const data = await graphqlFetch<{
    updateProfile: { id: string; display_name: string; short_bio: string };
  }>({
    endpoint: 'v3',
    query: UPDATE_PROFILE,
    variables: { input },
    cookieHeader,
  });
  return data.updateProfile;
}

export async function updateThumbnail(thumbnail: string | null, cookieHeader?: string): Promise<string | null> {
  const data = await graphqlFetch<{ updateThumbnail: { id: string; thumbnail: string | null } }>({
    endpoint: 'v3',
    query: UPDATE_THUMBNAIL,
    variables: { input: { url: thumbnail } },
    cookieHeader,
  });
  return data.updateThumbnail.thumbnail;
}

export async function updateVelogTitle(title: string, cookieHeader?: string): Promise<string> {
  const data = await graphqlFetch<{ updateVelogTitle: { id: string; title: string } }>({
    endpoint: 'v3',
    query: UPDATE_VELOG_TITLE,
    variables: { input: { title } },
    cookieHeader,
  });
  return data.updateVelogTitle.title;
}

export async function updateSocialInfo(
  profileLinks: ProfileLinks,
  cookieHeader?: string,
): Promise<ProfileLinks> {
  const data = await graphqlFetch<{ updateSocialInfo: { id: string; profile_links: ProfileLinks } }>({
    endpoint: 'v3',
    query: UPDATE_SOCIAL_INFO,
    variables: { input: { profile_links: profileLinks } },
    cookieHeader,
  });
  return data.updateSocialInfo.profile_links;
}

export async function updateEmailRules(
  input: { notification: boolean; promotion: boolean },
  cookieHeader?: string,
): Promise<{ email_notification: boolean; email_promotion: boolean }> {
  const data = await graphqlFetch<{
    updateEmailRules: { email_notification: boolean; email_promotion: boolean };
  }>({
    endpoint: 'v3',
    query: UPDATE_EMAIL_RULES,
    variables: { input },
    cookieHeader,
  });
  return data.updateEmailRules;
}

export async function initiateChangeEmail(email: string, cookieHeader?: string): Promise<boolean> {
  const data = await graphqlFetch<{ initiateChangeEmail: boolean }>({
    endpoint: 'v3',
    query: INITIATE_CHANGE_EMAIL,
    variables: { input: { email } },
    cookieHeader,
  });
  return Boolean(data.initiateChangeEmail);
}

export async function confirmChangeEmail(code: string, cookieHeader?: string): Promise<boolean> {
  const data = await graphqlFetch<{ confirmChangeEmail: boolean }>({
    endpoint: 'v3',
    query: CONFIRM_CHANGE_EMAIL,
    variables: { input: { code } },
    cookieHeader,
  });
  return Boolean(data.confirmChangeEmail);
}

export async function getUnregisterToken(cookieHeader?: string): Promise<string> {
  const data = await graphqlFetch<{ unregisterToken: string }>({
    endpoint: 'v3',
    query: GET_UNREGISTER_TOKEN,
    cookieHeader,
  });
  return data.unregisterToken;
}

export async function unregisterUser(token: string, cookieHeader?: string): Promise<boolean> {
  const data = await graphqlFetch<{ unregister: boolean }>({
    endpoint: 'v3',
    query: UNREGISTER,
    variables: { input: { token } },
    cookieHeader,
  });
  return Boolean(data.unregister);
}

export async function logoutV3(cookieHeader?: string): Promise<boolean> {
  const data = await graphqlFetch<{ logout: boolean }>({
    endpoint: 'v3',
    query: V3_LOGOUT,
    cookieHeader,
  });
  return Boolean(data.logout);
}
