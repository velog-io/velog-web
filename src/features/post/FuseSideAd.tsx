import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { schedulePageInit, sidebarFixed, sidebarVisible } from './publift';
import styles from './FuseSideAd.module.css';

export function FuseSideAd() {
  const [visible, setVisible] = useState(false);
  const [fixed, setFixed] = useState(false);

  useEffect(() => {
    const resize = () => setVisible(sidebarVisible(window.innerWidth, window.innerHeight));
    resize();
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);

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
