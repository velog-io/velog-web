import { createServerEntry, createStartHandler, defaultStreamHandler } from '@tanstack/react-start/server';
import { handleRequestAbort } from './server/requestAbort';

const render = createStartHandler(defaultStreamHandler);

export default createServerEntry({
  async fetch(request, options) {
    try {
      return await render(request, options);
    } catch (error) {
      // Start logs uncaught errors as 500s before the Bun server sees them.
      return handleRequestAbort(request, error);
    }
  },
});
