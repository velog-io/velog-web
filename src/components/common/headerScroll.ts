// Ignore elastic overscroll and accumulate small movements until the direction is clear.
export function trackHeaderScroll(onChange: (revealed: boolean) => void) {
  const page = window.document.documentElement;
  const readTop = () => Math.max(0, Math.min(window.scrollY, page.scrollHeight - page.clientHeight));
  let previous = readTop();

  const onScroll = () => {
    const top = readTop();
    if (top !== 0 && Math.abs(top - previous) < 3) return;
    const next = top > 0 && top < previous;
    previous = top;
    onChange(next);
  };

  window.addEventListener('scroll', onScroll, { passive: true });
  return () => window.removeEventListener('scroll', onScroll);
}
