import { type RouteConfig, index, route } from '@react-router/dev/routes';

export default [
  index('routes/home.tsx'),
  route('ads.txt', 'routes/ads-txt.ts'),
  route('demo/post', 'routes/demo-post.tsx'),
  route('write', 'routes/write.tsx'),
  route(':username', 'routes/user-redirect.ts'),
  route(':username/:urlSlug', 'routes/post.tsx'),
] satisfies RouteConfig;
