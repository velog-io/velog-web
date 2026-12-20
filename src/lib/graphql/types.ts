export type ProfileLinks = {
  url?: string;
  email?: string;
  github?: string;
  twitter?: string;
  facebook?: string;
};

export type PostUser = {
  id: string;
  username: string;
  is_followed?: boolean;
  profile: {
    id: string;
    display_name: string;
    thumbnail: string | null;
    short_bio: string;
    profile_links: ProfileLinks;
  };
  velog_config?: {
    title: string | null;
  } | null;
};

export type Comment = {
  id: string;
  user: {
    id: string;
    username: string;
    profile: {
      id: string;
      thumbnail: string | null;
      display_name: string;
    };
  } | null;
  text: string | null;
  replies_count: number;
  replies?: Comment[];
  created_at: string;
  deleted: boolean;
  level: number;
};

export type SeriesPost = {
  id: string;
  post: {
    id: string;
    title: string;
    url_slug: string;
    user: {
      id: string;
      username: string;
    };
  };
};

export type Series = {
  id: string;
  name: string;
  url_slug: string;
  created_at?: string;
  series_posts?: SeriesPost[];
};

export type LinkedPost = {
  id: string;
  title: string;
  url_slug: string;
  user: {
    id: string;
    username: string;
  };
};

export type LinkedPosts = {
  previous: LinkedPost | null;
  next: LinkedPost | null;
};

export type Post = {
  id: string;
  title: string;
  body: string;
  thumbnail: string | null;
  is_markdown: boolean;
  is_temp: boolean;
  is_private: boolean;
  url_slug: string;
  likes: number;
  liked: boolean;
  views?: number;
  released_at: string;
  created_at?: string;
  updated_at: string;
  short_description: string;
  tags: string[];
  comments: Comment[];
  comments_count: number;
  user: PostUser;
  series: Series | null;
  linked_posts: LinkedPosts;
};

export type PartialPost = {
  id: string;
  title: string;
  short_description: string;
  thumbnail: string | null;
  user: PostUser;
  url_slug: string;
  is_private: boolean;
  released_at: string;
  updated_at: string;
  tags: string[];
  comments_count: number;
  likes: number;
};

export type Tag = {
  id: string;
  name: string;
  description: string | null;
  thumbnail: string | null;
  posts_count: number;
};

export type TagSort = 'trending' | 'alphabetical';

export type ReadingListType = 'LIKED' | 'READ';

export type DailyStat = {
  count: number;
  day: string;
};

export type PostStats = {
  total: number;
  count_by_day: DailyStat[];
};

export type SeriesPostPreview = {
  id: string;
  index: number;
  post: {
    id: string;
    title: string;
    is_private?: boolean;
    thumbnail: string | null;
    short_description: string;
    url_slug: string;
    released_at: string;
  };
};

export type SeriesDetail = {
  id: string;
  name: string;
  user: {
    id: string;
    username: string;
    profile: {
      id: string;
      display_name: string;
      short_bio: string;
      thumbnail: string | null;
      profile_links: ProfileLinks;
    };
  };
  series_posts: SeriesPostPreview[];
};

export type CurrentUser = {
  id: string;
  username: string;
  email: string | null;
  is_trusted: boolean;
  profile: {
    id: string;
    thumbnail: string | null;
    display_name: string;
  };
};
