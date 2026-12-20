export type GraphqlEndpoint = 'v2' | 'v3';

type GraphqlFetchOptions = {
  endpoint?: GraphqlEndpoint;
  query: string;
  variables?: Record<string, unknown>;
  cookieHeader?: string;
};

const DEFAULT_HOSTS: Record<GraphqlEndpoint, string> = {
  v2: 'https://v2.velog.io',
  v3: 'https://v3.velog.io',
};

function readProcessEnv(name: string): string | undefined {
  if (typeof process === 'undefined' || !process.env) return undefined;
  const value = process.env[name];
  if (!value) return undefined;
  return value;
}

function readViteEnv(name: string): string | undefined {
  const env = import.meta.env as Record<string, string | undefined> | undefined;
  const value = env?.[name];
  if (!value) return undefined;
  return value;
}

export function getApiV2Host(): string {
  return (
    readProcessEnv('API_V2_HOST') ||
    readViteEnv('VITE_API_V2_HOST') ||
    DEFAULT_HOSTS.v2
  ).replace(/\/$/, '');
}

function getApiV3Host(): string {
  return (
    readProcessEnv('API_V3_HOST') ||
    readViteEnv('VITE_API_V3_HOST') ||
    DEFAULT_HOSTS.v3
  ).replace(/\/$/, '');
}

function getHost(endpoint: GraphqlEndpoint): string {
  return endpoint === 'v3' ? getApiV3Host() : getApiV2Host();
}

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
  endpoint = 'v2',
  query,
  variables,
  cookieHeader,
}: GraphqlFetchOptions): Promise<T> {
  const host = getHost(endpoint).replace(/\/$/, '');
  const url = `${host}/graphql`;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };

  if (cookieHeader) {
    headers.Cookie = cookieHeader;
  }

  const isClient = typeof window !== 'undefined';

  const response = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify({ query, variables }),
    credentials: isClient ? 'include' : 'omit',
    cache: 'no-store',
  });

  const json = (await response.json().catch(() => null)) as {
    data?: T;
    errors?: Array<{ message?: string }>;
  } | null;

  if (!response.ok) {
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
