import { renderMarkdown } from '../../../lib/markdown';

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

export async function renderWhole(body: string) {
  return [(await renderMarkdown(body)).html];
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
    const result = [];
    for (const part of parts) {
      const html = cache.get(part) ?? next.get(part) ?? (await renderMarkdown(part)).html;
      next.set(part, html);
      // rehype-slug disambiguates headings across the entire document.
      for (const [, id] of html.matchAll(/ id="([^"]*)"/g)) {
        if (ids.has(id)) return renderWhole(body);
        ids.add(id);
      }
      result.push(html);
    }
    cache = next;
    return result;
  };
}
