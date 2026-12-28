import { optimizeImage } from '@/lib/optimizeImage';
import type { PartialPost, PostUser, SeriesDetail, Tag } from '@/lib/graphql/types';
import { hasSeriesSlug, type SeriesPage } from '@/lib/api/series';
import type { UserFollowInfo, VelogConfig } from '@/lib/graphql/v3';
import { canonicalPath, deriveDescription, extractSameAs, NO_INDEX, pageHead, schema, SITE } from './geo';

type Item = { name: string; url: string };

export function breadcrumbs(...items: Item[]) {
  const trail = [{ name: 'Home', url: SITE + '/' }, ...items.filter(item => item.name?.trim())];
  return {
    '@context': schema, '@type': 'BreadcrumbList',
    itemListElement: trail.map(({ name, url }, i) => ({
      '@type': 'ListItem', position: i + 1, name, item: url,
    })),
  };
}

function itemList(items: Item[]) {
  return {
    '@type': 'ItemList', numberOfItems: items.length,
    itemListElement: items.map((item, i) => ({ '@type': 'ListItem', position: i + 1, ...item })),
  };
}

export function interaction(action: 'FollowAction' | 'LikeAction' | 'CommentAction', count: number) {
  return {
    '@type': 'InteractionCounter', interactionType: { '@type': action }, userInteractionCount: count,
  };
}

export function profileItem(username: string) {
  return { name: '@' + username, url: canonicalPath('@' + username, 'posts') };
}

export function person(username: string, info?: UserFollowInfo | PostUser | null) {
  const profile = info?.profile;
  const { name, url } = profileItem(username);
  return {
    '@type': 'Person', '@id': url + '#person', url,
    name: profile?.display_name?.trim() || username, alternateName: name,
    image: optimizeImage(profile?.thumbnail) || undefined,
    description: deriveDescription(profile?.short_bio, null, '') || undefined,
    sameAs: extractSameAs(profile?.profile_links),
    interactionStatistic: info && 'followers_count' in info && info.followers_count != null
      ? [interaction('FollowAction', info.followers_count)] : undefined,
  };
}

function postItems(posts: PartialPost[]) {
  return posts.filter(post => !post.is_private).map(post => ({
    name: post.title, url: canonicalPath('@' + post.user.username, post.url_slug),
  }));
}

type ProfileData = {
  username: string;
  userInfo?: UserFollowInfo | null;
  config?: VelogConfig | null;
  posts?: PartialPost[];
  seriesPage?: SeriesPage;
  markdown?: string;
};

export function profileHead(tab: 'posts' | 'about' | 'series', data: ProfileData) {
  const { username, userInfo, config, markdown } = data;
  const author = person(username, userInfo);
  const profile = profileItem(username);
  const label = { posts: '포스트', about: '소개', series: '시리즈' }[tab];
  const url = canonicalPath(profile.name, tab);
  const title = (tab === 'posts' ? config?.title || username + '.log' : username + ' ' + label) + ' - velog';
  const description = deriveDescription(author.description, markdown, author.name + '님의 벨로그 ' + label);
  const items = data.seriesPage?.items.filter(hasSeriesSlug).map(series => ({
    name: series.name, url: canonicalPath(profile.name, 'series', series.url_slug),
  })) ?? postItems(data.posts ?? []);
  const head = pageHead({ title, url, description, username, type: 'profile', image: author.image }, [
    {
      '@context': schema, '@type': 'ProfilePage', '@id': url, url, name: title,
      description, mainEntity: author,
      mentions: items.length ? itemList(items) : undefined,
    },
    breadcrumbs(profile, ...(tab === 'posts' ? [] : [{ name: label, url }])),
  ]);
  if (userInfo?.is_trusted_writer === false) head.meta.push(NO_INDEX);
  return head;
}

function collectionHead(page: Parameters<typeof pageHead>[0], items: Item[], ...trail: Item[]) {
  return pageHead(page, [
    {
      '@context': schema, '@type': 'CollectionPage', '@id': page.url, url: page.url,
      name: page.title, description: page.description, mainEntity: itemList(items),
    },
    breadcrumbs(...trail),
  ]);
}

export function seriesHead(series: SeriesDetail, slug: string) {
  const username = series.user.username;
  const profile = profileItem(username);
  const url = canonicalPath(profile.name, 'series', slug);
  const posts = series.series_posts.flatMap(({ post }) => post && !post.is_private ? [post] : []);
  const items = posts.map(post => ({
    name: post.title, url: canonicalPath(profile.name, post.url_slug),
  }));
  const head = collectionHead({
    url, username, title: series.name + ' - ' + username + '.log',
    description: deriveDescription(null, items.map(item => item.name).join(' · '), series.name + ' 시리즈'),
    image: optimizeImage(posts[0]?.thumbnail),
  }, items, profile, { name: '시리즈', url: canonicalPath(profile.name, 'series') }, { name: series.name, url });
  if (posts.length === 0) head.meta.push({ name: 'robots', content: 'noindex' });
  return head;
}

export function tagHead(tag: string, info?: Tag | null, posts: PartialPost[] = []) {
  const name = '#' + (info?.name || tag);
  const url = canonicalPath('tags', info?.name || tag);
  return collectionHead({
    url, title: name + ' - velog', image: optimizeImage(info?.thumbnail),
    description: deriveDescription(info?.description, null, name + ' 태그가 포함된 벨로그 포스트 목록'),
  }, postItems(posts), { name, url });
}
