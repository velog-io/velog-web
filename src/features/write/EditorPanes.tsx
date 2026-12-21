import type { ReactNode, Ref } from 'react';
import styles from './EditorPanes.module.css';

type EditorPanesProps = {
  inert?: boolean;
  left: ReactNode;
  right: ReactNode;
  rightRef: Ref<HTMLElement>;
};

export function EditorPanes({ left, right, rightRef, inert }: EditorPanesProps) {
  return (
    <div className={styles.root} inert={inert}>
      <section className={styles.left} data-testid="left">
        {left}
      </section>
      <section ref={rightRef} className={styles.right} data-testid="right">
        {right}
      </section>
    </div>
  );
}
