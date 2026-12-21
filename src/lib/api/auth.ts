import { fetchViewer } from '../currentViewer';
import { getApiV3Host } from './client';
import { apiFetch, apiNoContent } from './rest';

export type SocialProvider = 'github' | 'google' | 'facebook';

type SocialProfile = {
  email?: string | null;
  name?: string | null;
  username?: string | null;
};

type RegisterFormData = {
  displayName: string;
  username: string;
  shortBio: string;
};

function registerForm(form: RegisterFormData) {
  return {
    display_name: form.displayName,
    username: form.username,
    short_bio: form.shortBio,
  };
}

export function sendAuthEmail(email: string, cookieHeader?: string) {
  return apiFetch<{ registered: boolean }>('/api/auth/v3/sendmail', {
    method: 'POST',
    body: { email },
    cookieHeader,
  });
}

export type EmailCodeResult =
  | { type: 'login' }
  | { type: 'register'; email: string; register_token: string };

export async function redeemEmailCode(code: string): Promise<EmailCodeResult> {
  const result = await apiFetch<EmailCodeResult>(`/api/auth/v3/code/${encodeURIComponent(code)}`);
  // Login sets session cookies. Keep the raw token pair out of UI state.
  if (result?.type === 'login') return { type: 'login' };
  if (result?.type === 'register' && result.email && result.register_token) {
    return { type: 'register', email: result.email, register_token: result.register_token };
  }
  throw new Error('Invalid email code response');
}

export function localEmailRegister(input: { registerToken: string; form: RegisterFormData }) {
  return apiFetch<{ id: string }>('/api/auth/v3/register/local', {
    method: 'POST',
    body: { register_token: input.registerToken, form: registerForm(input.form) },
  });
}

export function getSocialProfile(cookieHeader?: string) {
  return apiFetch<SocialProfile>('/api/auth/v3/social/profile', { cookieHeader });
}

export function socialRegister(form: RegisterFormData) {
  return apiFetch<{ id: string }>('/api/auth/v3/social/register', {
    method: 'POST',
    body: registerForm(form),
  });
}

export function logoutApi() {
  return apiNoContent('/api/auth/v3/logout', { method: 'POST' });
}

// Check a protected, read-only v3 operation with the browser's cookies before leaving the page.
// The public ping/check endpoints always pass, even with an expired clearance.
export async function checkSocialRedirect(provider: SocialProvider, next: string, signal: AbortSignal) {
  await fetchViewer(undefined, signal);
  signal.throwIfAborted();
  return getSocialRedirectUrl(provider, next);
}

export function getSocialRedirectUrl(provider: SocialProvider, next?: string): string {
  const base = `${getApiV3Host()}/api/auth/v3/social/redirect/${provider}`;
  return next ? `${base}?next=${encodeURIComponent(next)}` : base;
}
