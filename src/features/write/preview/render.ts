import { renderMarkdown } from '../../../lib/markdown';

export type PreviewSection = { html: string; startLine: number };

type Scanner = {
  memory: WebAssembly.Memory;
  reserve(length: number): number;
  next_break(from: number): number;
};

export async function loadScanner(load: () => Promise<ArrayBuffer>) {
  if (typeof WebAssembly === 'undefined') return null;
  try {
    const { instance } = await WebAssembly.instantiate(await load(), {});
    return instance.exports as unknown as Scanner;
  } catch {
    // Network, WebAssembly support and CSP can all vary by browser.
    return null;
  }
}

function sections(body: string, scanner: Scanner) {
  const input = new TextEncoder().encode(body);
  const start = scanner.reserve(input.length);
  new Uint8Array(scanner.memory.buffer, start, input.length).set(input);
  const decoder = new TextDecoder('utf-8', { ignoreBOM: true });
  const result: string[] = [];
  for (let from = 0; from < input.length;) {
    const end = scanner.next_break(from);
    if (end <= from || end > input.length) return [body];
    result.push(decoder.decode(input.subarray(from, end)));
    from = end;
  }
  return result;
}

export async function renderWhole(body: string): Promise<PreviewSection[]> {
  return [{ html: (await renderMarkdown(body, { preview: true })).html, startLine: 1 }];
}

// One cache per editor, retaining only sections in the most recent document.
export function createRenderer(scanner: Scanner | null) {
  let cache = new Map<string, string>();
  return async (body: string) => {
    if (!scanner || body.length < 4096) {
      cache.clear();
      return renderWhole(body);
    }
    let parts: string[];
    try {
      parts = sections(body, scanner);
    } catch {
      scanner = null;
      cache.clear();
      return renderWhole(body);
    }
    if (parts.length < 2) {
      cache.clear();
      return renderWhole(body);
    }
    const next = new Map<string, string>();
    const ids = new Set<string>();
    const result: PreviewSection[] = [];
    let startLine = 1;
    for (const part of parts) {
      const html = cache.get(part) ?? next.get(part) ?? (await renderMarkdown(part, { preview: true })).html;
      next.set(part, html);
      // rehype-slug disambiguates headings across the entire document.
      for (const [, id] of html.matchAll(/ id="([^"]*)"/g)) {
        if (ids.has(id)) return renderWhole(body);
        ids.add(id);
      }
      // Keep positions local so edits above a cached section don't replace its DOM.
      result.push({ html, startLine });
      startLine += part.match(/\n/g)?.length ?? 0;
    }
    cache = next;
    return result;
  };
}
