import type { PreviewSection } from './render';

// Keep at most one active render and one pending snapshot, even during a long paste.
export function createPreviewQueue(commit: (sections: PreviewSection[], body: string) => void, workerUrl?: string) {
  let worker: Worker | undefined;
  let pending: string | undefined;
  let active: string | undefined;
  let timer: number | undefined;
  let timeout: number | undefined;
  let stopped = false;

  function finish(sections: PreviewSection[] | null) {
    window.clearTimeout(timeout);
    const body = active;
    active = undefined;
    if (stopped) return;
    if (pending === undefined && sections && body !== undefined) commit(sections, body);
    if (pending !== undefined && timer === undefined) run();
  }

  async function fallback() {
    worker?.terminate();
    worker = undefined;
    window.clearTimeout(timeout);
    if (active === undefined || stopped) return;
    try {
      const { renderWhole } = await import('./render');
      if (!stopped) finish(await renderWhole(active));
    } catch {
      // Leave the last successful preview visible.
      finish(null);
    }
  }

  function run() {
    timer = undefined;
    if (active !== undefined || pending === undefined) return;
    active = pending;
    pending = undefined;
    if (!active) return finish([]);
    if (!worker) return void fallback();
    timeout = window.setTimeout(fallback, 10000);
    try {
      worker.postMessage(active);
    } catch {
      void fallback();
    }
  }

  if (workerUrl) {
    try {
      // Serve workers from the editor's origin even when Vite uses a CDN base.
      const url = new URL(workerUrl, window.location.href);
      worker = new Worker(url.pathname + url.search, { type: 'module' });
      worker.onmessage = ({ data }) => data ? finish(data) : void fallback();
      worker.onerror = worker.onmessageerror = fallback;
    } catch {
      // Browsers without module workers use the original main-thread renderer.
    }
  }

  return {
    update(body: string) {
      pending = body;
      if (timer === undefined) timer = window.setTimeout(run, 100);
    },
    dispose() {
      stopped = true;
      worker?.terminate();
      window.clearTimeout(timer);
      window.clearTimeout(timeout);
    },
  };
}
