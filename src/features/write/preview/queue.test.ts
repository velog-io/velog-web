import { afterEach, expect, test } from 'bun:test';
import type { PreviewSection } from './render';
import { createPreviewQueue } from './queue';

const browser = globalThis as { window?: unknown };
const originalWindow = browser.window;
const originalWorker = globalThis.Worker;
const callbacks = new Map<number, () => void>();
let id = 0;

function setup() {
  browser.window = {
    location: { href: 'https://velog.io/write' },
    setTimeout(callback: () => void) {
      callbacks.set(++id, callback);
      return id;
    },
    clearTimeout(key: number) { callbacks.delete(key); },
  };
}

function tick() {
  const [key, callback] = [...callbacks].at(-1)!;
  callbacks.delete(key);
  callback();
}

afterEach(() => {
  if (originalWindow === undefined) delete browser.window;
  else browser.window = originalWindow;
  globalThis.Worker = originalWorker;
  callbacks.clear();
});

test('blocked worker falls back to the original JS preview with the latest input', async () => {
  setup();
  globalThis.Worker = class {
    constructor() { throw new Error('blocked'); }
  } as unknown as typeof Worker;
  const result = Promise.withResolvers<PreviewSection[]>();
  const queue = createPreviewQueue(result.resolve, '/assets/worker.js');
  queue.update('stale');
  queue.update('**최종**');
  tick();
  expect(await result.promise).toEqual([{ html: '<p data-source-line="1"><strong>최종</strong></p>', startLine: 1 }]);
  queue.dispose();
});

test('slow workers skip obsolete responses and release the worker on unmount', () => {
  setup();
  const sent: string[] = [];
  let respond: (html: string) => void;
  let terminated = false;
  globalThis.Worker = class {
    onmessage!: (event: { data: PreviewSection[] }) => void;
    constructor(url: string) {
      sent.push(url);
      respond = html => this.onmessage({ data: [{ html, startLine: 1 }] });
    }
    postMessage(body: string) { sent.push(body); }
    terminate() { terminated = true; }
  } as unknown as typeof Worker;
  const committed: string[] = [];
  const queue = createPreviewQueue(([section], body) => committed.push(body, section.html), 'https://static.velcdn.com/assets/worker.js');
  queue.update('first');
  tick();
  queue.update('second');
  queue.update('third');
  tick();
  respond!('first');
  expect(committed).toEqual([]);
  expect(sent).toEqual(['/assets/worker.js', 'first', 'third']);
  respond!('third rendered');
  queue.update('fourth');
  tick();
  queue.dispose();
  respond!('fourth');
  expect(terminated).toBe(true);
  expect(committed).toEqual(['third', 'third rendered']);
});
