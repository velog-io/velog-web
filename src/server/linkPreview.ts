import { HOME_CATEGORIES, homeCategoryHead } from '../features/home/categories';
import { postPreviewFields } from '../features/post/postMeta';
import { getPostPreview } from '../lib/graphql/post';
import { pageHead } from '../lib/seo/geo';
import { prefersMarkdown } from './geoEndpoints';
import { isPostDetailPath } from './turnstileGate';

// This selects a public representation only. A User-Agent is never proof of identity.
// KakaoTalk can send both facebookexternalhit and kakaotalk-scrap in one request.
const PREVIEW_AGENTS = ['kakaotalk-scrap', 'facebookexternalhit', 'twitterbot', 'slackbot-linkexpanding', 'linkedinbot'];

function categoryPreview({ pathname, searchParams }: URL) {
  const categories = searchParams.getAll('category');
  if (categories.length !== 1) return null;
  const slug = categories[0] === 'cs' ? 'computer-science' : categories[0];
  // Never render arbitrary text from an unverified x- slug in a velog card.
  if (!HOME_CATEGORIES.some(([id]) => id === slug)) return null;
  const path = pathname.replace(/\/$/, '') || '/';
  return homeCategoryHead(path === '/trending' || path === '/trending/week' ? '/' : path, slug);
}

export function matchLinkPreview(request: Request, url: URL) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return;
  const { headers } = request;
  if (headers.has('x-velog-pageview')) return;
  const post = isPostDetailPath(url.pathname);
  if (post ? url.pathname.split('/')[2].endsWith('.md') : !url.searchParams.has('category')) return;
  const tokens = (headers.get('user-agent') ?? '').toLowerCase().split(/[\s();,]+/).map(token => token.split('/', 1)[0]);
  const crawler = PREVIEW_AGENTS.find(name => tokens.includes(name));
  if (!crawler || prefersMarkdown(headers.get('accept'))) return;
  if (post) return { crawler, respond: () => postPreviewResponse(request, url.pathname) };
  const head = categoryPreview(url);
  if (head) return { crawler, respond: () => previewResponse(request, head) };
}

const headers = {
  'Content-Type': 'text/html; charset=utf-8',
  'Cache-Control': 'private, no-store',
  Vary: 'User-Agent, Accept',
};

function previewResponse(request: Request, head: ReturnType<typeof pageHead>) {
  if (request.method === 'HEAD') return new Response(null, { headers });
  const tags = head.meta.map(tag => {
    if (tag.content === undefined) return `<title>${Bun.escapeHTML(tag.title)}</title>`;
    const attr = 'property' in tag ? `property="${tag.property}"` : `name="${tag.name}"`;
    return `<meta ${attr} content="${Bun.escapeHTML(tag.content)}">`;
  });
  const url = head.links.find(link => link.rel === 'canonical')!.href;
  const html = '<!doctype html><html><head><meta charset="utf-8">' + tags.join('') +
    `<link rel="canonical" href="${Bun.escapeHTML(url)}"></head><body></body></html>`;
  return new Response(html, { headers });
}

async function postPreviewResponse(request: Request, pathname: string) {
  const [, profile, slug] = pathname.split('/');
  try {
    const post = await getPostPreview(decodeURIComponent(profile).slice(1), decodeURIComponent(slug), request.signal);
    if (post?.is_private !== false || post.is_temp !== false) {
      return new Response(null, { status: 404, headers });
    }
    return previewResponse(request, pageHead(postPreviewFields(post), []));
  } catch {
    return new Response(null, { status: 502, headers });
  }
}
