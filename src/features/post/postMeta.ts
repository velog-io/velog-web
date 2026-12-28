import { optimizeImage } from '@/lib/optimizeImage';
import type { PostPreview } from '@/lib/graphql/post';
import type { Post } from '@/lib/graphql/types';
import {
  canonicalPath, DEFAULT_IMAGE, deriveDescription, detectLanguage, estimateWordCount,
  jsonLdScript, NO_INDEX, organization, pageHead, schema,
} from '@/lib/seo/geo';
import { breadcrumbs, interaction, person, profileItem } from '@/lib/seo/pages';

export function postPreviewFields(post: PostPreview, fallbackBody?: string) {
  const { title, user } = post;
  const url = canonicalPath('@' + user.username, post.url_slug);
  const unpublished = post.is_private || post.is_temp;
  const description = unpublished ? title : deriveDescription(post.short_description, fallbackBody, title);
  const image = unpublished ? DEFAULT_IMAGE : optimizeImage(post.thumbnail?.trim().replaceAll(' ', '%20')) || DEFAULT_IMAGE;
  return { title, description, image, url, type: 'article' as const, username: user.username };
}

export function buildPostHead(post: Post, _siteUrl?: string) {
  const { user, series, tags } = post;
  const profile = profileItem(user.username);
  const fields = postPreviewFields(post, post.body);
  const { title, description, image, url } = fields;
  const head = pageHead(fields, []);
  const unpublished = post.is_private || post.is_temp;
  if (unpublished) {
    return {
      ...head,
      meta: [...head.meta, NO_INDEX],
      links: head.links.filter(link => link.rel === 'canonical'),
    };
  }

  const author = person(user.username, user);
  const modified = post.updated_at || post.released_at;
  const seriesItem = series?.name?.trim() ? {
    name: series.name, url: canonicalPath(profile.name, 'series', series.url_slug),
  } : undefined;
  const article = {
    '@context': schema, '@type': 'BlogPosting', '@id': url + '#article',
    mainEntityOfPage: { '@type': 'WebPage', '@id': url },
    headline: title?.trim() || undefined, description, image,
    datePublished: post.released_at, dateModified: modified,
    inLanguage: detectLanguage(title + ' ' + post.body), wordCount: estimateWordCount(post.body),
    keywords: tags, articleSection: seriesItem?.name || tags[0],
    isPartOf: seriesItem && { '@type': 'CreativeWorkSeries', ...seriesItem },
    author, publisher: organization,
    interactionStatistic: [
      interaction('LikeAction', post.likes),
      interaction('CommentAction', post.comments_count),
    ],
  };
  return {
    meta: [
      ...head.meta,
      ...(user.is_trusted_writer === false ? [NO_INDEX] : []),
      { name: 'author', content: author.name },
      { property: 'article:published_time', content: post.released_at },
      { property: 'article:modified_time', content: modified },
      { property: 'article:author', content: author.url },
      ...tags.map(content => ({ property: 'article:tag', content })),
    ],
    links: [...head.links, { rel: 'alternate', type: 'text/markdown', href: url + '.md', title }],
    scripts: [
      jsonLdScript(article),
      jsonLdScript(breadcrumbs(profile, ...(seriesItem ? [seriesItem] : []), { name: title, url })),
    ],
  };
}
