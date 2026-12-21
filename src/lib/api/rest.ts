import { checkChallenge } from './challenge';
import { requestV3, type ApiOptions } from './client';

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

async function request(path: string, options: ApiOptions) {
  const { response, requestSignal } = await requestV3(path, options);
  if (!response.ok) {
    const body: unknown = await response.json().catch(() => {
      requestSignal.throwIfAborted();
      return null;
    });
    checkChallenge(response.status, body, 'rest');
    throw new ApiError(errorMessage(body, response.status), response.status, body);
  }
  return response;
}

export async function apiFetch<T>(path: string, options: ApiOptions = {}): Promise<T> {
  const response = await request(path, options);
  return response.json() as Promise<T>;
}

export async function apiNoContent(path: string, options: ApiOptions): Promise<void> {
  const response = await request(path, options);
  if (response.status !== 204) throw new ApiError('Expected an empty response', response.status);
}
