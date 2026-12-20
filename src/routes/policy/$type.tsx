import { createFileRoute, notFound } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { Header } from '@/components/common/Header';
import policyData from '@/features/policy/policyData';
import { PolicyView, type PolicyType } from '@/features/policy/PolicyView';
import { renderMarkdown } from '@/lib/markdown';

const fetchPolicySSR = createServerFn({ method: 'GET' })
  .validator((data: { type: string }) => data)
  .handler(async ({ data }) => {
    if (data.type !== 'terms' && data.type !== 'privacy') {
      return null;
    }
    const type: PolicyType = data.type;
    const markdown = policyData[type];
    const { html } = await renderMarkdown(markdown);
    return { type, html };
  });

export const Route = createFileRoute('/policy/$type')({
  loader: async ({ params }) => {
    const result = await fetchPolicySSR({ data: { type: params.type } });
    if (!result) {
      throw notFound();
    }
    return result;
  },
  head: ({ loaderData }) => ({
    meta: [
      {
        title:
          loaderData?.type === 'privacy'
            ? '개인정보처리방침 - velog'
            : '이용약관 - velog',
      },
    ],
  }),
  component: PolicyTypeRoute,
});

function PolicyTypeRoute() {
  const { type, html } = Route.useLoaderData();
  return (
    <div>
      <Header />
      <PolicyView type={type} html={html} />
    </div>
  );
}
