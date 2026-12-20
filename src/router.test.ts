import { createMemoryHistory } from '@tanstack/react-router';
import { expect, test } from 'bun:test';
import { getRouter } from './router';

test('profile and post links keep @ while escaping reserved slug characters', () => {
  const router = getRouter();
  router.update({ history: createMemoryHistory({ initialEntries: ['/'] }) });
  const username = '@alice';
  expect(router.buildLocation({ to: '/$username/posts', params: { username } }).publicHref)
    .toBe('/@alice/posts');
  const urlSlug = '글 #1?';
  expect(router.buildLocation({ to: '/$username/$urlSlug', params: { username, urlSlug } }).publicHref)
    .toBe('/@alice/' + encodeURIComponent(urlSlug));
});
