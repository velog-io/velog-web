import { createContext, useContext } from 'react';
import { graphqlFetch } from './graphql/client';

export type Viewer = {
  id: string;
  username: string;
  profile: { thumbnail: string | null };
};

// null is a confirmed guest. undefined means the lookup is still unresolved.
export const ViewerContext = createContext<Viewer | null | undefined>(undefined);
export const useViewer = () => useContext(ViewerContext);
export const viewerKey = ['viewer'] as const;

export async function fetchViewer(cookieHeader?: string, signal?: AbortSignal): Promise<Viewer | null> {
  const { currentUser } = await graphqlFetch<{ currentUser: Viewer | null }>({
    endpoint: 'v3',
    query: 'query currentUser { currentUser { id username profile { thumbnail } } }',
    cookieHeader,
    signal,
  });
  if (currentUser === null) return null;
  if (!currentUser?.id || !currentUser.username) throw new Error('Invalid current user');
  const { id, username, profile } = currentUser;
  return { id, username, profile: { thumbnail: profile?.thumbnail ?? null } };
}
