import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { schedulePageInit, sidebarFixed } from './publift';
import { useSidebarViewportFits } from './useSidebarViewportFits';
import styles from './FuseSideAd.module.css';

export function FuseSideAd() {
  const visible = useSidebarViewportFits();
  const [fixed, setFixed] = useState(false);

  const target = visible ? document.getElementById('fuse-sidebar') : null;
  useEffect(() => {
    if (!target) return;
    const scroll = () => setFixed(sidebarFixed(window.scrollY));
    scroll();
    window.addEventListener('scroll', scroll);
    const cancel = schedulePageInit(0);
    return () => {
      cancel();
      window.removeEventListener('scroll', scroll);
    };
  }, [target]);

  return target && createPortal(
    <div className={fixed ? styles.fixed : styles.sidebar}>
      <div data-fuse="sidebar_LHS" />
    </div>,
    target,
  );
}
