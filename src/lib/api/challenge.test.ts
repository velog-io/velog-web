import { afterEach, expect, test } from 'bun:test';
import { editComment, removeComment, writeComment } from '@/features/post/commentActions';
import { uploadPostImage } from '@/features/write/imageUpload';
import { graphqlFetch, GraphqlError } from '../graphql/client';
import { checkSocialRedirect } from './auth';
import { ChallengeRequiredError, challengePending, dismissChallenge, subscribeChallenge } from './challenge';
import { ApiError, apiFetch } from './rest';

const originalFetch = globalThis.fetch;
const browser = globalThis as { window?: unknown };
const code = 'CHALLENGE_REQUIRED';
const graphql = { errors: [{ message: 'Challenge required', extensions: { code } }] };
const rest = { code, message: 'Challenge required' };

afterEach(() => {
  delete browser.window;
  globalThis.fetch = originalFetch;
  dismissChallenge();
});

function respond(body: unknown, status: number) {
  globalThis.fetch = (async (_url: RequestInfo | URL) => body === null
    ? new Response(null, { status }) : Response.json(body, { status })) as typeof fetch;
}

test.each([403, 429])('one browser prompt for %i challenges, with no write replay', async status => {
  browser.window = { __VELOG_LOCAL_PROXY__: 1, location: { hostname: 'localhost', origin: 'http://localhost' } };
  const changes: boolean[] = [];
  const unsubscribe = subscribeChallenge(() => changes.push(challengePending()));
  const methods: string[] = [];
  globalThis.fetch = (async (url, init) => {
    methods.push(init?.method ?? 'GET');
    expect(init?.credentials).toBe('include');
    return Response.json(String(url).endsWith('/graphql') ? graphql : rest, { status });
  }) as typeof fetch;
  try {
    const operations = [
      graphqlFetch({ query: 'query Viewer { currentUser { id } }' }),
      graphqlFetch({ query: 'mutation ReadAll { readAllNotifications }' }),
      apiFetch('/api/auth/v3/social/profile'),
      writeComment('post', 'draft', null),
      editComment('post', 'comment', 'edit'),
      removeComment('post', 'comment'),
      uploadPostImage(new File(['test'], 'test.png', { type: 'image/png' })),
    ];
    for (const result of await Promise.allSettled(operations)) {
      expect(result.status).toBe('rejected');
      if (result.status === 'rejected') {
        expect(result.reason).toBeInstanceOf(ChallengeRequiredError);
        expect(result.reason.status).toBe(status);
      }
    }
    expect(changes).toEqual([true]);
    dismissChallenge();
    expect(changes).toEqual([true, false]);
    expect(methods).toEqual(['POST', 'POST', 'GET', 'POST', 'PATCH', 'DELETE', 'POST']);
  } finally {
    unsubscribe();
  }
});

test('requires a challenge status and matching protocol field, including the first GraphQL error only', async () => {
  browser.window = {};
  const forbidden = { name: 'forbidden', message: 'Challenge required' };
  for (const body of [null, forbidden, graphql]) {
    respond(body, 403);
    await expect(apiFetch('/api/example')).rejects.toBeInstanceOf(ApiError);
  }
  respond(rest, 401);
  await expect(apiFetch('/api/example')).rejects.toBeInstanceOf(ApiError);
  for (const body of [null, rest, { errors: [{ extensions: forbidden }, ...graphql.errors] }]) {
    respond(body, 403);
    await expect(graphqlFetch({ query: 'query Test { ok }' })).rejects.toBeInstanceOf(GraphqlError);
  }
  for (const status of [200, 401]) {
    respond(graphql, status);
    await expect(graphqlFetch({ query: 'query Test { ok }' })).rejects.toBeInstanceOf(GraphqlError);
  }
  expect(challengePending()).toBe(false);
});

test('a temporary block or generic 429 does not open a verification prompt', async () => {
  browser.window = {};
  respond({ errors: [{ extensions: { code: 'RATE_LIMIT_BLOCKED' } }] }, 429);
  await expect(graphqlFetch({ query: 'query Test { ok }' })).rejects.toBeInstanceOf(GraphqlError);
  respond({ code: 'RATE_LIMIT_BLOCKED' }, 429);
  await expect(apiFetch('/api/example')).rejects.toBeInstanceOf(ApiError);
  respond(null, 429);
  await expect(apiFetch('/api/example')).rejects.toBeInstanceOf(ApiError);
  expect(challengePending()).toBe(false);
});

test('SSR cannot start a browser challenge', async () => {
  respond(rest, 403);
  await expect(apiFetch('/api/example')).rejects.toBeInstanceOf(ApiError);
  respond(graphql, 403);
  await expect(graphqlFetch({ query: 'query Test { ok }' })).rejects.toBeInstanceOf(GraphqlError);
  expect(challengePending()).toBe(false);
});

test('social sign-in checks a protected operation before producing a navigation URL', async () => {
  browser.window = {};
  const signal = new AbortController().signal;
  respond(graphql, 403);
  await expect(checkSocialRedirect('github', '/write', signal)).rejects.toBeInstanceOf(ChallengeRequiredError);
  expect(challengePending()).toBe(true);
  dismissChallenge();
  globalThis.fetch = (async (url, init) => {
    expect(String(url)).toEndWith('/graphql');
    expect(init?.credentials).toBe('include');
    expect(JSON.parse(String(init?.body)).query).toStartWith('query currentUser');
    return Response.json({ data: { currentUser: null } });
  }) as typeof fetch;
  expect(await checkSocialRedirect('github', '/write', signal)).toEndWith('/social/redirect/github?next=%2Fwrite');
});
