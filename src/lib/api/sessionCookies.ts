const sessionNames = new Set(['access_token', 'refresh_token', 'is_logged_in', 'register_token']);

// Cookies are shared across localhost ports. Leave unrelated apps' cookies on this machine.
export function localSessionCookies(header: string) {
  return header.split(';').map(part => part.trim())
    .filter(part => sessionNames.has(part.split('=', 1)[0]))
    .join('; ');
}

export function appendSessionCookies(upstream: Headers, outgoing: Headers, plainHttp = false) {
  for (const cookie of upstream.getSetCookie()) {
    if (!sessionNames.has(cookie.split('=', 1)[0])) continue;
    outgoing.append('Set-Cookie', sanitizeSetCookie(cookie, plainHttp));
  }
}

export function sanitizeSetCookie(cookie: string, plainHttp = false): string {
  const parts = cookie.split(';');
  const kept: string[] = [];
  for (let index = 0; index < parts.length; index += 1) {
    const trimmed = (parts[index] ?? '').trim();
    if (!trimmed) continue;
    if (index === 0) {
      kept.push(trimmed);
      continue;
    }
    const eq = trimmed.indexOf('=');
    const key = (eq === -1 ? trimmed : trimmed.slice(0, eq)).trim().toLowerCase();
    const value = eq === -1 ? '' : trimmed.slice(eq + 1).trim();
    if (key === 'domain' || (plainHttp && key === 'secure')) continue;
    if (plainHttp && key === 'samesite') {
      const normalized = value.replace(/^"|"$/g, '');
      // SameSite=None is ignored by browsers unless Secure is set, and Secure
      // cookies are not stored on http://localhost.
      kept.push(normalized.toLowerCase() === 'none' ? 'SameSite=Lax' : trimmed);
      continue;
    }
    kept.push(trimmed);
  }
  return kept.join('; ');
}

const SESSION_COOKIES = ['access_token', 'refresh_token'];

export function hasSessionCookie(cookieHeader: string | null): boolean {
  if (!cookieHeader) return false;
  for (const part of cookieHeader.split(';')) {
    const index = part.indexOf('=');
    const name = (index === -1 ? part : part.slice(0, index)).trim();
    if (SESSION_COOKIES.includes(name)) return true;
  }
  return false;
}
