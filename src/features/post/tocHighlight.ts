export function tocScrollTarget(
  list: Pick<HTMLElement, 'clientHeight' | 'scrollTop' | 'scrollHeight'>,
  top: number,
  height: number,
) {
  const { clientHeight, scrollTop, scrollHeight } = list;
  const padding = Math.min(32, clientHeight * 0.15);
  if (top >= scrollTop + padding && top + height <= scrollTop + clientHeight - padding) {
    return scrollTop;
  }
  const centered = top + (height - clientHeight) / 2;
  return Math.max(0, Math.min(scrollHeight - clientHeight, centered, top));
}

// Drive the list from the highlight's easing curve so it never outruns the viewport.
function followHighlight(list: HTMLElement, animation: Animation, target: number) {
  const start = list.scrollTop;
  let last = start;
  function follow() {
    if (animation.playState === 'idle' || !list.isConnected) return;
    // A wheel, touch or keyboard scroll takes priority over automatic movement.
    if (Math.abs(list.scrollTop - last) > 1) return;
    const progress = animation.effect?.getComputedTiming().progress ?? 1;
    last = start + (target - start) * progress;
    list.scrollTop = last;
    if (progress < 1) requestAnimationFrame(follow);
  }
  requestAnimationFrame(follow);
}

export function positionHighlight(list: HTMLElement, animate: boolean) {
  const highlight = list.querySelector<HTMLElement>('[data-highlight]');
  if (!highlight || !list.clientWidth) return;
  const current = list.querySelector<HTMLElement>('[aria-current]');
  const previous = highlight.getAnimations().find(animation => animation.id === 'toc-slide');
  if (!current) {
    previous?.cancel();
    highlight.removeAttribute('data-visible');
    return;
  }

  const top = current.offsetTop;
  const height = current.offsetHeight;
  const target = tocScrollTarget(list, top, height);
  const move = animate && highlight.hasAttribute('data-visible') &&
    !window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Sample the in-flight transform before replacing it, including on direction changes.
  const from = getComputedStyle(highlight).transform;
  const to = `translateY(${top}px) scaleY(${height / highlight.offsetHeight})`;
  previous?.cancel();
  highlight.setAttribute('data-visible', '');
  highlight.style.transform = to;
  if (!move) {
    list.scrollTop = target;
    return;
  }

  const animation = highlight.animate(
    [{ transform: from }, { transform: to }],
    { id: 'toc-slide', duration: 300, easing: 'cubic-bezier(0.22, 0.8, 0.22, 1)' },
  );
  if (target !== list.scrollTop) followHighlight(list, animation, target);
}
