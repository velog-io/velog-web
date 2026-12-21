import './prismWorker';
import wasmUrl from './sections.wasm?url';
import { createRenderer, loadScanner } from './render';

const renderer = loadScanner(async () => {
  const url = new URL(wasmUrl, self.location.href);
  const response = await fetch(url.pathname + url.search);
  if (!response.ok) throw new Error('Preview scanner unavailable');
  return response.arrayBuffer();
}).then(createRenderer);

self.onmessage = async ({ data }: MessageEvent<string>) => {
  try {
    self.postMessage(await (await renderer)(data));
  } catch {
    self.postMessage(null);
  }
};
