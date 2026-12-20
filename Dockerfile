FROM oven/bun:1.4.4-alpine@sha256:4cf82f5686b196504fe119db3fcd9185b191f82ece82c40680e597228ec6070a AS base
RUN apk upgrade --no-cache
WORKDIR /app
COPY package.json bun.lock ./

FROM base AS production-deps
RUN bun install --frozen-lockfile --production

FROM base AS build
RUN bun install --frozen-lockfile
COPY . .
# Public values only. Vite embeds these in the client bundle.
ARG VITE_API_V2_HOST=https://v2.velog.io
ARG VITE_API_V3_HOST=https://v3.velog.io
ARG VITE_API_CACHE_HOST=https://cache.velcdn.com
ARG VITE_SITE_URL=https://velog.io
ARG VITE_TURNSTILE_SITE_KEY
ARG ASSET_BASE_URL=/
RUN bun run build --base="$ASSET_BASE_URL"

FROM base AS runtime
ENV NODE_ENV=production PORT=3000 HOST=0.0.0.0
COPY --from=ghcr.io/maxmind/geoipupdate:v8.0.0@sha256:51e70dd6f16cd3e4d845ac02d09940b10772a75b9d741427d235a78570923c1d /usr/bin/geoipupdate /usr/local/bin/geoipupdate
RUN mkdir /app/.geoip && chown bun:bun /app/.geoip
COPY --from=production-deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY public ./public
COPY src ./src
COPY server.ts tsconfig.json ./
USER bun
EXPOSE 3000
HEALTHCHECK --timeout=5s CMD ["bun", "-e", "process.exit((await fetch('http://127.0.0.1:3000/healthz')).status === 200 ? 0 : 1)"]
CMD ["bun", "run", "server.ts"]
