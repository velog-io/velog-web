import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  ChallengeRequiredError, challengePending, dismissChallenge, subscribeChallenge,
} from '@/lib/api/challenge';
import { loadTurnstile } from '@/lib/turnstile';
import styles from './ChallengeDialog.module.css';

export function ChallengePrompt() {
  const pending = useSyncExternalStore(subscribeChallenge, challengePending, () => false);
  return pending ? <ChallengeDialog /> : null;
}

function ChallengeDialog() {
  const dialog = useRef<HTMLDialogElement>(null);
  const widget = useRef<HTMLDivElement>(null);
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<'loading' | 'ready' | 'verifying' | 'failed' | 'verified'>('loading');
  const queryClient = useQueryClient();

  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let widgetId: string | undefined;
    const fail = () => {
      if (signal.aborted) return;
      controller.abort();
      setStatus('failed');
    };
    const verify = async (token: string) => {
      if (signal.aborted) return;
      setStatus('verifying');
      try {
        const response = await fetch('/__challenge/verify', {
          method: 'POST', mode: 'same-origin', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token }), signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
        });
        if (!response.ok || (await response.json())?.ok !== true) return fail();
        if (!signal.aborted) {
          controller.abort();
          setStatus('verified');
        }
      } catch {
        fail();
      }
    };
    async function render() {
      const [api, response] = await Promise.all([
        loadTurnstile(),
        fetch('/__challenge/config', {
          mode: 'same-origin', cache: 'no-store', signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]),
        }),
      ]);
      if (!response.ok) return fail();
      const { siteKey, action } = await response.json();
      if (!siteKey || !action || signal.aborted) return fail();
      setStatus('ready');
      widgetId = api.render(widget.current!, {
        sitekey: siteKey, action, theme: 'auto', size: 'flexible', callback: verify,
        'expired-callback': fail, 'error-callback': fail, 'timeout-callback': fail,
      });
      if (!widgetId) fail();
    }
    void render().catch(fail);
    return () => {
      controller.abort();
      if (widgetId) window.turnstile?.remove(widgetId);
    };
  }, [attempt]);

  const verified = status === 'verified';
  const close = () => {
    dismissChallenge();
    if (verified) {
      void queryClient.refetchQueries({
        type: 'active', predicate: query => query.state.error instanceof ChallengeRequiredError,
      });
    }
  };

  return (
    <dialog ref={dialog} className={styles.dialog} aria-labelledby="challenge-title"
      onCancel={close} onKeyDown={event => event.stopPropagation()}>
      <h2 id="challenge-title">{verified ? '접속 인증이 완료됐습니다' : '접속을 다시 확인할게요'}</h2>
      <p>작성 중인 내용은 그대로 유지됩니다.<br />저장, 등록, 업로드는 {verified ? '다시 시도해주세요.' : '인증 후 다시 시도해주세요.'}</p>
      <div ref={widget} hidden={verified || status === 'failed'} />
      <div role="status">
        {status === 'loading' && '인증 화면을 불러오고 있습니다…'}
        {status === 'verifying' && '인증을 확인하고 있습니다…'}
        {status === 'failed' && '인증하지 못했습니다. 다시 시도해주세요.'}
      </div>
      <div className={styles.actions}>
        <button type="button" className={verified ? styles.primary : undefined} onClick={close}>{verified ? '확인' : '나중에'}</button>
        {status === 'failed' && <button type="button" className={styles.primary} onClick={() => {
          setStatus('loading');
          setAttempt(value => value + 1);
        }}>다시 시도</button>}
      </div>
    </dialog>
  );
}
