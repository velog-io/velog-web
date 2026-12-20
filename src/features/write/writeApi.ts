import { graphqlFetch } from '@/lib/graphql/client';
import {
  CREATE_POST_HISTORY, CREATE_SERIES, EDIT_POST, GET_LAST_POST_HISTORY,
  GET_PUBLISH_SETTINGS, GET_WRITE_SERIES_LIST, WRITE_POST,
} from '@/lib/graphql/post';

const draftTimeoutMs = 12_000;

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
  updated_at: string;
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

export type PostHistory = {
  title: string;
  body: string;
  created_at: string;
};

export type WriteLoaderData = {
  postId: string | null;
  user: WriteUser | null;
  post: EditablePost | null;
  history: PostHistory | null;
  seriesList: WriteSeries[];
  requiresTurnstile: boolean;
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
  token?: string | null;
};

export type SavedPost = {
  id: string;
  url_slug: string;
  user: { id: string; username: string } | null;
};

const READ_POST_FOR_EDIT = `
  query ReadPostForEdit($id: ID) {
    post(id: $id) {
      id
      updated_at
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

export async function loadWritePage(
  postId: string | null,
  user: WriteUser | null,
  cookieHeader?: string,
): Promise<WriteLoaderData> {
  const [post, settings] = await Promise.all([
    postId && user ? fetchPostForEdit(postId, cookieHeader) : Promise.resolve(null),
    user ? fetchPublishSettings(user.username, cookieHeader) : null,
  ]);
  const safePost = post && post.id === postId && post.user?.id === user?.id ? post : null;

  return {
    postId,
    user,
    post: safePost,
    history: safePost && !safePost.is_temp ? await fetchPostHistory(safePost.id, cookieHeader) : null,
    seriesList: validSeries(settings?.seriesList ?? []),
    requiresTurnstile: !!user && !(settings?.auth?.id === user.id && settings.auth.is_trusted === true),
  };
}

async function fetchPostHistory(postId: string, cookieHeader?: string): Promise<PostHistory | null> {
  try {
    const { lastPostHistory } = await graphqlFetch<{ lastPostHistory: PostHistory | null }>({
      query: GET_LAST_POST_HISTORY,
      signal: AbortSignal.timeout(4000),
      variables: { post_id: postId },
      cookieHeader,
    });
    if (typeof lastPostHistory?.title !== 'string' || typeof lastPostHistory.body !== 'string') return null;
    return lastPostHistory;
  } catch {
    // A failed history lookup must not prevent editing the published post.
    return null;
  }
}

export async function savePostHistory(postId: string, title: string, body: string): Promise<void> {
  const { createPostHistory } = await graphqlFetch<{ createPostHistory: { id: string } | null }>({
    query: CREATE_POST_HISTORY,
    signal: AbortSignal.timeout(draftTimeoutMs),
    variables: { post_id: postId, title, body, is_markdown: true },
  });
  if (!createPostHistory?.id) throw new Error('임시저장 결과를 확인하지 못했습니다.');
}

export async function savePost(input: SavePostInput): Promise<SavedPost> {
  if (!input.title.trim()) throw new Error('제목을 입력해주세요.');
  const seriesId = input.seriesId && !input.seriesId.startsWith('local:') ? input.seriesId : null;
  const variables = {
    ...(input.id ? { id: input.id } : {}),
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
    token: input.isTemp || input.isPrivate ? null : input.token ?? null,
  };

  // v2 forwards just the access token and can swallow errors returned by v3.
  const operation = input.id ? 'editPost' : 'writePost';
  const data = await graphqlFetch<Partial<Record<typeof operation, SavedPost | null>>>({
    endpoint: 'v3',
    query: input.id ? EDIT_POST : WRITE_POST,
    signal: input.isTemp ? AbortSignal.timeout(draftTimeoutMs) : undefined,
    variables: { input: variables },
  });
  const saved = data[operation];
  if (!saved?.id) {
    throw new Error('저장 결과를 확인하지 못했습니다. 다시 시도하기 전에 내 글 목록을 확인해주세요.');
  }
  return saved;
}

function validSeries(items: WriteSeries[]) {
  return items.filter((series) => series?.id && series.name);
}

export async function fetchWriteSeriesList(username: string, signal?: AbortSignal): Promise<WriteSeries[]> {
  const { seriesList } = await graphqlFetch<{ seriesList: WriteSeries[] | null }>({
    query: GET_WRITE_SERIES_LIST,
    variables: { username },
    signal,
  });
  if (!Array.isArray(seriesList)) throw new Error('시리즈 목록을 불러오지 못했습니다.');
  return validSeries(seriesList);
}

export async function createWriteSeries(name: string, urlSlug: string): Promise<WriteSeries> {
  const data = await graphqlFetch<{ createSeries: WriteSeries }>({
    query: CREATE_SERIES,
    variables: { name, url_slug: urlSlug },
  });
  return data.createSeries;
}

async function fetchPostForEdit(id: string, cookieHeader?: string): Promise<EditablePost | null> {
  try {
    const data = await graphqlFetch<{ post: EditablePost | null }>({
      query: READ_POST_FOR_EDIT,
      signal: AbortSignal.timeout(8000),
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

async function fetchPublishSettings(username: string, cookieHeader?: string) {
  try {
    return await graphqlFetch<{
      auth: { id: string; is_trusted: boolean } | null;
      seriesList: WriteSeries[] | null;
    }>({
      query: GET_PUBLISH_SETTINGS,
      signal: AbortSignal.timeout(8000),
      variables: { username },
      cookieHeader,
    });
  } catch {
    return null;
  }
}
