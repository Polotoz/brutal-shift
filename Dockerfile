# Development image: runs the Vite client or the game server.
FROM node:26-bookworm-slim
RUN npm install --global pnpm@12.31.0
WORKDIR /app
COPY . .
RUN pnpm install --frozen-lockfile
