import { createFileRoute } from '@tanstack/react-router';

const ADS_TXT_BODY = 'google.com, pub-5574866530496701, DIRECT, f08c47fec0942fa0';

export const Route = createFileRoute('/ads.txt')({
  server: {
    handlers: {
      GET: async () =>
        new Response(ADS_TXT_BODY, {
          status: 200,
          headers: {
            'Content-Type': 'text/plain; charset=utf-8',
            'Cache-Control': 'public, max-age=3600',
          },
        }),
    },
  },
});
