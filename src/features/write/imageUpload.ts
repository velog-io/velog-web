type SignedUpload = {
  image_path?: string;
  signed_url?: string;
};

function readProcessEnv(name: string): string | undefined {
  if (typeof process === 'undefined' || !process.env) return undefined;
  const value = process.env[name];
  return value || undefined;
}

function readViteEnv(name: string): string | undefined {
  const env = import.meta.env as Record<string, string | undefined> | undefined;
  const value = env?.[name];
  return value || undefined;
}

export function getConfiguredUploadUrl(): string | null {
  const host =
    readViteEnv('VITE_API_V2_HOST') ||
    readProcessEnv('API_V2_HOST') ||
    readViteEnv('VITE_API_HOST');
  if (!host) return null;
  return `${host.replace(/\/$/, '')}/api/v2/files/create-url`;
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
