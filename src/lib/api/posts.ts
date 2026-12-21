import { apiNoContent } from './rest';

export function removePost(id: string): Promise<void> {
  return apiNoContent(`/api/posts/v3/${encodeURIComponent(id)}`, { method: 'DELETE' });
}
