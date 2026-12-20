import { useEffect, useState } from 'react';
import { sidebarVisible } from './publift';

export function useSidebarViewportFits() {
  // False until mount so the server markup and the first client render match.
  const [fits, setFits] = useState(false);

  useEffect(() => {
    const resize = () => setFits(sidebarVisible(window.innerWidth, window.innerHeight));
    resize();
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);

  return fits;
}
