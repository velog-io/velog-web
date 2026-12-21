// Email links often open in another tab. Only remember the intent, never the email or code.
const key = 'velog:unsubscribe-after-login';

export function rememberEmailLogin(path: string) {
  try {
    if (path === '/unsubscribe') localStorage.setItem(key, String(Date.now() + 10 * 60_000));
    else localStorage.removeItem(key);
  } catch {
    // Login still works if browser storage is unavailable.
  }
}

export function emailLoginDestination() {
  try {
    const expires = Number(localStorage.getItem(key));
    localStorage.removeItem(key);
    if (expires > Date.now()) return '/unsubscribe';
  } catch {
    // Fall back to the usual destination.
  }
  return '/';
}
