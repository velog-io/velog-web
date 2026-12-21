import { noIndexHead } from '@/lib/seo/geo';
import { createFileRoute } from '@tanstack/react-router';
import { RegisterView, SocialRegisterView } from '@/features/auth/RegisterView';
import { EmailCodeView } from '@/features/auth/EmailCodeView';

export function isSocialRegistration(value: unknown) {
  return value === 1 || value === true || value === '1' || value === 'true';
}

export function registrationNext(value: unknown): string {
  if (typeof value !== 'string' || !value.startsWith('/') || /^\/[/\\]/.test(value)) return '/';
  if (/[\x00-\x1f\x7f\\]/.test(value)) return '/';
  const url = new URL(value, 'https://velog.io');
  if (url.origin !== 'https://velog.io' || url.pathname.startsWith('//')) return '/';
  return url.pathname + url.search + url.hash;
}

export const Route = createFileRoute('/register')({
  validateSearch: (search: Record<string, unknown>): { code?: string; social?: boolean; next?: string } => ({
    code: typeof search.code === 'string' ? search.code : undefined,
    social: isSocialRegistration(search.social),
    next: registrationNext(search.next),
  }),
  head: () => noIndexHead('회원가입 - velog'),
  component: RegisterRoute,
});

function RegisterRoute() {
  const { social, code, next } = Route.useSearch();
  if (social) return <SocialRegisterView next={next} />;
  if (code) return <EmailCodeView key={code} code={code} />;
  return (
    <RegisterView
      isSocial={false}
      initialEmail=""
      initialDisplayName=""
      initialUsername=""
      registerToken={null}
    />
  );
}
