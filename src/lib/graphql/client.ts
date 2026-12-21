import { checkChallenge } from '../api/challenge';
import { requestV3 } from '../api/client';

type GraphqlFetchOptions = {
  query: string;
  variables?: Record<string, unknown>;
  cookieHeader?: string;
  signal?: AbortSignal;
};

export class GraphqlError extends Error {
  constructor(
    message: string,
    readonly errors?: unknown,
  ) {
    super(message);
    this.name = 'GraphqlError';
  }
}

export async function graphqlFetch<T>({
  query,
  variables,
  cookieHeader,
  signal,
}: GraphqlFetchOptions): Promise<T> {
  const { response, requestSignal } = await requestV3('/graphql', {
    method: 'POST',
    body: { query, variables },
    cookieHeader,
    signal,
  });

  const json = (await response.json().catch(() => {
    requestSignal.throwIfAborted();
    return null;
  })) as {
    data?: T;
    errors?: Array<{ message?: string }>;
  } | null;

  if (!response.ok) {
    checkChallenge(response.status, json, 'graphql');
    throw new GraphqlError(
      json?.errors?.[0]?.message ?? `GraphQL request failed with ${response.status}`,
      json?.errors,
    );
  }

  if (json?.errors?.length) {
    throw new GraphqlError(json.errors[0]?.message ?? 'GraphQL error', json.errors);
  }

  if (!json?.data) {
    throw new GraphqlError('GraphQL response did not include data');
  }

  return json.data;
}
