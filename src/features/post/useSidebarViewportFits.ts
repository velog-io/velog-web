import { useEffect, useState } from 'react';
import { sidebarVisible } from './publift';

export function useSidebarViewportFits() {
  // The server cannot distinguish a narrow viewport from one that fits an ad.
  const [fits, setFits] = useState<boolean | null>(null);

  useEffect(() => {
    const resize = () => setFits(sidebarVisible(window.innerWidth, window.innerHeight));
    resize();
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);

  return fits;
}
