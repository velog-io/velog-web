import type { ReactNode } from 'react';
import styles from './EditorPanes.module.css';

type EditorPanesProps = {
  inert?: boolean;
  left: ReactNode;
  right: ReactNode;
};

export function EditorPanes({ left, right, inert }: EditorPanesProps) {
  return (
    <div className={styles.root} inert={inert}>
      <section className={styles.left} data-testid="left">
        {left}
      </section>
      <section className={styles.right} data-testid="right">
        {right}
      </section>
    </div>
  );
}
