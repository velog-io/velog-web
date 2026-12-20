type ImageUrl = string | null | undefined;

// Width-based resizing is disabled on velcdn.
export function optimizeImage<T extends ImageUrl>(url: T, width?: number): T extends string ? string : T;
export function optimizeImage(url: ImageUrl, _width?: number): ImageUrl {
  if (
    !url ||
    (!url.includes('https://images.velog.io') && !url.includes('https://media.vlpt.us')) ||
    url.includes('?') ||
    url.includes('.svg')
  ) return url;

  const rewritten = url.replace('://images.velog.io', '://velog.velcdn.com');
  const start = rewritten.lastIndexOf('/') + 1;
  try {
    // Backblaze B2 expects the filename encoded as a single path component.
    return rewritten.slice(0, start) + encodeURIComponent(decodeURI(rewritten.slice(start)));
  } catch {
    return rewritten;
  }
}

function optimizeTag(tag: string) {
  // Consume quoted attributes whole so alt text and data-src stay intact.
  return tag.replace(/(\ssrc\s*=\s*)?("[^"]*"|'[^']*')/gi, (attribute, prefix, quoted) => {
    if (!prefix || !quoted.slice(1).startsWith('https://images.velog.io/')) return attribute;
    return prefix + quoted[0] + optimizeImage(quoted.slice(1, -1)) + quoted[0];
  });
}

// Match code first so examples in fenced blocks and inline code pass through.
const fencedCode = /^ {0,3}(?<fence>`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^ {0,3}\k<fence>[`~]*[ \t]*$|(?![\s\S]))/;
const inlineCode = /(?<ticks>`+)[^`\n]*\k<ticks>/;
const markdownImage = /(!\[[^\]\n]*\]\()(https:\/\/images\.velog\.io\/[^)\n]*?)(\s+"[^"\n]*"|\s+'[^'\n]*')?\)/;
const htmlImage = /<img\s(?:[^"'>]|"[^"]*"|'[^']*')*>/;
const postTokens = new RegExp(
  [fencedCode, inlineCode, markdownImage, htmlImage].map(pattern => pattern.source).join('|'),
  'gim',
);

export function optimizeImagesFromPost(markdown: string): string;
export function optimizeImagesFromPost<T>(markdown: T): T extends string ? string : T;
export function optimizeImagesFromPost(markdown: unknown) {
  if (typeof markdown !== 'string' || !markdown.includes('https://images.velog.io')) return markdown;
  return markdown.replace(postTokens, (match, fence, inline, prefix, url, title = '') => {
    if (fence || inline) return match;
    if (!prefix) return optimizeTag(match);
    return prefix + optimizeImage(url) + title + ')';
  });
}
