import { forwardSessionCookies, getApiV2Host } from '@/lib/graphql/client';

export class ApiError extends Error {
  readonly status: number;
  readonly body: unknown;

  constructor(message: string, status: number, body?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.body = body;
  }
}

export type SendAuthEmailResponse = {
  registered: boolean;
};

export type GetRegisterTokenResponse = {
  email: string;
  register_token: string;
};

export type RegisterFormData = {
  displayName: string;
  username: string;
  shortBio: string;
};

export type AuthResponse = {
  email: string;
  is_certified: boolean;
  username: string;
  id: string;
  created_at: string;
  updated_at: string;
  profile: {
    fk_user_id: string;
    display_name: string;
    short_bio: string;
    thumbnail: string | null;
    id: string;
    created_at: string;
    updated_at: string;
    profile_links: Record<string, string | undefined> | null;
  };
  tokens: {
    access_token: string;
    refresh_token: string;
  };
};

export type SocialProfile = {
  uid: number;
  email: string;
  name: string;
  thumbnail: string;
  username: string;
};

export type SocialProvider = 'github' | 'google' | 'facebook';

type RequestOptions = {
  method?: 'GET' | 'POST';
  body?: unknown;
  cookieHeader?: string;
};

function errorMessage(body: unknown, status: number): string {
  if (typeof body === 'object' && body && 'message' in body) {
    const message = (body as { message?: unknown }).message;
    if (typeof message === 'string' && message) return message;
  }
  if (typeof body === 'object' && body && 'name' in body) {
    const name = (body as { name?: unknown }).name;
    if (typeof name === 'string' && name) return name;
  }
  return `Request failed with ${status}`;
}

async function apiFetch<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };

  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  if (options.cookieHeader) {
    headers.Cookie = options.cookieHeader;
  }

  const isClient = typeof window !== 'undefined';
  const response = await fetch(`${getApiV2Host()}${path}`, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    credentials: isClient ? 'include' : 'omit',
    cache: 'no-store',
  });

  if (!isClient && options.cookieHeader) await forwardSessionCookies(response.headers);

  const text = await response.text();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = text;
    }
  }

  if (!response.ok) {
    throw new ApiError(errorMessage(parsed, response.status), response.status, parsed);
  }

  return parsed as T;
}

export function sendAuthEmail(
  email: string,
  cookieHeader?: string,
): Promise<SendAuthEmailResponse> {
  return apiFetch<SendAuthEmailResponse>('/api/v2/auth/sendmail', {
    method: 'POST',
    body: { email },
    cookieHeader,
  });
}

export function getRegisterToken(
  code: string,
  cookieHeader?: string,
): Promise<GetRegisterTokenResponse> {
  return apiFetch<GetRegisterTokenResponse>(`/api/v2/auth/code/${encodeURIComponent(code)}`, {
    cookieHeader,
  });
}

export type LocalEmailRegisterInput = {
  registerToken: string;
  form: RegisterFormData;
  cookieHeader?: string;
};

export function localEmailRegister(
  input: LocalEmailRegisterInput,
  cookieHeader?: string,
): Promise<AuthResponse> {
  return apiFetch<AuthResponse>('/api/v2/auth/register/local', {
    method: 'POST',
    body: {
      register_token: input.registerToken,
      form: {
        display_name: input.form.displayName,
        username: input.form.username,
        short_bio: input.form.shortBio,
      },
    },
    cookieHeader: cookieHeader ?? input.cookieHeader,
  });
}

export function emailCodeLogin(code: string, cookieHeader?: string): Promise<AuthResponse> {
  return apiFetch<AuthResponse>(`/api/v2/auth/code/${encodeURIComponent(code)}`, {
    cookieHeader,
  });
}

export function getSocialProfile(cookieHeader?: string): Promise<SocialProfile> {
  return apiFetch<SocialProfile>('/api/v2/auth/social/profile', { cookieHeader });
}

export function socialRegister(
  form: RegisterFormData,
  cookieHeader?: string,
): Promise<AuthResponse> {
  return apiFetch<AuthResponse>('/api/v2/auth/social/register', {
    method: 'POST',
    body: {
      display_name: form.displayName,
      short_bio: form.shortBio,
      username: form.username,
    },
    cookieHeader,
  });
}

export async function logoutApi(cookieHeader?: string): Promise<void> {
  await apiFetch<unknown>('/api/v2/auth/logout', {
    method: 'POST',
    cookieHeader,
  });
}

export function getSocialRedirectUrl(provider: SocialProvider | string, next?: string): string {
  const base = `${getApiV2Host()}/api/v2/auth/social/redirect/${encodeURIComponent(provider)}`;
  if (!next) return base;
  return `${base}?next=${encodeURIComponent(next)}`;
}

export { getApiV2Host };
