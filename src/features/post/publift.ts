export function isPostAdEligible(releasedAt: string, renderedAt: string) {
  return Date.parse(renderedAt) - Date.parse(releasedAt) > 10 * 24 * 60 * 60 * 1000;
}

export function sidebarVisible(width: number, height: number) {
  return width >= 1140 && height >= 694;
}

export function sidebarContent(ads: boolean | null, fits: boolean | null) {
  if (ads === false || fits === false) return 'buttons';
  if (ads && fits) return 'ad';
  return 'pending';
}

export function sidebarFixed(scrollY: number) {
  return scrollY >= 510 - 80;
}

type Block = { tagName: string; dataset: { heading?: string } };

export function adPositions(blocks: ArrayLike<Block>) {
  function position(fallback: number, end: number) {
    for (let i = fallback + 1; i < Math.min(end, blocks.length); i++) {
      const { tagName, dataset } = blocks[i];
      if (/^H[1-3]$/.test(dataset.heading ? 'H' + dataset.heading : tagName)) return i;
    }
    return fallback;
  }

  if (blocks.length < 10) return [];
  const positions = [position(9, 26)];
  if (blocks.length >= 40) positions.push(position(34, 50));
  return positions;
}

export function schedulePageInit(delay: number) {
  let active = true;
  const timer = window.setTimeout(() => {
    const tag: NonNullable<Window['fusetag']> = window.fusetag ??= { que: [] };
    tag.que.push(() => {
      if (active) window.fusetag?.pageInit?.({});
    });
  }, delay);
  return () => {
    active = false;
    window.clearTimeout(timer);
  };
}

export function insertArticleAds(root: HTMLElement) {
  const blocks = root.querySelectorAll<HTMLElement>(
    'p, h1, h2, h3, h4, h5, h6, blockquote, pre, ul, ol, hr, table',
  );
  const slots = adPositions(blocks).map((index, i) => {
    const slot = document.createElement('div');
    slot.dataset.fuse = `incontent_${i + 1}_articlepage`;
    blocks[index].before(slot);
    return slot;
  });
  if (!slots.length) return;
  const cancel = schedulePageInit(1000);
  return () => {
    cancel();
    slots.forEach(slot => slot.remove());
  };
}
