import { isImageFile, uploadPostImage } from '@/lib/api/imageUpload';

export { IMAGE_UPLOAD_AUTH_MESSAGE, uploadPostImage } from '@/lib/api/imageUpload';

export function pastedImageMarker(url: string, alt = 'image'): string {
  return `![${alt}](${url})`;
}

export function pastedImageEdit(
  markdown: string,
  blobUrl: string,
  uploadedUrl: string | null,
  selected = '',
): { from: number; to: number; insert: string } | null {
  const target = `](${blobUrl})`;
  const end = markdown.indexOf(target);
  if (end < 0) return null;
  const start = end + 2;
  if (uploadedUrl) return { from: start, to: start + blobUrl.length, insert: uploadedUrl };

  // The placeholder temporarily wraps the original selection as its alt text.
  // If the author edited the marker in the meantime, remove only the broken URL.
  const marker = pastedImageMarker(blobUrl, selected || 'image');
  const to = end + target.length;
  if (markdown.endsWith(marker, to)) return { from: to - marker.length, to, insert: selected };
  return { from: start, to: start + blobUrl.length, insert: '' };
}

export function imagesUnresolved(pending: number, body: string, thumbnail: string | null) {
  return pending > 0 || /\bblob:\S/i.test(body) || /^blob:/i.test(thumbnail ?? '');
}

export function imageFilesFromTransfer(data: DataTransfer | null): File[] {
  if (!data) return [];
  const fromFiles = filesFromList(data.files);
  if (fromFiles.length > 0) return fromFiles;
  return filesFromItems(data.items);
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
