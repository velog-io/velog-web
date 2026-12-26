import { velogWordmark } from './velogWordmark';
import { challengePending } from '@/lib/api/challenge';
import { optimizeImage } from '@/lib/optimizeImage';
import { useViewer, viewerKey } from '@/lib/currentViewer';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useRouter } from '@tanstack/react-router';
import { Bell, ChevronDown, Search } from 'lucide-react';
import userThumbnail from '@/assets/user-thumbnail.png';
import { logoutApi } from '@/lib/api/auth';
import { getNotNoticeNotificationCount, getV3CurrentUser } from '@/lib/graphql/v3';
import { AuthModal } from './AuthModal';
import { trackHeaderScroll } from './headerScroll';
import styles from './Header.module.css';

type HeaderProps = {
  username?: string | null;
  velogTitle?: string | null;
};

function VelogWordmark() {
  return (
    <svg className={styles.wordmark} viewBox="0 0 71 24" aria-hidden="true">
      <path
        fill="currentColor"
        d={velogWordmark}
      />
    </svg>
  );
}

function VelogMark() {
  return (
    <svg className={styles.mark} viewBox="0 0 192 192" aria-hidden="true">
      <path
        fill="currentColor"
        fillRule="evenodd"
        d="M24 0H168C181.255 0 192 10.7451 192 24V168C192 181.255 181.255 192 168 192H24C10.7451 192 0 181.255 0 168V24C0 10.7451 10.7451 0 24 0ZM49 57.9199V65.48H67L80.6799 142.52L98.5 141.26C116.02 119.06 127.84 102.44 133.96 91.3999C140.2 80.24 143.32 70.9399 143.32 63.5C143.32 59.0601 142 55.7 139.36 53.4199C136.84 51.1399 133.66 50 129.82 50C122.62 50 116.62 53.0601 111.82 59.1799C116.5 62.3 119.68 64.8799 121.36 66.9199C123.16 68.8401 124.06 71.4199 124.06 74.6599C124.06 80.0601 122.44 86.1799 119.2 93.02C116.08 99.8601 112.66 105.92 108.94 111.2C106.54 114.56 103.48 118.7 99.76 123.62L88.0601 57.2C87.1001 52.3999 84.1001 50 79.0601 50C76.78 50 72.3999 50.96 65.9199 52.8799C59.4399 54.6799 53.8 56.3601 49 57.9199Z"
      />
    </svg>
  );
}

export async function logoutSession() {
  try {
    await logoutApi();
    return (await getV3CurrentUser()) === null;
  } catch {
    return false;
  }
}

export function Header({ username, velogTitle }: HeaderProps) {
  const navigate = useNavigate();
  const router = useRouter();
  const [authVisible, setAuthVisible] = useState(false);
  const currentUser = useViewer();
  const queryClient = useQueryClient();
  const [unreadCount, setUnreadCount] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const personalTitle = username ? velogTitle || username + '.log' : null;
  const searchTo = username ? '/search?username=' + encodeURIComponent(username) : '/search';

  useEffect(() => trackHeaderScroll(setRevealed), []);

  useEffect(() => {
    setUnreadCount(0);
    if (!currentUser) return;
    let active = true;
    getNotNoticeNotificationCount()
      .then((count) => {
        if (active) setUnreadCount(count);
      })
      .catch(() => {});
    return () => { active = false; };
  }, [currentUser]);

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [menuOpen]);

  const handleLogout = async () => {
    setMenuOpen(false);
    if (!(await logoutSession())) {
      if (challengePending()) return;
      window.alert('로그아웃을 확인하지 못했습니다. 다시 시도해주세요.');
      return;
    }
    await queryClient.cancelQueries({ queryKey: viewerKey });
    queryClient.setQueryData(viewerKey, null);
    setUnreadCount(0);
    router.clearCache();
    await navigate({ to: '/' });
    await router.invalidate();
  };

  return (
    <header
      className={styles.header}
      data-revealed={revealed || menuOpen}
      onFocusCapture={(event) => {
        if (window.scrollY > 0 && event.currentTarget.contains(event.target) && event.target.matches(':focus-visible')) {
          setRevealed(true);
        }
      }}
    >
      <div className={styles.inner}>
        {personalTitle && username ? (
          <div className={styles.brand}>
            <Link to="/" className={styles.markLink} aria-label="velog 홈">
              <VelogMark />
            </Link>
            <Link to={('/@' + username + '/posts') as string} className={styles.velogTitle}>
              {personalTitle}
            </Link>
          </div>
        ) : (
          <Link to="/" className={styles.brand} aria-label="velog 홈">
            <VelogWordmark />
          </Link>
        )}

        <div className={styles.right}>
          {currentUser ? (
            <Link to="/notifications" className={styles.iconButton} aria-label="알림">
              <Bell size={21} strokeWidth={1.75} />
              {unreadCount > 0 && (
                <span className={styles.badge}>{unreadCount > 99 ? '99+' : unreadCount}</span>
              )}
            </Link>
          ) : null}
          <Link to={searchTo as string} className={styles.iconButton} aria-label="검색">
            <Search size={22} strokeWidth={1.75} />
          </Link>
          {currentUser ? (
            <Link to="/write" className={styles.write}>
              새 글 작성
            </Link>
          ) : null}

          {currentUser ? (
            <div className={styles.userMenuWrap} ref={menuRef}>
              <button
                type="button"
                className={styles.userTrigger}
                aria-label="내 메뉴 열기"
                onClick={() => setMenuOpen((v) => !v)}
              >
                <img
                  src={optimizeImage(currentUser.profile.thumbnail) || userThumbnail}
                  alt={currentUser.username}
                  className={styles.userAvatar}
                />
                <ChevronDown size={16} />
              </button>
              {menuOpen && (
                <div className={styles.dropdown} role="menu">
                  <Link
                    to={('/@' + currentUser.username + '/posts') as string}
                    className={styles.dropdownItem}
                    onClick={() => setMenuOpen(false)}
                  >
                    내 벨로그
                  </Link>
                  <Link
                    to="/write"
                    className={`${styles.dropdownItem} ${styles.menuWrite}`}
                    onClick={() => setMenuOpen(false)}
                  >
                    새 글 작성
                  </Link>
                  <Link to="/stats" search={{}} className={styles.dropdownItem} onClick={() => setMenuOpen(false)}>
                    내 통계
                  </Link>
                  <Link to="/saves" className={styles.dropdownItem} onClick={() => setMenuOpen(false)}>
                    임시 글
                  </Link>
                  <Link to="/lists/liked" className={styles.dropdownItem} onClick={() => setMenuOpen(false)}>
                    읽기 목록
                  </Link>
                  <Link to="/setting" className={styles.dropdownItem} onClick={() => setMenuOpen(false)}>
                    설정
                  </Link>
                  <button
                    type="button"
                    className={styles.dropdownItem}
                    onClick={() => void handleLogout()}
                  >
                    로그아웃
                  </button>
                </div>
              )}
            </div>
          ) : currentUser === undefined ? (
            <span className={styles.pending} aria-label="로그인 확인 중" />
          ) : (
            <button type="button" className={styles.login} onClick={() => setAuthVisible(true)}>
              로그인
            </button>
          )}
        </div>
      </div>
      <AuthModal visible={authVisible} onClose={() => setAuthVisible(false)} />
    </header>
  );
}
