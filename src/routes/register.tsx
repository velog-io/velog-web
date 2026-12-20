import { noIndexHead } from '@/lib/seo/geo';
import { createFileRoute } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { getRequestHeader } from '@tanstack/react-start/server';
import { RegisterView } from '@/features/auth/RegisterView';
import { getRegisterToken, getSocialProfile } from '@/lib/api/auth';

const loadRegisterSSR = createServerFn({ method: 'GET' })
  .validator((data: { code?: string; social?: boolean }) => data)
  .handler(async ({ data }) => {
    const cookie = getRequestHeader('cookie') ?? undefined;
    if (data.social) {
      try {
        const profile = await getSocialProfile(cookie);
        return {
          isSocial: true,
          initialEmail: profile.email ?? '',
          initialDisplayName: profile.name ?? '',
          initialUsername: profile.username ?? '',
          registerToken: null as string | null,
          tokenError: null as string | null,
        };
      } catch {
        return {
          isSocial: true,
          initialEmail: '',
          initialDisplayName: '',
          initialUsername: '',
          registerToken: null as string | null,
          tokenError: '소셜 로그인 정보를 불러오지 못했습니다. 다시 시도해주세요.',
        };
      }
    }

    if (data.code) {
      try {
        const token = await getRegisterToken(data.code, cookie);
        return {
          isSocial: false,
          initialEmail: token.email,
          initialDisplayName: '',
          initialUsername: '',
          registerToken: token.register_token,
          tokenError: null as string | null,
        };
      } catch {
        return {
          isSocial: false,
          initialEmail: '',
          initialDisplayName: '',
          initialUsername: '',
          registerToken: null as string | null,
          tokenError: '잘못되었거나 만료된 회원가입 링크입니다.',
        };
      }
    }

    return {
      isSocial: false,
      initialEmail: '',
      initialDisplayName: '',
      initialUsername: '',
      registerToken: null as string | null,
      tokenError: null as string | null,
    };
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
  loader: ({ deps }) => loadRegisterSSR({ data: deps }),
  head: () => noIndexHead('회원가입 - velog'),
  component: RegisterRoute,
});

function RegisterRoute() {
  const data = Route.useLoaderData();
  const search = Route.useSearch();
  return <RegisterView code={search.code} {...data} />;
}
