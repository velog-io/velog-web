import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { FlatPostList } from './FlatPostList';
import { PostCardGrid } from './PostCardGrid';
import { PostSkeletonLines } from './PostCard';

test('grid and list append four decorative cards only while loading', () => {
  const lines = renderToStaticMarkup(<PostSkeletonLines />);
  for (const loading of [true, false]) {
    const views = [
      <PostCardGrid posts={[]} loading={loading} sponsoredCard={<aside>AD</aside>} />,
      <FlatPostList posts={[]} loading={loading} hideUser />,
    ];
    for (const view of views) {
      const markup = renderToStaticMarkup(view);
      expect(markup.split(lines).length - 1).toBe(loading ? 4 : 0);
      expect(markup).not.toContain('<a ');
    }
  }
});
