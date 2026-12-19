import type { Post } from '@/lib/graphql/types';

export function buildPostHead(post: Post, siteUrl = 'https://velog.io') {
  const description = post.short_description || post.title;
  const image = post.thumbnail || 'https://images.velog.io/velog.png';
  const origin = siteUrl.replace(/\/$/, '');
  const url = `${origin}/@${post.user.username}/${post.url_slug}`;

  return {
    meta: [
      { title: post.title },
      { name: 'description', content: description },
      { property: 'og:title', content: post.title },
      { property: 'og:description', content: description },
      { property: 'og:image', content: image },
      { property: 'og:url', content: url },
      { property: 'og:type', content: 'article' },
      { name: 'twitter:card', content: 'summary_large_image' },
      { name: 'twitter:title', content: post.title },
      { name: 'twitter:description', content: description },
      { name: 'twitter:image', content: image },
    ],
    links: [{ rel: 'canonical', href: url }],
  };
}
