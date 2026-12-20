import { graphqlFetch } from './client';
import type { CurrentUser } from './types';

export const GET_CURRENT_USER = `
  query CurrentUser {
    auth {
      id
      username
      email
      is_trusted
      profile {
        id
        thumbnail
        display_name
      }
    }
  }
`;

export const LOGOUT = `
  mutation Logout {
    logout
  }
`;

export async function getCurrentUser(cookieHeader?: string): Promise<CurrentUser | null> {
  const data = await graphqlFetch<{ auth: CurrentUser | null }>({
    endpoint: 'v2',
    query: GET_CURRENT_USER,
    cookieHeader,
  });
  return data.auth;
}

export async function logoutUser(cookieHeader?: string): Promise<boolean> {
  const data = await graphqlFetch<{ logout: boolean }>({
    endpoint: 'v2',
    query: LOGOUT,
    cookieHeader,
  });
  return Boolean(data.logout);
}
