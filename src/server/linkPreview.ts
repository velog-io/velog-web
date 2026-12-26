import { postPreviewFields } from '../features/post/postMeta';
import { getPostPreview } from '../lib/graphql/post';
import { pageHead } from '../lib/seo/geo';
import { prefersMarkdown } from './geoEndpoints';
import { isPostDetailPath } from './turnstileGate';

// This selects a public representation only. A User-Agent is never proof of identity.
// KakaoTalk can send both facebookexternalhit and kakaotalk-scrap in one request.
const PREVIEW_AGENTS = ['kakaotalk-scrap', 'facebookexternalhit', 'twitterbot', 'slackbot-linkexpanding'];

export function linkPreviewAgent(request: Request, pathname: string) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return;
  if (!isPostDetailPath(pathname) || pathname.split('/')[2].endsWith('.md')) return;
  const { headers } = request;
  if (headers.has('x-velog-pageview')) return;
  const tokens = (headers.get('user-agent') ?? '').toLowerCase().split(/[\s();,]+/).map(token => token.split('/', 1)[0]);
  const agent = PREVIEW_AGENTS.find(name => tokens.includes(name));
  if (agent && !prefersMarkdown(headers.get('accept'))) return agent;
}

export async function linkPreviewResponse(request: Request, pathname: string) {
  const headers = {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'private, no-store',
    Vary: 'User-Agent, Accept',
  };
  const [, profile, slug] = pathname.split('/');
  try {
    const post = await getPostPreview(decodeURIComponent(profile).slice(1), decodeURIComponent(slug), request.signal);
    if (post?.is_private !== false || post.is_temp !== false) {
      return new Response(null, { status: 404, headers });
    }
    if (request.method === 'HEAD') return new Response(null, { headers });

    const fields = postPreviewFields(post);
    const tags = pageHead(fields, []).meta.map(tag => {
      if (tag.content === undefined) return `<title>${Bun.escapeHTML(tag.title)}</title>`;
      const attr = 'property' in tag ? `property="${tag.property}"` : `name="${tag.name}"`;
      return `<meta ${attr} content="${Bun.escapeHTML(tag.content)}">`;
    });
    const html = '<!doctype html><html><head><meta charset="utf-8">' + tags.join('') +
      `<link rel="canonical" href="${Bun.escapeHTML(fields.url)}"></head><body></body></html>`;
    return new Response(html, { headers });
  } catch {
    return new Response(null, { status: 502, headers });
  }
}
