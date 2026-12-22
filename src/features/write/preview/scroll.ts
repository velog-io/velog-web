import type { EditorCursor } from '../CodeMirrorEditor';
import type { PreviewSection } from './render';

// Footnotes can render out of source order. Prefer the innermost matching block.
function findBlock(section: Element, line: number) {
  let target: HTMLElement | undefined;
  let start = 0;
  for (const block of section.querySelectorAll<HTMLElement>('[data-source-line]')) {
    const source = Number(block.dataset.sourceLine);
    if (source <= line && source >= start) {
      target = block;
      start = source;
    }
  }
  return target && { target, offset: line - start };
}

function lineBounds(block: HTMLElement, offset: number, lineHeight: number) {
  const rect = block.getBoundingClientRect();
  if (block.tagName === 'PRE') {
    // Prism preserves newlines, but the opening Markdown fence isn't rendered.
    const style = getComputedStyle(block);
    const first = rect.top + parseFloat(style.paddingTop);
    const last = rect.bottom - parseFloat(style.paddingBottom) - lineHeight;
    const top = Math.min(last, first + Math.max(0, offset - 1) * lineHeight);
    return { top, bottom: top + lineHeight };
  }

  // remark-breaks turns source newlines into <br>. Wrapped lines can have
  // different heights, so use the actual breaks on either side of the caret.
  if (block.matches('p, li, h1, h2, h3, h4, h5, h6')) {
    const breaks = block.getElementsByTagName('br');
    const index = Math.min(offset, breaks.length);
    const nested = block.tagName === 'LI' ? block.querySelector(':scope > :is(ul, ol)') : null;
    const end = nested?.getBoundingClientRect().top ?? rect.bottom;
    // A break's rectangle measures the font, excluding the line's extra spacing.
    const boundary = (br: HTMLBRElement) => {
      const bounds = br.getBoundingClientRect();
      return bounds.bottom + (lineHeight - bounds.height) / 2;
    };
    return {
      top: index ? boundary(breaks[index - 1]) : rect.top,
      bottom: breaks[index] ? Math.min(end, boundary(breaks[index])) : end,
    };
  }
  return rect;
}

export function cursorScrollTop(pane: HTMLElement, body: HTMLElement, sections: PreviewSection[], cursor: EditorCursor) {
  const height = pane.clientHeight;
  const max = pane.scrollHeight - height;
  if (!height || max <= 0) return 0;
  if (cursor.atEnd) return max;

  let index = sections.length - 1;
  while (index > 0 && sections[index].startLine > cursor.line) index--;
  const section = body.children[index];
  if (!section) return 0;
  const match = findBlock(section, cursor.line - sections[index].startLine + 1);
  if (!match) return 0;

  const lineHeight = parseFloat(getComputedStyle(match.target).lineHeight) || 24;
  const { top, bottom } = lineBounds(match.target, match.offset, lineHeight);
  // A single source line may wrap to a different number of rows in the preview.
  const rows = Math.max(1, Math.round((bottom - top) / lineHeight));
  const row = Math.min(rows - 1, Math.floor(cursor.progress * rows));
  const point = top + (row + 0.5) * (bottom - top) / rows;
  const delta = previewScrollDelta(cursor, point, pane.getBoundingClientRect());
  return Math.max(0, Math.min(max, pane.scrollTop + delta));
}

export function previewScrollDelta(
  cursor: Pick<EditorCursor, 'editing' | 'y'>,
  point: number,
  viewport: Pick<DOMRect, 'top' | 'bottom'>,
) {
  const margin = Math.min(40, (viewport.bottom - viewport.top) / 2);
  const min = viewport.top + margin;
  const max = viewport.bottom - margin;
  // Enter moves the caret before the new line has any rendered content.
  // Keep visible edits still instead of chasing the previous rendered line.
  if (cursor.editing && point >= min && point <= max) return 0;
  return point - Math.max(min, Math.min(max, cursor.y));
}

// A critically damped spring keeps its velocity when another cursor update arrives.
export function createPreviewScroller(pane: HTMLElement) {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const rate = 0.035;
  let frame = 0;
  let previous = 0;
  let position = pane.scrollTop;
  let destination = position;
  let velocity = 0;

  function stop() {
    cancelAnimationFrame(frame);
    frame = 0;
    velocity = 0;
  }

  function step(now: number) {
    const elapsed = Math.max(0, now - previous);
    previous = now;
    const offset = position - destination;
    const decay = Math.exp(-rate * elapsed);
    const change = (velocity + rate * offset) * elapsed;
    position = destination + (offset + change) * decay;
    velocity = (velocity - rate * change) * decay;
    if (Math.abs(destination - position) < 0.5 || reducedMotion.matches) {
      pane.scrollTop = destination;
      stop();
      return;
    }
    pane.scrollTop = position;
    frame = requestAnimationFrame(step);
  }

  return {
    moveTo(top: number) {
      if (reducedMotion.matches) {
        stop();
        pane.scrollTop = top;
        return;
      }
      if (frame) {
        // Limit inherited momentum so a nearer target cannot be overshot.
        const limit = (top - position) * rate;
        velocity = limit > 0 ? Math.min(limit, Math.max(0, velocity)) : Math.max(limit, Math.min(0, velocity));
        destination = top;
        return;
      }
      position = pane.scrollTop;
      if (Math.abs(top - position) < 2) return;
      destination = top;
      previous = performance.now();
      frame = requestAnimationFrame(step);
    },
    stop,
  };
}
