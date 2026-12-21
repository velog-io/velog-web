import { useQuery, useQueryClient } from '@tanstack/react-query';
import { viewerKey } from '@/lib/currentViewer';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { getSocialProfile, localEmailRegister, socialRegister } from '@/lib/api/auth';
import styles from './AuthPages.module.css';

export type RegisterViewProps = {
  isSocial: boolean;
  initialEmail: string;
  initialDisplayName: string;
  initialUsername: string;
  registerToken: string | null;
  next?: string;
};

export function SocialRegisterView({ next }: { next?: string }) {
  const { data: profile, isPending, refetch } = useQuery({
    queryKey: ['social-registration-profile'],
    queryFn: () => getSocialProfile(),
    enabled: typeof window !== 'undefined',
    retry: false,
    gcTime: 0,
    staleTime: Infinity,
  });

  if (!profile) {
    return (
      <main className={styles.main}>
        <h1 className={styles.heading}>환영합니다!</h1>
        {isPending ? (
          <p role="status" className={styles.sub}>소셜 로그인 정보를 불러오는 중입니다.</p>
        ) : (
          <>
            <p role="alert" className={styles.error}>
              소셜 로그인 정보를 불러오지 못했습니다. 문제가 계속되면 다시 로그인해주세요.
            </p>
            <div className={styles.actions}>
              <Link to="/" className={styles.homeLink}>홈으로 이동</Link>
              <button type="button" className={styles.submitBtn} onClick={() => void refetch()}>
                다시 시도
              </button>
            </div>
          </>
        )}
      </main>
    );
  }

  return (
    <RegisterView
      isSocial
      initialEmail={profile.email ?? ''}
      initialDisplayName={profile.name ?? ''}
      initialUsername={profile.username ?? ''}
      registerToken={null}
      next={next}
    />
  );
}

export function RegisterView({
  isSocial,
  initialEmail,
  initialDisplayName,
  initialUsername,
  registerToken,
  next,
}: RegisterViewProps) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [displayName, setDisplayName] = useState(initialDisplayName);
  const [email] = useState(initialEmail);
  const [username, setUsername] = useState(initialUsername);
  const [shortBio, setShortBio] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!displayName.trim()) {
      setError('이름을 입력해주세요.');
      return;
    }
    if (!/^[a-z0-9-_]{3,16}$/.test(username.trim())) {
      setError('아이디는 3~16자의 알파벳 소문자, 숫자, 혹은 - _ 로 이루어져야 합니다.');
      return;
    }
    if (displayName.trim().length > 45 || shortBio.trim().length > 140) {
      setError('이름은 45자, 한 줄 소개는 140자까지 입력할 수 있습니다.');
      return;
    }
    if (!agreed) {
      setError('이용약관과 개인정보취급방침에 동의해주세요.');
      return;
    }

    setSubmitting(true);
    try {
      const form = {
        displayName: displayName.trim(),
        username: username.trim(),
        shortBio: shortBio.trim(),
      };
      if (isSocial) {
        await socialRegister(form);
      } else {
        if (!registerToken) {
          setError('유효한 회원가입 토큰이 없습니다. 이메일 인증 링크를 다시 확인해주세요.');
          setSubmitting(false);
          return;
        }
        await localEmailRegister({ registerToken, form });
      }
      if (isSocial && next && next !== '/') {
        window.location.replace(next);
        return;
      }
      void queryClient.invalidateQueries({ queryKey: viewerKey });
      void navigate({ to: '/', replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : '회원가입 처리 중 오류가 발생했습니다.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className={styles.main}>
      <h1 className={styles.heading}>환영합니다!</h1>
      <p className={styles.sub}>기본 회원 정보를 등록해주세요.</p>

      <form className={styles.form} onSubmit={(e) => void handleSubmit(e)}>
        <div className={styles.field}>
          <label htmlFor="reg-display-name" className={styles.label}>
            이름
          </label>
          <input
            id="reg-display-name"
            maxLength={45}
            type="text"
            className={styles.input}
            placeholder="이름을 입력하세요"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
          />
        </div>

        <div className={styles.field}>
          <label htmlFor="reg-email" className={styles.label}>
            이메일
          </label>
          <input
            id="reg-email"
            type="email"
            className={styles.input}
            placeholder="이메일을 입력하세요"
            value={email}
            disabled
          />
        </div>

        <div className={styles.field}>
          <label htmlFor="reg-username" className={styles.label}>
            아이디
          </label>
          <input
            id="reg-username"
            maxLength={16}
            type="text"
            className={styles.input}
            placeholder="아이디를 입력하세요"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
          />
        </div>

        <div className={styles.field}>
          <label htmlFor="reg-short-bio" className={styles.label}>
            한 줄 소개
          </label>
          <input
            id="reg-short-bio"
            maxLength={140}
            type="text"
            className={styles.input}
            placeholder="당신을 한 줄로 소개해보세요"
            value={shortBio}
            onChange={(e) => setShortBio(e.target.value)}
          />
        </div>

        <label className={styles.agreeRow}>
          <input
            type="checkbox"
            checked={agreed}
            onChange={(e) => setAgreed(e.target.checked)}
          />
          <span>
            <Link to="/policy/$type" params={{ type: 'terms' }}>
              이용약관
            </Link>{' '}
            및{' '}
            <Link to="/policy/$type" params={{ type: 'privacy' }}>
              개인정보취급방침
            </Link>
            에 동의합니다.
          </span>
        </label>

        {error && <p className={styles.error}>{error}</p>}

        <div className={styles.actions}>
          <button
            type="button"
            className={styles.cancelBtn}
            onClick={() => void navigate({ to: '/' })}
          >
            취소
          </button>
          <button type="submit" className={styles.submitBtn} disabled={submitting}>
            {submitting ? '처리 중...' : '다음'}
          </button>
        </div>
      </form>
    </main>
  );
}
