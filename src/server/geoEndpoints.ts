import { getPostBySlug } from '../lib/graphql/post';
import type { Post } from '../lib/graphql/types';
import { canonicalPath, deriveDescription, NO_INDEX } from '../lib/seo/geo';
import { createSitemapList, sitemapCacheControl } from './sitemap';
import { isPostDetailPath } from './turnstileGate';

export type GeoOptions = {
  fetchPost?: (username: string, urlSlug: string) => Promise<Post | null>;
  getSitemaps?: () => Promise<string[]>;
};

const cachedSitemaps = createSitemapList();

const robots = (sitemaps: string[]) => `User-agent: *
Allow: /
Disallow: /write
Disallow: /saves
Disallow: /setting
Disallow: /lists
Disallow: /notifications
Disallow: /register
Disallow: /email-login
Disallow: /email-change
Disallow: /unsubscribe
Disallow: /stats
Disallow: /post-stats
Disallow: /api/
Disallow: /proxy/
Disallow: /demo/
Disallow: /success

${sitemaps.map(url => 'Sitemap: ' + url).join('\n')}
# llms.txt: https://velog.io/llms.txt
`;

const llms = `# velog

> Velog (velog.io) is a Korean developer blogging platform where developers share technical articles, tutorials, and project notes.

## Public feeds & discovery

- [Home](https://velog.io/)
- [Trending posts](https://velog.io/trending)
- [Recent posts](https://velog.io/recent)
- [Trending writers](https://velog.io/trending-writers)

## Public content URL patterns

- [Author posts](https://velog.io/@{username}/posts)
- [Post](https://velog.io/@{username}/{url_slug})
- [Series](https://velog.io/@{username}/series/{url_slug})
- [Posts by tag](https://velog.io/tags/{tag})

## Machine-readable Markdown for public posts

- [Markdown URL](https://velog.io/@{username}/{url_slug}.md): Returns YAML frontmatter followed by the original Markdown body for public posts only.
- [Post URL](https://velog.io/@{username}/{url_slug}): Send \`Accept: text/markdown\` for the same representation.

## RSS Feeds

- [All posts](https://v3.velog.io/rss)
- [Author feed](https://v3.velog.io/rss/@{username})

## Policies

- [Terms of service](https://velog.io/policy/terms)
- [Privacy policy](https://velog.io/policy/privacy)
`;

export async function discoveryResponse(
  method: string, path: string, { getSitemaps = cachedSitemaps }: GeoOptions = {},
): Promise<Response | null> {
  if (method !== 'GET' && method !== 'HEAD') return null;
  if (path !== '/robots.txt' && path !== '/llms.txt') return null;
  const body = path === '/robots.txt' ? robots(await getSitemaps()) : llms;
  return new Response(method === 'HEAD' ? null : body, {
    headers: {
      'Content-Type': path === '/robots.txt' ? 'text/plain; charset=utf-8' : 'text/markdown; charset=utf-8',
      'Content-Length': String(Buffer.byteLength(body)),
      'Cache-Control': path === '/robots.txt' ? sitemapCacheControl() : 'public, max-age=3600',
    },
  });
}

export function prefersMarkdown(accept: string | null): boolean {
  if (!accept) return false;
  const quality = new Map<string, number>();
  for (const range of accept.toLowerCase().split(',')) {
    const [type, ...params] = range.split(';').map(part => part.trim());
    const q = params.find(param => /^q\s*=/.test(param));
    const value = q ? Number(q.slice(q.indexOf('=') + 1)) : 1;
    if (value >= 0 && value <= 1) quality.set(type, value);
  }
  const markdown = quality.get('text/markdown') ?? 0;
  const html = quality.get('text/html') ?? quality.get('text/*') ?? quality.get('*/*') ?? 0;
  return markdown > 0 && markdown >= html;
}

function formatMarkdown(post: Post, url: string) {
  const fields = {
    title: post.title,
    author: post.user.profile?.display_name?.trim() || post.user.username,
    username: post.user.username,
    url,
    published_at: post.released_at,
    updated_at: post.updated_at || post.released_at,
    description: post.short_description || deriveDescription(null, post.body, post.title),
  };
  // JSON double-quoted strings are also quoted YAML scalars.
  const lines = Object.entries(fields).map(([key, value]) => key + ': ' + JSON.stringify(value));
  if (post.tags.length) lines.push('tags:', ...post.tags.map(tag => '  - ' + JSON.stringify(tag)));
  if (post.series) lines.push('series: ' + JSON.stringify(post.series.name));
  return ['---', ...lines, '---', '', post.body].join('\n');
}

export async function markdownResponse(
  request: Request, pathname: string, { fetchPost = getPostBySlug }: GeoOptions = {},
): Promise<Response | null> {
  if (request.method !== 'GET' && request.method !== 'HEAD') return null;
  if (!isPostDetailPath(pathname)) return null;
  // Split the validated raw path first. A slug can contain an encoded slash.
  const [, profile, segment] = pathname.split('/');
  const explicit = segment.endsWith('.md');
  if (!explicit && !prefersMarkdown(request.headers.get('accept'))) return null;
  const username = decodeURIComponent(profile.slice(1));
  const slug = decodeURIComponent(explicit ? segment.slice(0, -3) : segment);
  const head = request.method === 'HEAD';
  const headers = new Headers({
    'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', Vary: 'Accept', 'X-Velog-Cache': 'BYPASS',
  });
  let post: Post | null;
  try {
    // Never forward request credentials, even for the post's author.
    post = slug ? await fetchPost(username, slug) : null;
  } catch {
    return new Response(head ? null : 'Bad Gateway', { status: 502, headers });
  }
  if (!post || post.is_private || post.is_temp) {
    return new Response(head ? null : 'Not Found', { status: 404, headers });
  }

  const url = canonicalPath('@' + post.user.username, post.url_slug);
  headers.set('Content-Type', 'text/markdown; charset=utf-8');
  headers.set('X-Robots-Tag', post.user.is_trusted_writer === false ? NO_INDEX.content : 'noindex');
  headers.set('Cache-Control', 'public, max-age=60, s-maxage=300');
  headers.set('Link', '<' + url + '>; rel="canonical"');
  return new Response(head ? null : formatMarkdown(post, url), { headers });
}
