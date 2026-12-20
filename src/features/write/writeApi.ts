import { graphqlFetch } from '@/lib/graphql/client';
import { CREATE_SERIES, EDIT_POST, GET_USER_SERIES_LIST, WRITE_POST } from '@/lib/graphql/post';

export type WriteUser = {
  id: string;
  username: string;
};

export type WriteSeries = {
  id: string;
  name: string;
  url_slug: string;
};

export type EditablePost = {
  id: string;
  title: string;
  body: string;
  tags: string[];
  short_description: string;
  is_private: boolean;
  is_temp: boolean;
  thumbnail: string | null;
  url_slug: string;
  series: { id: string; name: string } | null;
  user: { id: string; username: string } | null;
};

export type WriteLoaderData = {
  postId: string | null;
  user: WriteUser | null;
  post: EditablePost | null;
  seriesList: WriteSeries[];
};

export type SavePostInput = {
  id: string | null;
  title: string;
  body: string;
  tags: string[];
  description: string;
  isTemp: boolean;
  isPrivate: boolean;
  urlSlug: string;
  thumbnail: string | null;
  seriesId: string | null;
};

export type SavedPost = {
  id: string;
  url_slug: string;
  user: { id: string; username: string } | null;
};

const CURRENT_USER = `
  query CurrentUser {
    auth {
      id
      username
    }
  }
`;

const READ_POST_FOR_EDIT = `
  query ReadPostForEdit($id: ID) {
    post(id: $id) {
      id
      title
      tags
      body
      short_description
      is_markdown
      is_private
      is_temp
      thumbnail
      url_slug
      series {
        id
        name
      }
      user {
        id
        username
      }
    }
  }
`;

export async function loadWritePage(request: Request): Promise<WriteLoaderData> {
  const url = new URL(request.url);
  const postId = url.searchParams.get('id');
  const cookieHeader = request.headers.get('cookie') ?? undefined;
  const user = await fetchCurrentUser(cookieHeader);
  const [post, seriesList] = await Promise.all([
    postId && user ? fetchPostForEdit(postId, cookieHeader) : Promise.resolve(null),
    user ? fetchSeriesList(user.username, cookieHeader) : Promise.resolve([]),
  ]);
  const safePost = post && post.id === postId && post.user?.id === user?.id ? post : null;

  return {
    postId,
    user,
    post: safePost,
    seriesList,
  };
}

export async function savePost(input: SavePostInput): Promise<SavedPost> {
  const seriesId = input.seriesId && !input.seriesId.startsWith('local:') ? input.seriesId : null;
  const variables = {
    title: input.title,
    body: input.body,
    tags: input.tags,
    is_markdown: true,
    is_temp: input.isTemp,
    is_private: input.isPrivate,
    url_slug: input.urlSlug,
    thumbnail: input.thumbnail,
    meta: { short_description: input.description },
    series_id: seriesId,
    token: null,
  };

  if (input.id) {
    const data = await graphqlFetch<{ editPost: SavedPost }>({
      query: EDIT_POST,
      variables: { id: input.id, ...variables },
    });
    return data.editPost;
  }

  const data = await graphqlFetch<{ writePost: SavedPost }>({
    query: WRITE_POST,
    variables,
  });
  return data.writePost;
}

export async function createWriteSeries(name: string, urlSlug: string): Promise<WriteSeries> {
  const data = await graphqlFetch<{ createSeries: WriteSeries }>({
    query: CREATE_SERIES,
    variables: { name, url_slug: urlSlug },
  });
  return data.createSeries;
}

async function fetchCurrentUser(cookieHeader?: string): Promise<WriteUser | null> {
  try {
    const data = await graphqlFetch<{ auth: WriteUser | null }>({
      query: CURRENT_USER,
      variables: {},
      cookieHeader,
    });
    if (!data.auth?.id || !data.auth.username) return null;
    return data.auth;
  } catch {
    return null;
  }
}

async function fetchPostForEdit(id: string, cookieHeader?: string): Promise<EditablePost | null> {
  try {
    const data = await graphqlFetch<{ post: EditablePost | null }>({
      query: READ_POST_FOR_EDIT,
      variables: { id },
      cookieHeader,
    });
    if (!data.post?.id) return null;
    return {
      ...data.post,
      title: data.post.title ?? '',
      body: data.post.body ?? '',
      tags: Array.isArray(data.post.tags) ? data.post.tags : [],
      short_description: data.post.short_description ?? '',
      thumbnail: data.post.thumbnail ?? null,
      url_slug: data.post.url_slug ?? '',
      is_private: Boolean(data.post.is_private),
      is_temp: Boolean(data.post.is_temp),
      series: data.post.series ?? null,
      user: data.post.user ?? null,
    };
  } catch {
    return null;
  }
}

async function fetchSeriesList(username: string, cookieHeader?: string): Promise<WriteSeries[]> {
  try {
    const data = await graphqlFetch<{ seriesList: WriteSeries[] | null }>({
      query: GET_USER_SERIES_LIST,
      variables: { username },
      cookieHeader,
    });
    return (data.seriesList ?? []).filter((series) => series?.id && series.name);
  } catch {
    return [];
  }
}
