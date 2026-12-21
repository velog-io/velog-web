import { noIndexHead } from '@/lib/seo/geo';
import { createFileRoute } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { getRequestHeader } from '@tanstack/react-start/server';
import { RegisterView, SocialRegisterView } from '@/features/auth/RegisterView';
import { getRegisterToken } from '@/lib/api/auth';

const loadEmailRegistration = createServerFn({ method: 'GET' })
  .validator((data: { code: string }) => data)
  .handler(async ({ data }) => {
    try {
      const { email, register_token } = await getRegisterToken(data.code, getRequestHeader('cookie'));
      return { email, register_token };
    } catch {
      return null;
    }
  });

export function isSocialRegistration(value: unknown) {
  return value === 1 || value === true || value === '1' || value === 'true';
}

export const Route = createFileRoute('/register')({
  validateSearch: (search: Record<string, unknown>): { code?: string; social?: boolean } => ({
    code: typeof search.code === 'string' ? search.code : undefined,
    social: isSocialRegistration(search.social),
  }),
  loaderDeps: ({ search }) => ({ code: search.code, social: search.social }),
  loader: ({ deps }) => {
    if (deps.social || !deps.code) return null;
    return loadEmailRegistration({ data: { code: deps.code } });
  },
  head: () => noIndexHead('회원가입 - velog'),
  component: RegisterRoute,
});

function RegisterRoute() {
  const token = Route.useLoaderData();
  const { social, code } = Route.useSearch();
  if (social) return <SocialRegisterView />;
  return (
    <RegisterView
      isSocial={false}
      initialEmail={token?.email ?? ''}
      initialDisplayName=""
      initialUsername=""
      registerToken={token?.register_token ?? null}
      tokenError={code && !token ? '잘못되었거나 만료된 회원가입 링크입니다.' : null}
    />
  );
}
