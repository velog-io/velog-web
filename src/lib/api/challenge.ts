// Keep only the prompt state. In particular, never queue a body, file or mutation for replay.
let pending = false;
const listeners = new Set<() => void>();

export function subscribeChallenge(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function challengePending() {
  return pending;
}

function setPending(value: boolean) {
  if (pending === value) return;
  pending = value;
  listeners.forEach(listener => listener());
}

export function dismissChallenge() {
  setPending(false);
}

export class ChallengeRequiredError extends Error {
  constructor(message = '접속 인증 후 다시 시도해주세요.', readonly status: 403 | 429 = 403) {
    super(message);
    this.name = 'ChallengeRequiredError';
  }
}

export function checkChallenge(status: number, body: unknown, source: 'graphql' | 'rest' | 'upload') {
  if (typeof window === 'undefined' || (status !== 403 && status !== 429) || !body || typeof body !== 'object') return;
  const { code, errors } = body as { code?: unknown; errors?: unknown };
  const actual = source === 'graphql'
    ? Array.isArray(errors) && errors[0]?.extensions?.code
    : code;
  if (actual !== 'CHALLENGE_REQUIRED') return;

  setPending(true);
  throw new ChallengeRequiredError(source === 'upload' ? '접속 인증 후 이미지를 다시 업로드해주세요.' : undefined, status);
}
