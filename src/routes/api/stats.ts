import { createFileRoute } from '@tanstack/react-router';
import { statsApi } from '@/server/stats';

export const Route = createFileRoute('/api/stats')({
  server: { handlers: { GET: ({ request }) => statsApi(request) } },
});
