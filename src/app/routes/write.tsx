import { WriteEditorScreen } from '@/features/write/WriteEditorScreen';
import { loadWritePage } from '@/features/write/writeApi';
import type { Route } from './+types/write';

export async function loader({ request }: Route.LoaderArgs) {
  return loadWritePage(request);
}

export function meta() {
  return [{ title: '새 글 작성 - velog' }];
}

export default function WriteRoute({ loaderData }: Route.ComponentProps) {
  return <WriteEditorScreen initial={loaderData} />;
}
