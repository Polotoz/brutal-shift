# Production images. Built by deploy/docker-compose.yml, from the root of the repository.
FROM node:26-bookworm-slim AS base
RUN npm install --global pnpm@12.31.0
WORKDIR /app
COPY . .

FROM base AS build
RUN pnpm install --frozen-lockfile
# The game server is on the same site as the client.
RUN VITE_SERVER_URL=/ pnpm build
RUN node scripts/precompress.ts apps/client/dist

FROM caddy:2-alpine AS web
COPY deploy/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/apps/client/dist /srv

FROM base AS server
RUN pnpm install --frozen-lockfile --prod --filter '@brutal-shift/server...'
ENV NODE_ENV=production HOST=0.0.0.0
# A new volume takes the owner of the folder it covers.
RUN mkdir /data && chown node:node /data
USER node
WORKDIR /app/apps/server
CMD ["node", "src/index.ts"]
