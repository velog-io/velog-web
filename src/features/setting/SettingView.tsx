import { useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import userThumbnail from '@/assets/user-thumbnail.png';
import { ConfirmModal } from '@/components/common/ConfirmModal';
import {
  getUnregisterToken,
  initiateChangeEmail,
  unregisterUser,
  updateEmailRules,
  updateProfile,
  updateSocialInfo,
  updateThumbnail,
  updateVelogTitle,
  type V3CurrentUser,
} from '@/lib/graphql/v3';
import { SettingThemeRow } from './SettingThemeRow';
import styles from './SettingView.module.css';

export type SettingViewProps = {
  initialUser: V3CurrentUser | null;
  initialVelogTitle: string;
};

export function SettingView({ initialUser, initialVelogTitle }: SettingViewProps) {
  const navigate = useNavigate();
  const [user, setUser] = useState<V3CurrentUser | null>(initialUser);
  const [notice, setNotice] = useState<string | null>(null);

  const [editingProfile, setEditingProfile] = useState(false);
  const [displayName, setDisplayName] = useState(initialUser?.profile.display_name ?? '');
  const [shortBio, setShortBio] = useState(initialUser?.profile.short_bio ?? '');

  const [editingTitle, setEditingTitle] = useState(false);
  const [velogTitle, setVelogTitle] = useState(initialVelogTitle);

  const [editingSocial, setEditingSocial] = useState(false);
  const [github, setGithub] = useState(initialUser?.profile.profile_links?.github ?? '');
  const [twitter, setTwitter] = useState(initialUser?.profile.profile_links?.twitter ?? '');
  const [homepage, setHomepage] = useState(initialUser?.profile.profile_links?.url ?? '');

  const [editingEmail, setEditingEmail] = useState(false);
  const [email, setEmail] = useState(initialUser?.email ?? '');

  const [emailNotif, setEmailNotif] = useState(Boolean(initialUser?.user_meta?.email_notification));
  const [emailPromo, setEmailPromo] = useState(Boolean(initialUser?.user_meta?.email_promotion));

  const [askUnregister, setAskUnregister] = useState(false);

  if (!user) {
    return (
      <main className={styles.main}>
        <div className={styles.empty}>로그인 후 설정을 변경할 수 있습니다.</div>
      </main>
    );
  }

  const handleSaveProfile = async () => {
    try {
      const updated = await updateProfile({ display_name: displayName, short_bio: shortBio });
      setUser({
        ...user,
        profile: { ...user.profile, display_name: updated.display_name, short_bio: updated.short_bio },
      });
      setEditingProfile(false);
      setNotice('프로필이 저장되었습니다.');
    } catch {
      setNotice('프로필 저장에 실패했습니다.');
    }
  };

  const handleRemoveThumbnail = async () => {
    try {
      await updateThumbnail(null);
      setUser({ ...user, profile: { ...user.profile, thumbnail: null } });
      setNotice('프로필 이미지가 제거되었습니다.');
    } catch {
      setNotice('프로필 이미지 제거에 실패했습니다.');
    }
  };

  const handleSaveTitle = async () => {
    try {
      const saved = await updateVelogTitle(velogTitle);
      setVelogTitle(saved);
      setEditingTitle(false);
      setNotice('벨로그 제목이 변경되었습니다.');
    } catch {
      setNotice('벨로그 제목 변경에 실패했습니다.');
    }
  };

  const handleSaveSocial = async () => {
    try {
      const links = await updateSocialInfo({
        ...(user.profile.profile_links ?? {}),
        github,
        twitter,
        url: homepage,
      });
      setUser({ ...user, profile: { ...user.profile, profile_links: links } });
      setEditingSocial(false);
      setNotice('소셜 정보가 저장되었습니다.');
    } catch {
      setNotice('소셜 정보 저장에 실패했습니다.');
    }
  };

  const handleChangeEmail = async () => {
    try {
      await initiateChangeEmail(email);
      setEditingEmail(false);
      setNotice('변경할 이메일 주소로 인증 메일을 발송했습니다.');
    } catch {
      setNotice('이메일 변경 요청에 실패했습니다.');
    }
  };

  const handleToggleRules = async (nextNotif: boolean, nextPromo: boolean) => {
    setEmailNotif(nextNotif);
    setEmailPromo(nextPromo);
    try {
      await updateEmailRules({ notification: nextNotif, promotion: nextPromo });
    } catch {
      // ignore
    }
  };

  const handleConfirmUnregister = async () => {
    setAskUnregister(false);
    try {
      const token = await getUnregisterToken();
      await unregisterUser(token);
      void navigate({ to: '/' });
    } catch {
      setNotice('회원 탈퇴 처리에 실패했습니다.');
    }
  };

  return (
    <main className={styles.main}>
      {notice && <div className={styles.notice}>{notice}</div>}

      <section className={styles.profileSection}>
        <div className={styles.avatarCol}>
          <img
            src={user.profile.thumbnail || userThumbnail}
            alt={user.profile.display_name}
            className={styles.avatar}
          />
          <button type="button" className={styles.removeBtn} onClick={() => void handleRemoveThumbnail()}>
            이미지 제거
          </button>
        </div>

        <div className={styles.profileCol}>
          {editingProfile ? (
            <>
              <input
                type="text"
                className={styles.input}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="이름"
              />
              <input
                type="text"
                className={styles.input}
                value={shortBio}
                onChange={(e) => setShortBio(e.target.value)}
                placeholder="한 줄 소개"
              />
              <div className={styles.saveRow}>
                <button
                  type="button"
                  className={styles.cancelBtn}
                  onClick={() => setEditingProfile(false)}
                >
                  취소
                </button>
                <button
                  type="button"
                  className={styles.saveBtn}
                  onClick={() => void handleSaveProfile()}
                >
                  저장
                </button>
              </div>
            </>
          ) : (
            <>
              <h1 className={styles.displayName}>{user.profile.display_name}</h1>
              <p className={styles.bio}>{user.profile.short_bio || '한 줄 소개가 없습니다.'}</p>
              <button
                type="button"
                className={styles.editLink}
                onClick={() => setEditingProfile(true)}
              >
                수정
              </button>
            </>
          )}
        </div>
      </section>

      <div className={styles.row}>
        <div className={styles.rowLabel}>벨로그 제목</div>
        <div className={styles.rowBody}>
          {editingTitle ? (
            <>
              <input
                type="text"
                className={styles.input}
                value={velogTitle}
                onChange={(e) => setVelogTitle(e.target.value)}
              />
              <div className={styles.saveRow}>
                <button type="button" className={styles.cancelBtn} onClick={() => setEditingTitle(false)}>
                  취소
                </button>
                <button type="button" className={styles.saveBtn} onClick={() => void handleSaveTitle()}>
                  저장
                </button>
              </div>
            </>
          ) : (
            <div className={styles.rowTop}>
              <span className={styles.rowValue}>{velogTitle || user.username + '.log'}</span>
              <button type="button" className={styles.editLink} onClick={() => setEditingTitle(true)}>
                수정
              </button>
            </div>
          )}
          <p className={styles.rowHint}>개인 페이지의 좌측 상단에 나타나는 페이지 제목입니다.</p>
        </div>
      </div>

      <div className={styles.row}>
        <div className={styles.rowLabel}>소셜 정보</div>
        <div className={styles.rowBody}>
          {editingSocial ? (
            <>
              <input
                type="text"
                className={styles.input}
                value={github}
                onChange={(e) => setGithub(e.target.value)}
                placeholder="GitHub 아이디"
              />
              <input
                type="text"
                className={styles.input}
                value={twitter}
                onChange={(e) => setTwitter(e.target.value)}
                placeholder="Twitter 아이디"
              />
              <input
                type="text"
                className={styles.input}
                value={homepage}
                onChange={(e) => setHomepage(e.target.value)}
                placeholder="홈페이지 URL"
              />
              <div className={styles.saveRow}>
                <button type="button" className={styles.cancelBtn} onClick={() => setEditingSocial(false)}>
                  취소
                </button>
                <button type="button" className={styles.saveBtn} onClick={() => void handleSaveSocial()}>
                  저장
                </button>
              </div>
            </>
          ) : (
            <div className={styles.rowTop}>
              <span className={styles.rowValue}>
                {[github && 'GitHub: ' + github, twitter && 'Twitter: ' + twitter, homepage]
                  .filter(Boolean)
                  .join(' · ') || '등록된 소셜 정보가 없습니다.'}
              </span>
              <button type="button" className={styles.editLink} onClick={() => setEditingSocial(true)}>
                정보 추가
              </button>
            </div>
          )}
        </div>
      </div>

      <div className={styles.row}>
        <div className={styles.rowLabel}>이메일 주소</div>
        <div className={styles.rowBody}>
          {editingEmail ? (
            <>
              <input
                type="email"
                className={styles.input}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="새 이메일 주소"
              />
              <div className={styles.saveRow}>
                <button type="button" className={styles.cancelBtn} onClick={() => setEditingEmail(false)}>
                  취소
                </button>
                <button type="button" className={styles.saveBtn} onClick={() => void handleChangeEmail()}>
                  변경
                </button>
              </div>
            </>
          ) : (
            <div className={styles.rowTop}>
              <span className={styles.rowValue}>{user.email || '등록된 이메일 없음'}</span>
              <button type="button" className={styles.editLink} onClick={() => setEditingEmail(true)}>
                변경
              </button>
            </div>
          )}
          <p className={styles.rowHint}>회원 인증 또는 시스템에서 발송하는 이메일을 수신하는 주소입니다.</p>
        </div>
      </div>

      <div className={styles.row}>
        <div className={styles.rowLabel}>이메일 수신 설정</div>
        <div className={styles.rowBody}>
          <div className={styles.toggleList}>
            <label className={styles.toggleRow}>
              <span>댓글 알림</span>
              <input
                type="checkbox"
                checked={emailNotif}
                onChange={(e) => void handleToggleRules(e.target.checked, emailPromo)}
              />
            </label>
            <label className={styles.toggleRow}>
              <span>벨로그 업데이트 소식</span>
              <input
                type="checkbox"
                checked={emailPromo}
                onChange={(e) => void handleToggleRules(emailNotif, e.target.checked)}
              />
            </label>
          </div>
        </div>
      </div>

      <div className={styles.row}>
        <div className={styles.rowLabel}>테마</div>
        <div className={styles.rowBody}>
          <SettingThemeRow />
        </div>
      </div>

      <div className={styles.row}>
        <div className={styles.rowLabel}>회원 탈퇴</div>
        <div className={styles.rowBody}>
          <button type="button" className={styles.dangerBtn} onClick={() => setAskUnregister(true)}>
            회원 탈퇴
          </button>
          <p className={styles.rowHint}>
            탈퇴 시 작성하신 포스트 및 댓글이 모두 삭제되며 복구되지 않습니다.
          </p>
        </div>
      </div>

      <ConfirmModal
        visible={askUnregister}
        title="회원 탈퇴"
        message="정말로 탈퇴하시겠습니까? 작성한 포스트와 댓글은 복구할 수 없습니다."
        confirmLabel="탈퇴"
        cancelLabel="취소"
        destructive
        onCancel={() => setAskUnregister(false)}
        onConfirm={() => void handleConfirmUnregister()}
      />
    </main>
  );
}
