import { graphqlFetch } from './client';
import type { Tag } from './types';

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

export async function getTagInfo(name: string, cookieHeader?: string): Promise<Tag | null> {
  const data = await graphqlFetch<{ tag: Tag | null }>({
    query: GET_TAG,
    variables: { name },
    cookieHeader,
  });
  return data.tag;
}
