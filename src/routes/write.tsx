import { noIndexHead } from '@/lib/seo/geo';
import { createFileRoute } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { getRequest } from '@tanstack/react-start/server';
import { WriteEditorScreen } from '@/features/write/WriteEditorScreen';
import { loadWritePage } from '@/features/write/writeApi';

const fetchWriteSSR = createServerFn({ method: 'GET' })
  .validator((data: { id?: string }) => data)
  .handler(async ({ data }) => {
    const req = getRequest();
    const url = new URL(req.url);
    url.searchParams.delete('id');
    if (data.id) {
      url.searchParams.set('id', data.id);
    }
    const syntheticReq = new Request(url.toString(), { headers: req.headers });
    return loadWritePage(syntheticReq);
  });

export const Route = createFileRoute('/write')({
  validateSearch: (search: Record<string, unknown>): { id?: string } => ({
    id: typeof search.id === 'string' && search.id.length > 0 ? search.id : undefined,
  }),
  loaderDeps: ({ search }) => ({ id: search.id }),
  loader: ({ deps }) => fetchWriteSSR({ data: { id: deps.id } }),
  head: () => noIndexHead('새 글 작성 - velog'),
  component: WriteRoute,
});

function WriteRoute() {
  const loaderData = Route.useLoaderData();
  return <WriteEditorScreen initial={loaderData} />;
}
