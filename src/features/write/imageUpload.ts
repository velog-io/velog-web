import { getApiV2Host, isLocalProxyActive } from '@/lib/graphql/client';

type SignedUpload = {
  image_path?: string;
  signed_url?: string;
};

function readProcessEnv(name: string): string | undefined {
  const proc = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process;
  const value = proc?.env?.[name];
  return value || undefined;
}

function readViteEnv(name: string): string | undefined {
  const env = import.meta.env as Record<string, string | undefined> | undefined;
  const value = env?.[name];
  return value || undefined;
}

export function selectUploadHost(input: {
  viteApiV2Host?: string | null;
  apiV2Host?: string | null;
  viteApiHost?: string | null;
  proxyHost?: string | null;
}): string | null {
  const explicit = [input.viteApiV2Host, input.apiV2Host, input.viteApiHost].find(
    (value) => typeof value === 'string' && value.length > 0,
  );
  const host = explicit || input.proxyHost;
  if (!host) return null;
  return host.replace(/\/$/, '');
}

export const IMAGE_UPLOAD_AUTH_MESSAGE = '이미지 업로드에 실패했습니다. 로그인 상태를 확인해주세요.';
export const IMAGE_UPLOAD_RETRY_MESSAGE = '이미지 업로드에 실패했습니다. 잠시 후 다시 시도해주세요.';

export function imageUploadFailureMessage(input?: {
  status?: number | null;
  network?: boolean;
}): string {
  const status = input?.status ?? null;
  if (input?.network || status === 401 || status === 403 || status == null) {
    return IMAGE_UPLOAD_AUTH_MESSAGE;
  }
  return IMAGE_UPLOAD_RETRY_MESSAGE;
}

export class ImageUploadError extends Error {
  readonly status: number | null;

  constructor(message: string, status: number | null = null) {
    super(message);
    this.name = 'ImageUploadError';
    this.status = status;
  }
}

export function uploadFilename(file: { name?: string | null; type?: string | null }): string {
  const name = file.name?.trim() ?? '';
  if (name && /\.(png|jpe?g|gif|webp|svg|bmp|avif)$/i.test(name)) return name;
  const subtype = (file.type ?? '').split('/')[1]?.split('+')[0]?.toLowerCase() || 'png';
  const ext = subtype === 'jpeg' ? 'jpg' : subtype === 'svg' ? 'svg' : subtype || 'png';
  return `image.${ext}`;
}

export function pastedImageMarker(url: string, alt = 'image'): string {
  return `![${alt}](${url})`;
}

export function pastedImageEdit(
  markdown: string,
  blobUrl: string,
  uploadedUrl: string | null,
): { from: number; to: number; insert: string } | null {
  const target = `](${blobUrl})`;
  const end = markdown.indexOf(target);
  if (end < 0) return null;
  const start = end + 2;
  if (uploadedUrl) return { from: start, to: start + blobUrl.length, insert: uploadedUrl };

  // If the author changed the surrounding syntax, only remove the broken URL.
  const from = markdown.lastIndexOf('![', end);
  if (from < 0 || markdown.slice(from, end).includes('](')) {
    return { from: start, to: start + blobUrl.length, insert: '' };
  }
  return { from, to: end + target.length, insert: '' };
}

export function imagesUnresolved(pending: number, body: string, thumbnail: string | null) {
  return pending > 0 || /\bblob:\S/i.test(body) || /^blob:/i.test(thumbnail ?? '');
}

export function getConfiguredUploadUrl(): string | null {
  const host = selectUploadHost({
    viteApiV2Host: readViteEnv('VITE_API_V2_HOST'),
    apiV2Host: readProcessEnv('API_V2_HOST'),
    viteApiHost: readViteEnv('VITE_API_HOST'),
    proxyHost: isLocalProxyActive() ? getApiV2Host() : null,
  });
  if (!host) return null;
  return `${host}/api/v2/files/create-url`;
}

export function isImageFile(file: File): boolean {
  if (file.type.startsWith('image/')) return true;
  return /\.(png|jpe?g|gif|webp|svg|bmp|avif)$/i.test(file.name);
}

export function imageFilesFromTransfer(data: DataTransfer | null): File[] {
  if (!data) return [];
  const fromFiles = filesFromList(data.files);
  if (fromFiles.length > 0) return fromFiles;
  return filesFromItems(data.items);
}

type UploadFetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

export async function uploadPostImage(
  file: File,
  refId?: string | null,
  fetchImpl: UploadFetch = fetch,
): Promise<string> {
  const endpoint = getConfiguredUploadUrl();
  if (!endpoint) {
    throw new ImageUploadError(imageUploadFailureMessage({ status: 401 }), 401);
  }
  if (!isImageFile(file)) {
    throw new ImageUploadError('이미지 파일만 업로드할 수 있습니다.');
  }
  if (file.size > 15 * 1024 * 1024) {
    throw new ImageUploadError('15MB 이하의 이미지만 업로드할 수 있습니다.');
  }

  let response: Response;
  try {
    response = await fetchImpl(endpoint, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'post',
        filename: uploadFilename(file),
        ...(refId ? { refId } : {}),
      }),
    });
  } catch {
    throw new ImageUploadError(imageUploadFailureMessage({ network: true }));
  }

  if (!response.ok) {
    throw new ImageUploadError(imageUploadFailureMessage({ status: response.status }), response.status);
  }

  let payload: (SignedUpload & { data?: SignedUpload }) | null = null;
  try {
    payload = (await response.json()) as SignedUpload & { data?: SignedUpload };
  } catch {
    throw new ImageUploadError(imageUploadFailureMessage({ status: response.status }), response.status);
  }

  const signed = payload?.signed_url ? payload : payload?.data;
  if (!signed?.signed_url || !signed.image_path) {
    throw new ImageUploadError(imageUploadFailureMessage({ status: response.status }), response.status);
  }

  let uploaded: Response;
  try {
    uploaded = await fetchImpl(signed.signed_url, {
      method: 'PUT',
      credentials: 'omit',
      headers: { 'Content-Type': file.type || 'application/octet-stream' },
      body: file,
    });
  } catch {
    throw new ImageUploadError(imageUploadFailureMessage({ network: true }));
  }
  if (!uploaded.ok) {
    throw new ImageUploadError(imageUploadFailureMessage({ status: uploaded.status }), uploaded.status);
  }
  return signed.image_path;
}

export async function uploadImageIfConfigured(file: File, refId?: string | null): Promise<string | null> {
  try {
    return await uploadPostImage(file, refId);
  } catch {
    return null;
  }
}

function filesFromList(list: FileList | null): File[] {
  if (!list) return [];
  return Array.from(list).filter(isImageFile);
}

function filesFromItems(list: DataTransferItemList | null): File[] {
  if (!list) return [];
  const files: File[] = [];
  for (const item of Array.from(list)) {
    if (item.kind !== 'file') continue;
    const file = item.getAsFile();
    if (file && isImageFile(file)) files.push(file);
  }
  return files;
}
