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

export async function uploadImageIfConfigured(file: File, refId?: string | null): Promise<string | null> {
  const endpoint = getConfiguredUploadUrl();
  if (!endpoint) return null;
  if (!isImageFile(file) || file.size > 15 * 1024 * 1024) return null;

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'post',
        filename: file.name || 'image.png',
        ...(refId ? { refId } : {}),
      }),
    });
    if (!response.ok) return null;
    const payload = (await response.json()) as SignedUpload & { data?: SignedUpload };
    const signed = payload.signed_url ? payload : payload.data;
    if (!signed?.signed_url || !signed.image_path) return null;

    const uploaded = await fetch(signed.signed_url, {
      method: 'PUT',
      credentials: 'omit',
      headers: { 'Content-Type': file.type || 'application/octet-stream' },
      body: file,
    });
    if (!uploaded.ok) return null;
    return signed.image_path;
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
