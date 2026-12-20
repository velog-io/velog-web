import { graphqlFetch } from './client';
import type { Tag, TagSort } from './types';

export const GET_TAGS = `
  query Tags($sort: String!, $cursor: ID, $limit: Int) {
    tags(sort: $sort, cursor: $cursor, limit: $limit) {
      id
      name
      description
      posts_count
      thumbnail
    }
  }
`;

export const GET_TAG = `
  query Tag($name: String!) {
    tag(name: $name) {
      id
      name
      description
      posts_count
      thumbnail
    }
  }
`;

export type GetTagsInput = {
  sort: TagSort;
  cursor?: string | null;
  limit?: number;
  cookieHeader?: string;
};

export async function getTags(input: GetTagsInput, cookieHeader?: string): Promise<Tag[]> {
  const data = await graphqlFetch<{ tags: Tag[] | null }>({
    endpoint: 'v2',
    query: GET_TAGS,
    variables: {
      sort: input.sort,
      cursor: input.cursor,
      limit: input.limit,
    },
    cookieHeader: cookieHeader ?? input.cookieHeader,
  });
  return data.tags ?? [];
}

export async function getTagInfo(name: string, cookieHeader?: string): Promise<Tag | null> {
  const data = await graphqlFetch<{ tag: Tag | null }>({
    endpoint: 'v2',
    query: GET_TAG,
    variables: { name },
    cookieHeader,
  });
  return data.tag;
}
