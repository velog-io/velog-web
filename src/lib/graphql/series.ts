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
  query Series($username: String, $url_slug: String) {
    series(username: $username, url_slug: $url_slug) {
      ${SERIES_FIELDS}
    }
  }
`;

export const EDIT_SERIES = `
  mutation EditSeries($id: ID!, $name: String!, $series_order: [ID]) {
    editSeries(id: $id, name: $name, series_order: $series_order) {
      ${SERIES_FIELDS}
    }
  }
`;

export const REMOVE_SERIES = `
  mutation RemoveSeries($id: ID!) {
    removeSeries(id: $id)
  }
`;

export type GetSeriesInput = {
  username?: string;
  url_slug?: string;
  cookieHeader?: string;
};

export async function getSeriesDetail(
  input: GetSeriesInput,
  cookieHeader?: string,
): Promise<SeriesDetail | null> {
  const data = await graphqlFetch<{ series: SeriesDetail | null }>({
    endpoint: 'v2',
    query: GET_SERIES,
    variables: {
      username: input.username,
      url_slug: input.url_slug,
    },
    cookieHeader: cookieHeader ?? input.cookieHeader,
  });
  return data.series;
}

export type EditSeriesInput = {
  id: string;
  name: string;
  series_order?: string[] | null;
  cookieHeader?: string;
};

export async function editSeries(
  input: EditSeriesInput,
  cookieHeader?: string,
): Promise<SeriesDetail> {
  const data = await graphqlFetch<{ editSeries: SeriesDetail }>({
    endpoint: 'v2',
    query: EDIT_SERIES,
    variables: {
      id: input.id,
      name: input.name,
      series_order: input.series_order,
    },
    cookieHeader: cookieHeader ?? input.cookieHeader,
  });
  return data.editSeries;
}

export async function removeSeries(id: string, cookieHeader?: string): Promise<boolean> {
  const data = await graphqlFetch<{ removeSeries: boolean }>({
    endpoint: 'v2',
    query: REMOVE_SERIES,
    variables: { id },
    cookieHeader,
  });
  return data.removeSeries;
}
