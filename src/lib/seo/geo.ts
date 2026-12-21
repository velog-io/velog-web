import { buildSocialLinks, socialId } from '@/features/velog/socialLinks';
import type { ProfileLinks } from '@/lib/graphql/types';

export const SITE = 'https://velog.io';
export const DEFAULT_IMAGE = 'https://images.velog.io/velog.png';
export const SITE_DESCRIPTION = '개발자들을 위한 블로그 서비스. 어디서 글 쓸지 고민하지 말고 벨로그에서 시작하세요.';
export const OG_DEFAULTS = [
  { property: 'og:site_name', content: 'velog' },
  { property: 'og:locale', content: 'ko_KR' },
];

function decodeSegment(segment: string) {
  try {
    return decodeURIComponent(segment);
  } catch {
    // A literal percent sign is valid in a slug.
    return segment;
  }
}

// Request origins (including local proxies) never determine the public identity.
export function buildCanonicalUrl(pathname: string, _siteUrl?: string): string {
  const path = pathname.replace(/^https?:\/\/[^/?#]*/i, '').split(/[?#]/, 1)[0];
  return canonicalPath(...path.split('/').map(decodeSegment));
}

// Router params and GraphQL slugs are decoded. Encode them before joining so
// literal '/', '#', '?' and even '%23' remain part of a single segment.
export function canonicalPath(...segments: string[]) {
  const path = segments.filter(Boolean).map(segment => encodeURIComponent(segment).replace(/^%40/, '@'));
  return SITE + '/' + path.join('/');
}

export function serializeJsonLd(data: unknown): string {
  return (JSON.stringify(data) ?? 'null')
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

export function jsonLdScript(data: unknown) {
  return { type: 'application/ld+json', children: serializeJsonLd(data) };
}

function plainText(markdown: string) {
  return markdown
    .replace(/^```[^\n]*|^~~~[^\n]*/gm, ' ')
    .replace(/!?\[([^\[\]\n]*)\]\([^()\n]*\)/g, '$1')
    .replace(/<\/?[a-zA-Z][^<>]*>/g, ' ')
    .replace(/^[ \t]*(?:#{1,6}|>|[-+*]|\d+\.)[ \t]+/gm, '')
    .replace(/[*`~]|_{2,}|\b_|_\b/g, '')
    .replace(/\s+/g, ' ').trim();
}

export function deriveDescription(primary?: string | null, fallbackMarkdown?: string | null, defaultText = SITE_DESCRIPTION) {
  const text = plainText(primary || '') || plainText(fallbackMarkdown || '') || defaultText;
  // Count Unicode code points without copying the entire post into an array.
  const limit = 160;
  const chars = Array.from(text.slice(0, 2 * (limit + 1)));
  return chars.length <= limit ? text : chars.slice(0, limit - 1).join('').trimEnd() + '…';
}

export function estimateWordCount(markdown: string) {
  return plainText(markdown).match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu)?.length ?? 0;
}

export function detectLanguage(text: string) {
  if (/\p{Script=Hangul}/u.test(text)) return 'ko';
  const latin = text.match(/\p{Script=Latin}/gu)?.length ?? 0;
  return latin * 2 > (text.match(/\p{L}/gu)?.length ?? 0) ? 'en' : 'ko';
}

export function extractSameAs(links?: ProfileLinks | null): string[] {
  if (!links) return [];
  function handle(value?: string) {
    const raw = value?.trim().split(/[?#]/)[0].replace(/\/+$/, '');
    if (!raw || /^(?!https?:)[a-z][\w+.-]*:/i.test(raw)) return;
    const id = socialId(raw).replace(/^@/, '');
    return /^[\w.-]+$/.test(id) && id !== '.' && id !== '..' ? id : undefined;
  }
  const website = links.url?.trim().replace(/^https?:\/\//i, 'https://');
  const social = buildSocialLinks({
    github: handle(links.github),
    twitter: handle(links.twitter),
    facebook: handle(links.facebook),
    url: website && !/^(?!https?:)[a-z][\w+.-]*:/i.test(website) ? website : undefined,
  });
  const urls = new Set<string>();
  for (const { href } of social) {
    try {
      const url = new URL(href);
      if (url.username || url.password || !url.hostname.includes('.')) continue;
      url.protocol = 'https:';
      url.hash = '';
      url.search = '';
      urls.add(url.href.replace(/\/$/, ''));
    } catch {
      // Ignore malformed profile links.
    }
  }
  return [...urls];
}

export const schema = 'https://schema.org';
export const organization = {
  '@type': 'Organization', '@id': SITE + '/#organization',
  name: 'velog', url: SITE, logo: DEFAULT_IMAGE,
};

export const NO_INDEX = { name: 'robots', content: 'noindex, nofollow' };

export function noIndexHead(title: string) {
  return { meta: [{ title }, NO_INDEX] };
}

type Page = {
  url: string;
  title: string;
  description: string;
  image?: string | null;
  type?: 'article' | 'profile' | 'website';
  username?: string;
};

export function pageHead({ url, title, description, image, type = 'website', username }: Page, data: object[]) {
  const preview = image || DEFAULT_IMAGE;
  return {
    meta: [
      { title },
      { name: 'description', content: description },
      ...OG_DEFAULTS,
      { property: 'og:type', content: type },
      { property: 'og:title', content: title },
      { property: 'og:description', content: description },
      { property: 'og:url', content: url },
      { property: 'og:image', content: preview },
      { name: 'twitter:card', content: 'summary_large_image' },
      { name: 'twitter:title', content: title },
      { name: 'twitter:description', content: description },
      { name: 'twitter:image', content: preview },
    ],
    links: [
      { rel: 'canonical', href: url },
      {
        rel: 'alternate', type: 'application/rss+xml',
        href: 'https://v3.velog.io/rss' + (username ? '/@' + encodeURIComponent(username) : ''),
        title: username ? '@' + username + ' RSS' : 'velog RSS',
      },
    ],
    scripts: data.map(jsonLdScript),
  };
}

export function siteHead(path = '/', title = 'velog', description = SITE_DESCRIPTION) {
  return pageHead({ url: buildCanonicalUrl(path), title, description }, [
    {
      '@context': schema, '@type': 'WebSite', '@id': SITE + '/#website',
      name: 'velog', url: SITE, inLanguage: 'ko',
      publisher: { '@id': organization['@id'] },
      potentialAction: {
        '@type': 'SearchAction', target: SITE + '/search?q={search_term_string}',
        'query-input': 'required name=search_term_string',
      },
    },
    { '@context': schema, ...organization },
  ]);
}

export function policyHead(type: 'privacy' | 'terms' = 'terms') {
  const title = type === 'privacy' ? '개인정보처리방침' : '이용약관';
  const url = canonicalPath('policy', type);
  const description = type === 'privacy'
    ? '벨로그가 수집하는 개인정보와 이용 목적, 보관 및 보호 방법을 안내합니다.'
    : '벨로그 서비스 이용 조건과 회원의 권리 및 의무를 안내합니다.';
  return pageHead({ url, title: title + ' - velog', description }, [
    { '@context': schema, '@type': 'WebPage', name: title, url, description, inLanguage: 'ko' },
  ]);
}
