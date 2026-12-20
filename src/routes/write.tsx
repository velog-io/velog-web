import { noIndexHead } from '@/lib/seo/geo';
import { createFileRoute } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { getRequest } from '@tanstack/react-start/server';
import { WriteEditorScreen } from '@/features/write/WriteEditorScreen';
import { requestViewer } from '@/server/requestViewer';
import { loadWritePage } from '@/features/write/writeApi';

const fetchWriteSSR = createServerFn({ method: 'GET' })
  .validator((data: { id?: string }) => data)
  .handler(async ({ data }) => {
    const req = getRequest();
    const viewer = await requestViewer(req).catch(() => null);
    const user = viewer ? { id: viewer.id, username: viewer.username } : null;
    return loadWritePage(data.id ?? null, user, req.headers.get('cookie') ?? undefined);
  });

export const Route = createFileRoute('/write')({
  validateSearch: (search: Record<string, unknown>): { id?: string } => ({
    id: typeof search.id === 'string' && search.id.length > 0 ? search.id : undefined,
  }),
  loaderDeps: ({ search }) => ({ id: search.id }),
  // Don't initialize an editor session from a cached, older draft.
  gcTime: 0,
  preloadStaleTime: 0,
  loader: {
    staleReloadMode: 'blocking',
    handler: ({ deps }) => fetchWriteSSR({ data: { id: deps.id } }),
  },
  head: ({ loaderData }) => noIndexHead(
    loaderData?.post && !loaderData.post.is_temp ? '포스트 수정 - velog' : '새 글 작성 - velog',
  ),
  component: WriteRoute,
});

function WriteRoute() {
  const loaderData = Route.useLoaderData();
  return <WriteEditorScreen initial={loaderData} />;
}
