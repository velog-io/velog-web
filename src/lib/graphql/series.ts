import { graphqlFetch } from './client';
import type { SeriesDetail } from './types';

const SERIES_FIELDS = `
  id
  name
  user {
    id
    username
    profile {
      id
      display_name
      short_bio
      thumbnail
      profile_links
    }
  }
  series_posts {
    id
    index
    post {
      id
      title
      is_private
      thumbnail
      short_description
      url_slug
      released_at
    }
  }
`;

export const GET_SERIES = `
  query Series($input: GetSeriesInput!) {
    series(input: $input) {
      ${SERIES_FIELDS}
    }
  }
`;

export async function getSeriesDetail(
  input: { username: string; url_slug: string },
  cookieHeader?: string,
): Promise<SeriesDetail | null> {
  const data = await graphqlFetch<{ series: SeriesDetail | null }>({
    query: GET_SERIES,
    variables: { input },
    cookieHeader,
  });
  return data.series;
}
