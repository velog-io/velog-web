import { parsePeriod, type StatsResponse } from '../features/stats/model';
import { graphqlFetch } from '../lib/graphql/client';
import { requestViewer } from './requestViewer';
import { createStatsCache } from './statsCache';
import { fetchStats } from './analytics';

type StatsPost = { id: string; title: string; url_slug: string; user: { id: string; username: string } | null };

async function findPost(request: Request, username: string, id: string | null, slug: string | null) {
  const { post } = await graphqlFetch<{ post: StatsPost | null }>({
    query: id
      ? 'query StatsPost($id: ID) { post(id: $id) { id title url_slug user { id username } } }'
      : 'query StatsPost($username: String, $slug: String) { post(username: $username, url_slug: $slug) { id title url_slug user { id username } } }',
    variables: id ? { id } : { username, slug },
    cookieHeader: request.headers.get('cookie') ?? undefined,
    signal: AbortSignal.any([request.signal, AbortSignal.timeout(5000)]),
  });
  return post;
}

function json(status: number, body: StatsResponse | { error: string }) {
  return Response.json(body, { status, headers: {
    'Cache-Control': 'private, no-store', Vary: 'Cookie', 'X-Robots-Tag': 'noindex',
  } });
}

// The embedded dashboard uses its own API. Keep the legacy GA reports disabled.
const services = { enabled: false, requestViewer, findPost, read: createStatsCache(fetchStats) };

export async function statsApi(request: Request, deps = services) {
  if (!deps.enabled) return json(404, { error: 'STATS_DISABLED' });
  let stage = 'session';
  try {
    const viewer = await deps.requestViewer(request);
    if (!viewer) return json(401, { error: 'LOGIN_REQUIRED' });
    const params = new URL(request.url).searchParams;
    const id = params.get('postId');
    const slug = params.get('slug');
    const view = params.get('view');
    const period = parsePeriod(Object.fromEntries(params));
    if (!period || (view !== null && view !== 'posts' && view !== 'summary' && view !== 'rankings') ||
        (view === 'posts' && (id !== null || slug !== null)) || (id !== null && slug !== null) ||
        [...params.keys()].some(key => !['postId', 'slug', 'days', 'view', 'startDate', 'endDate'].includes(key) || params.getAll(key).length !== 1) ||
        (id !== null && !/^[\w-]{1,128}$/.test(id)) ||
        (slug !== null && (!slug || slug.length > 512 || /[/\\?#]/.test(slug) || slug === '.' || slug === '..'))) {
      return json(400, { error: 'INVALID_FILTER' });
    }
    let post = null;
    let postId: string | undefined;
    if (id || slug) {
      stage = 'post';
      const item = await deps.findPost(request, viewer.username, id, slug);
      if (!item?.url_slug || item.user?.id !== viewer.id || item.user.username !== viewer.username ||
          (id && item.id !== id) || (slug && item.url_slug !== slug)) {
        return json(404, { error: 'POST_NOT_FOUND' });
      }
      postId = item.id;
      post = { title: item.title, slug: item.url_slug };
    }
    stage = 'analytics';
    const { report, updatedAt } = await deps.read({ viewerId: viewer.id, postId }, {
      username: viewer.username, slug: post?.slug, ...period,
      view: view ?? undefined,
    });
    return json(200, { ...report, viewerId: viewer.id, post, updatedAt });
  } catch (error) {
    const reason = error instanceof Error && error.name === 'TimeoutError' ? 'timeout' : 'unavailable';
    console.warn('[velog-web] stats', stage, reason);
    return json(503, { error: 'STATS_UNAVAILABLE' });
  }
}
