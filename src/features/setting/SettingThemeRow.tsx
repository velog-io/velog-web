import { useTheme } from '@/providers/AppProviders';
import type { ThemePreference } from '@/lib/theme';
import styles from './SettingThemeRow.module.css';
import { ThemeDarkIcon, ThemeLightIcon } from './ThemeIcons';

const OPTIONS: Array<{ preference: ThemePreference; label: string }> = [
  { preference: 'light', label: '라이트 테마' },
  { preference: 'dark', label: '다크 테마' },
  { preference: 'system', label: '시스템 테마' },
];

function optionClass(preference: ThemePreference, selected: boolean): string {
  return [styles.option, styles[preference], selected ? styles.active : ''].filter(Boolean).join(' ');
}

export function SettingThemeRow() {
  const { preference, setThemePreference } = useTheme();

  return (
    <div className={styles.selector} role="group" aria-label="테마">
      {OPTIONS.map((option) => {
        const selected = preference === option.preference;
        return (
          <button
            key={option.preference}
            type="button"
            className={optionClass(option.preference, selected)}
            aria-pressed={selected}
            aria-label={option.label}
            onClick={() => setThemePreference(option.preference)}
          >
            {option.preference === 'system' ? (
              <>
                <span className={`${styles.half} ${styles.light}`}>
                  <ThemeLightIcon />
                </span>
                <span className={`${styles.half} ${styles.dark}`}>
                  <ThemeDarkIcon />
                </span>
              </>
            ) : option.preference === 'dark' ? (
              <ThemeDarkIcon />
            ) : (
              <ThemeLightIcon />
            )}
          </button>
        );
      })}
    </div>
  );
}
