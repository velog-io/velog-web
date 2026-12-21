import { ChallengeRequiredError } from '@/lib/api/challenge';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { Check, X } from 'lucide-react';
import { checkSocialRedirect, sendAuthEmail, type SocialProvider } from '@/lib/api/auth';
import { rememberEmailLogin } from '@/features/auth/emailLoginReturn';
import joyrideUrl from '@/assets/undraw-joyride.svg';
import styles from './AuthModal.module.css';

export type AuthMode = 'LOGIN' | 'REGISTER';

export type AuthModalProps = {
  visible: boolean;
  onClose: () => void;
  initialMode?: AuthMode;
};

const EMAIL_PATTERN =
  /^(([^<>()[\]\\.,;:\s@"]+(\.[^<>()[\]\\.,;:\s@"]+)*)|(".+"))@((\[[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\])|(([a-zA-Z\-0-9]+\.)+[a-zA-Z]{2,}))$/;

const PROVIDERS: Array<{ id: SocialProvider; label: string; className: string }> = [
  { id: 'github', label: 'GitHub로 계속하기', className: styles.github },
  { id: 'google', label: 'Google로 계속하기', className: styles.google },
  { id: 'facebook', label: 'Facebook으로 계속하기', className: styles.facebook },
];

function GithubIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
      <path
        fill="currentColor"
        d="M9.87.24C4.28.24 0 4.49 0 10.08c0 4.47 2.82 8.3 6.84 9.65.51.09.69-.23.69-.49 0-.25-.01-1.63-.01-2.48 0 0-2.82.61-3.42-1.2 0 0-.46-1.17-1.12-1.48 0 0-.92-.63.06-.62 0 0 1 .08 1.56 1.04.88 1.56 2.36 1.11 2.94.84.09-.64.35-1.09.64-1.36-2.25-.25-4.53-.58-4.53-4.46 0-1.1.31-1.66.95-2.37-.1-.26-.45-1.34.11-2.74 0 0 1.94 1.35 2.78 1.09.86-.23 1.73-.34 2.53-.34s1.73.12 2.53.34c.84.27 2.78-1.09 2.78-1.09.56 1.4.21 2.48.11 2.74.64.71 1.04 1.27 1.04 2.37 0 3.89-2.38 4.2-4.63 4.46.37.32.69.92.69 1.87 0 1.36-.01 3.04-.01 3.37 0 .26.19.58.7.49A10.1 10.1 0 0 0 20 10.08C20 4.49 15.46.24 9.87.24z"
      />
    </svg>
  );
}

function GoogleIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M19.99 10.187c0-.82-.069-1.417-.216-2.037H10.2v3.698h5.62c-.113.92-.725 2.303-2.084 3.233l-.02.124 3.028 2.292.21.02c1.926-1.738 3.037-4.296 3.037-7.33z"
      />
      <path
        fill="#34A853"
        d="M10.2 19.931c2.753 0 5.064-.886 6.753-2.414l-3.218-2.436c-.862.587-2.017.997-3.536.997a6.126 6.126 0 0 1-5.801-4.141l-.12.01-3.148 2.38-.041.112c1.677 3.256 5.122 5.492 9.11 5.492z"
      />
      <path
        fill="#FBBC05"
        d="M4.398 11.937a6.008 6.008 0 0 1-.34-1.971c0-.687.125-1.351.329-1.971l-.006-.132-3.188-2.42-.104.05A9.79 9.79 0 0 0 .001 9.965a9.79 9.79 0 0 0 1.088 4.473l3.309-2.502z"
      />
      <path
        fill="#EB4335"
        d="M10.2 3.853c1.914 0 3.206.809 3.943 1.484l2.878-2.746C15.253.985 12.953 0 10.199 0 6.211 0 2.766 2.237 1.09 5.492l3.297 2.503A6.152 6.152 0 0 1 10.2 3.853z"
      />
    </svg>
  );
}

function FacebookIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
      <path
        fill="#fff"
        d="M7.84 20v-8.945H4.844V7.5H7.84V4.7C7.84 1.655 9.7 0 12.414 0c1.3 0 2.418.098 2.742.14v3.18h-1.883c-1.476 0-1.761.703-1.761 1.73V7.5h3.332l-.457 3.555h-2.875V20"
      />
    </svg>
  );
}

const ICONS = {
  github: GithubIcon,
  google: GoogleIcon,
  facebook: FacebookIcon,
};

function currentNextPath() {
  if (typeof window === 'undefined') return '/';
  return `${window.location.pathname}${window.location.search}`;
}

export function AuthModal({ visible, onClose, initialMode = 'LOGIN' }: AuthModalProps) {
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [email, setEmail] = useState('');
  const socialRequest = useRef<AbortController | null>(null);
  const [checking, setChecking] = useState(false);
  const [sending, setSending] = useState(false);
  const [registered, setRegistered] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    setMode(initialMode);
    setEmail('');
    setSending(false);
    setChecking(false);
    setRegistered(null);
    setError(null);
  }, [visible, initialMode]);

  useEffect(() => {
    if (!visible) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      onClose();
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [visible, onClose]);

  useEffect(() => () => {
    socialRequest.current?.abort();
    socialRequest.current = null;
  }, [visible]);

  if (!visible) return null;

  const modeText = mode === 'REGISTER' ? '회원가입' : '로그인';
  const next = currentNextPath();

  const startSocial = async (provider: SocialProvider) => {
    if (socialRequest.current || sending) return;
    const request = new AbortController();
    socialRequest.current = request;
    setChecking(true);
    setError(null);
    try {
      const url = await checkSocialRedirect(provider, next, request.signal);
      if (!request.signal.aborted) window.location.assign(url);
    } catch (cause) {
      if (!request.signal.aborted) {
        setError(cause instanceof ChallengeRequiredError
          ? '접속 인증 후 소셜 계정을 다시 선택해주세요.' : '소셜 로그인에 연결하지 못했습니다. 다시 시도해주세요.');
      }
    } finally {
      if (socialRequest.current === request) {
        socialRequest.current = null;
        setChecking(false);
      }
    }
  };

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = email.trim();
    if (!EMAIL_PATTERN.test(value.toLowerCase())) {
      setError('잘못된 이메일 형식입니다.');
      return;
    }

    setSending(true);
    setError(null);
    try {
      const result = await sendAuthEmail(value);
      rememberEmailLogin(result.registered ? window.location.pathname : '/');
      setRegistered(result.registered);
    } catch (cause) {
      setError(cause instanceof ChallengeRequiredError ? cause.message : '이메일 전송에 실패했습니다.');
    } finally {
      setSending(false);
    }
  };

  const toggleMode = () => {
    setMode((current) => (current === 'LOGIN' ? 'REGISTER' : 'LOGIN'));
    setRegistered(null);
    setError(null);
  };

  const dialog = (
    <div className={styles.overlay} data-modal-overlay>
      <div className={styles.modal} role="dialog" aria-modal="true" aria-labelledby="auth-modal-title">
        <aside className={styles.welcome}>
          <div>
            <img src={joyrideUrl} alt="welcome" />
            <div className={styles.welcomeText}>환영합니다!</div>
          </div>
        </aside>
        <div className={styles.panel}>
          <div className={styles.closeRow}>
            <button type="button" className={styles.close} onClick={onClose} aria-label="닫기">
              <X size={24} />
            </button>
          </div>
          <div className={styles.content}>
            <div className={styles.upper}>
              <h2 id="auth-modal-title" className={styles.title}>
                {modeText}
              </h2>
              <section className={styles.section}>
                <h4 className={styles.label}>이메일로 {modeText}</h4>
                {registered !== null ? (
                  <div className={styles.success} role="status">
                    <Check aria-hidden="true" />
                    <div className={styles.successText}>
                      {registered ? '로그인' : '회원가입'} 링크가 이메일로 전송되었습니다.
                    </div>
                  </div>
                ) : (
                  <form className={styles.emailForm} onSubmit={onSubmit}>
                    <input
                      type="email"
                      name="email"
                      autoComplete="email"
                      placeholder="이메일을 입력하세요."
                      value={email}
                      disabled={sending}
                      onChange={(event) => setEmail(event.target.value)}
                    />
                    <button type="submit" disabled={sending || checking}>
                      {modeText}
                    </button>
                  </form>
                )}
                {error ? <p className={styles.error}>{error}</p> : null}
              </section>
              <section className={styles.section}>
                <h4 className={styles.label}>소셜 계정으로 {modeText}</h4>
                <div className={styles.socialGroup}>
                  {PROVIDERS.map((provider) => {
                    const Icon = ICONS[provider.id];
                    return (
                      <button type="button"
                        key={provider.id}
                        className={`${styles.social} ${provider.className}`}
                        disabled={checking || sending}
                        onClick={() => void startSocial(provider.id)}
                        aria-label={provider.label}
                      >
                        <Icon />
                      </button>
                    );
                  })}
                </div>
              </section>
            </div>
            <div className={styles.foot}>
              <span>{mode === 'LOGIN' ? '아직 회원이 아니신가요?' : '계정이 이미 있으신가요?'}</span>
              <button type="button" className={styles.switch} onClick={toggleMode}>
                {mode === 'LOGIN' ? '회원가입' : '로그인'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  if (typeof document === 'undefined') return dialog;
  return createPortal(dialog, document.body);
}
