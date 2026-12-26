import { ChallengeRequiredError } from '@/lib/api/challenge';
import { ImageUploadError, uploadProfileImage } from '@/lib/api/imageUpload';
import { optimizeImage } from '@/lib/optimizeImage';
import { useQueryClient } from '@tanstack/react-query';
import { viewerKey } from '@/lib/currentViewer';
import { useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useNavigate } from '@tanstack/react-router';
import userThumbnail from '@/assets/user-thumbnail.png';
import { ConfirmModal } from '@/components/common/ConfirmModal';
import { ToggleSwitch } from '@/components/common/ToggleSwitch/ToggleSwitch';
import {
  EmailIcon,
  FacebookSquareIcon,
  GithubIcon,
  HomeIcon,
  TwitterIcon,
} from '@/features/velog/SocialIcons';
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

type SocialField = {
  key: 'email' | 'github' | 'twitter' | 'facebook' | 'url';
  value: string;
  Icon: typeof EmailIcon;
};

function cx(...names: Array<string | false | null | undefined>): string {
  return names.filter(Boolean).join(' ');
}

function SettingRow({
  title,
  children,
  description,
  editLabel,
  onEdit,
  className,
}: {
  title: string;
  children: ReactNode;
  description?: string;
  editLabel?: string;
  onEdit?: () => void;
  className?: string;
}) {
  return (
    <div className={cx(styles.row, className)}>
      <div className={styles.rowWrapper}>
        <div className={styles.titleWrapper}>
          <h3>{title}</h3>
        </div>
        <div className={styles.blockForMobile}>
          <div className={styles.contents}>{children}</div>
          {editLabel && onEdit ? (
            <div className={styles.editWrapper}>
              <button type="button" className={styles.editLink} onClick={onEdit}>
                {editLabel}
              </button>
            </div>
          ) : null}
        </div>
      </div>
      {description ? <p className={styles.rowHint}>{description}</p> : null}
    </div>
  );
}

export function SettingView({ initialUser, initialVelogTitle }: SettingViewProps) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [user, setUser] = useState<V3CurrentUser | null>(initialUser);
  const [notice, setNotice] = useState<string | null>(null);
  const thumbnailInput = useRef<HTMLInputElement>(null);
  const [thumbnailPreview, setThumbnailPreview] = useState<string | null>(null);
  const [changingThumbnail, setChangingThumbnail] = useState(false);

  const [editingProfile, setEditingProfile] = useState(false);
  const [displayName, setDisplayName] = useState(initialUser?.profile.display_name ?? '');
  const [shortBio, setShortBio] = useState(initialUser?.profile.short_bio ?? '');

  const [editingTitle, setEditingTitle] = useState(false);
  const [velogTitle, setVelogTitle] = useState(initialVelogTitle);

  const initialLinks = initialUser?.profile.profile_links;
  const [editingSocial, setEditingSocial] = useState(false);
  const [socialEmail, setSocialEmail] = useState(initialLinks?.email ?? '');
  const [github, setGithub] = useState(initialLinks?.github ?? '');
  const [twitter, setTwitter] = useState(initialLinks?.twitter ?? '');
  const [facebook, setFacebook] = useState(initialLinks?.facebook ?? '');
  const [homepage, setHomepage] = useState(initialLinks?.url ?? '');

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

  const patchProfile = (patch: Partial<V3CurrentUser['profile']>) => {
    setUser((current) => current && { ...current, profile: { ...current.profile, ...patch } });
  };

  const handleSaveProfile = async () => {
    try {
      const updated = await updateProfile({ display_name: displayName, short_bio: shortBio });
      patchProfile({ display_name: updated.display_name, short_bio: updated.short_bio });
      setEditingProfile(false);
      setNotice('프로필이 저장되었습니다.');
    } catch {
      setNotice('프로필 저장에 실패했습니다.');
    }
  };

  const handleChangeThumbnail = async (file: File | null) => {
    if (changingThumbnail) return;
    const preview = file ? URL.createObjectURL(file) : null;
    setChangingThumbnail(true);
    setThumbnailPreview(preview);
    setNotice(null);
    try {
      const url = file ? await uploadProfileImage(file) : null;
      const thumbnail = await updateThumbnail(url);
      patchProfile({ thumbnail });
      void queryClient.invalidateQueries({ queryKey: viewerKey });
      setNotice(file ? '프로필 이미지가 변경되었습니다.' : '프로필 이미지가 제거되었습니다.');
    } catch (cause) {
      if (cause instanceof ImageUploadError || cause instanceof ChallengeRequiredError) {
        setNotice(cause.message);
      } else {
        setNotice(file ? '프로필 이미지 저장에 실패했습니다.' : '프로필 이미지 제거에 실패했습니다.');
      }
    } finally {
      if (preview) URL.revokeObjectURL(preview);
      setThumbnailPreview(null);
      setChangingThumbnail(false);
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
        email: socialEmail,
        github,
        twitter,
        facebook,
        url: homepage,
      });
      patchProfile({ profile_links: links });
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
    } catch (cause) {
      if (cause instanceof ChallengeRequiredError) {
        setEmailNotif(emailNotif);
        setEmailPromo(emailPromo);
      }
    }
  };

  const handleConfirmUnregister = async () => {
    setAskUnregister(false);
    try {
      const token = await getUnregisterToken();
      await unregisterUser(token);
      await queryClient.cancelQueries({ queryKey: viewerKey });
      queryClient.setQueryData(viewerKey, null);
      void navigate({ to: '/' });
    } catch {
      setNotice('회원 탈퇴 처리에 실패했습니다.');
    }
  };

  const submit =
    (action: () => Promise<void>) =>
    (event: FormEvent) => {
      event.preventDefault();
      void action();
    };

  const socialFields: SocialField[] = [
    { key: 'email', value: socialEmail, Icon: EmailIcon },
    { key: 'github', value: github, Icon: GithubIcon },
    { key: 'twitter', value: twitter, Icon: TwitterIcon },
    { key: 'facebook', value: facebook, Icon: FacebookSquareIcon },
    { key: 'url', value: homepage, Icon: HomeIcon },
  ];
  const socialIsEmpty = socialFields.every((field) => field.value === '');

  return (
    <main className={styles.main}>
      {notice && <div className={styles.notice} role="status">{notice}</div>}

      <section className={styles.profileSection}>
        <div className={styles.avatarCol}>
          <img
            src={thumbnailPreview || optimizeImage(user.profile.thumbnail) || userThumbnail}
            alt={user.profile.display_name}
            className={styles.avatar}
          />
          <input
            ref={thumbnailInput}
            type="file"
            accept="image/*"
            hidden
            disabled={changingThumbnail}
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = '';
              if (file) void handleChangeThumbnail(file);
            }}
          />
          <button
            type="button"
            className={styles.saveBtn}
            disabled={changingThumbnail}
            onClick={() => thumbnailInput.current?.click()}
          >
            {thumbnailPreview ? '업로드 중…' : '이미지 업로드'}
          </button>
          <button
            type="button"
            className={styles.removeBtn}
            disabled={changingThumbnail}
            onClick={() => void handleChangeThumbnail(null)}
          >
            이미지 제거
          </button>
        </div>

        <div className={styles.profileCol}>
          {editingProfile ? (
            <form className={styles.profileForm} onSubmit={submit(handleSaveProfile)}>
              <input
                type="text"
                className={cx(styles.settingInput, styles.displayNameInput)}
                value={displayName}
                onChange={(event) => setDisplayName(event.target.value)}
                placeholder="이름"
              />
              <input
                type="text"
                className={styles.settingInput}
                value={shortBio}
                onChange={(event) => setShortBio(event.target.value)}
                placeholder="한 줄 소개"
              />
              <div className={styles.buttonWrapper}>
                <button type="button" className={styles.cancelBtn} onClick={() => setEditingProfile(false)}>
                  취소
                </button>
                <button type="submit" className={styles.saveBtn}>
                  저장
                </button>
              </div>
            </form>
          ) : (
            <>
              <h2 className={styles.displayName}>{user.profile.display_name}</h2>
              <p className={styles.bio}>{user.profile.short_bio || '한 줄 소개가 없습니다.'}</p>
              <button type="button" className={styles.editLink} onClick={() => setEditingProfile(true)}>
                수정
              </button>
            </>
          )}
        </div>
      </section>

      <SettingRow
        className={styles.titleRow}
        title="벨로그 제목"
        description="개인 페이지의 좌측 상단에 나타나는 페이지 제목입니다."
        editLabel={editingTitle ? undefined : '수정'}
        onEdit={() => setEditingTitle(true)}
      >
        {editingTitle ? (
          <form className={styles.inlineForm} onSubmit={submit(handleSaveTitle)}>
            <input
              type="text"
              className={styles.settingInput}
              value={velogTitle}
              onChange={(event) => setVelogTitle(event.target.value)}
              placeholder="벨로그 제목"
            />
            <button type="button" className={styles.cancelBtn} onClick={() => setEditingTitle(false)}>
              취소
            </button>
            <button type="submit" className={styles.saveBtn}>
              저장
            </button>
          </form>
        ) : (
          velogTitle || `${user.username}.log`
        )}
      </SettingRow>

      <SettingRow
        title="소셜 정보"
        description="포스트 및 블로그에서 보여지는 프로필에 공개되는 소셜 정보입니다."
        editLabel={!editingSocial && !socialIsEmpty ? '수정' : undefined}
        onEdit={() => setEditingSocial(true)}
      >
        {editingSocial ? (
          <form className={styles.socialForm} onSubmit={submit(handleSaveSocial)}>
            <ul className={styles.infoList}>
              <li>
                <EmailIcon />
                <input
                  type="text"
                  className={styles.settingInput}
                  name="email"
                  value={socialEmail}
                  onChange={(event) => setSocialEmail(event.target.value)}
                  placeholder="이메일을 입력하세요."
                />
              </li>
              <li>
                <GithubIcon />
                <input
                  type="text"
                  className={styles.settingInput}
                  name="github"
                  value={github}
                  onChange={(event) => setGithub(event.target.value)}
                  placeholder="Github 계정을 입력하세요."
                />
              </li>
              <li>
                <TwitterIcon />
                <input
                  type="text"
                  className={styles.settingInput}
                  name="twitter"
                  value={twitter}
                  onChange={(event) => setTwitter(event.target.value)}
                  placeholder="Twitter 계정을 입력하세요."
                />
              </li>
              <li>
                <FacebookSquareIcon />
                <div className={styles.facebookInputBox}>
                  <span>https://www.facebook.com/</span>
                  <input
                    type="text"
                    name="facebook"
                    value={facebook}
                    onChange={(event) => setFacebook(event.target.value)}
                  />
                </div>
              </li>
              <li>
                <HomeIcon />
                <input
                  type="text"
                  className={styles.settingInput}
                  name="url"
                  value={homepage}
                  onChange={(event) => setHomepage(event.target.value)}
                  placeholder="홈페이지 주소를 입력하세요."
                />
              </li>
            </ul>
            <div className={styles.buttonWrapper}>
              <button type="button" className={styles.cancelBtn} onClick={() => setEditingSocial(false)}>
                취소
              </button>
              <button type="submit" className={styles.saveBtn}>
                저장
              </button>
            </div>
          </form>
        ) : (
          <>
            {socialIsEmpty ? null : (
              <ul className={styles.infoList}>
                {socialFields.map((field) =>
                  field.value !== '' ? (
                    <li key={field.key}>
                      <field.Icon />
                      <span className={styles.infoValue}>{field.value}</span>
                    </li>
                  ) : null,
                )}
              </ul>
            )}
            {socialIsEmpty ? (
              <button type="button" className={styles.editLink} onClick={() => setEditingSocial(true)}>
                정보 추가
              </button>
            ) : null}
          </>
        )}
      </SettingRow>

      <SettingRow
        title="이메일 주소"
        description="회원 인증 또는 시스템에서 발송하는 이메일을 수신하는 주소입니다."
        editLabel={editingEmail ? undefined : '변경'}
        onEdit={() => setEditingEmail(true)}
      >
        {editingEmail ? (
          <form className={styles.inlineForm} onSubmit={submit(handleChangeEmail)}>
            <input
              type="email"
              className={styles.settingInput}
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="이메일"
            />
            <button type="button" className={styles.cancelBtn} onClick={() => setEditingEmail(false)}>
              취소
            </button>
            <button type="submit" className={styles.saveBtn}>
              변경
            </button>
          </form>
        ) : (
          user.email || '등록된 이메일 없음'
        )}
      </SettingRow>

      <SettingRow title="이메일 수신 설정">
        <ul className={styles.rules}>
          <li>
            <span>댓글 알림</span>
            <ToggleSwitch
              className={styles.toggle}
              value={emailNotif}
              name="notification"
              aria-label="댓글 알림"
              onChange={(next) => void handleToggleRules(next, emailPromo)}
            />
          </li>
          <li>
            <span>벨로그 업데이트 소식</span>
            <ToggleSwitch
              className={styles.toggle}
              value={emailPromo}
              name="promotion"
              aria-label="벨로그 업데이트 소식"
              onChange={(next) => void handleToggleRules(emailNotif, next)}
            />
          </li>
        </ul>
      </SettingRow>

      <SettingRow title="테마">
        <SettingThemeRow />
      </SettingRow>

      <SettingRow
        title="회원 탈퇴"
        description="탈퇴 시 작성하신 포스트 및 댓글이 모두 삭제되며 복구되지 않습니다."
      >
        <button type="button" className={styles.dangerBtn} onClick={() => setAskUnregister(true)}>
          회원 탈퇴
        </button>
      </SettingRow>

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
