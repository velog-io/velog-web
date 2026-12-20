import styles from './ToggleSwitch.module.css';

export type ToggleSwitchProps = {
  value: boolean;
  onChange: (next: boolean) => void;
  name?: string;
  className?: string;
  'aria-label'?: string;
};

export function ToggleSwitch({
  value,
  onChange,
  name,
  className,
  'aria-label': ariaLabel,
}: ToggleSwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      name={name}
      aria-checked={value}
      aria-label={ariaLabel}
      className={[styles.switch, value ? styles.isActive : '', className].filter(Boolean).join(' ')}
      onClick={() => onChange(!value)}
    >
      <span className={styles.handle} aria-hidden="true" />
    </button>
  );
}
