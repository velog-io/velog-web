import { useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { Header } from '@/components/common/Header';
import { redeemEmailCode, type EmailCodeResult } from '@/lib/api/auth';
import { viewerKey } from '@/lib/currentViewer';
import { RegisterView } from './RegisterView';
import { emailLoginDestination } from './emailLoginReturn';
import styles from './AuthPages.module.css';

// Either email link may resolve to login or registration. Redeem once in the
// browser so that a login sets cookies even when the original link was for signup.
export function EmailCodeView({ code }: { code: string }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const request = useRef<Promise<EmailCodeResult> | null>(null);
  const [signup, setSignup] = useState<Extract<EmailCodeResult, { type: 'register' }> | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    request.current ??= redeemEmailCode(code);
    request.current.then(result => {
      if (!active) return;
      if (result.type === 'register') {
        setSignup(result);
        return;
      }
      void queryClient.invalidateQueries({ queryKey: viewerKey });
      void navigate({ to: emailLoginDestination(), replace: true });
    }).catch(() => {
      if (active) setFailed(true);
    });
    return () => { active = false; };
  }, [code, navigate, queryClient]);

  if (signup) {
    return <RegisterView isSocial={false} initialEmail={signup.email} initialDisplayName=""
      initialUsername="" registerToken={signup.register_token} />;
  }

  return (
    <div>
      <Header />
      <main className={styles.centerBox}>
        <h1 className={styles.centerTitle}>이메일 인증</h1>
        <p className={styles.centerDesc}>
          {failed ? '링크가 잘못되었거나 만료되었습니다. 인증 이메일을 다시 요청해주세요.' : '이메일 인증 코드를 확인하고 있습니다...'}
        </p>
        <Link to="/" className={styles.homeLink}>홈으로 이동</Link>
      </main>
    </div>
  );
}
