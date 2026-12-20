import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import { PolicyView } from './PolicyView';

for (const type of ['terms', 'privacy'] as const) {
  test(`policy ${type} includes the Publift privacy tool without article slots`, async () => {
    const routeTree = createRootRoute({
      component: () => <PolicyView type={type} html={'<p>text</p>'.repeat(40)} />,
    });
    const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: ['/'] }) });
    await router.load();
    const html = renderToStaticMarkup(<RouterProvider router={router} />);
    expect(html).toContain('<div data-fuse-privacy-tool=""></div>');
    expect(html).not.toContain('data-fuse=');
  });
}
