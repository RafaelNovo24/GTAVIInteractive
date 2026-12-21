# Builds the map, then runs it with its storage API on one small Node process.
FROM node:24-alpine AS build
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm build

FROM node:24-alpine
WORKDIR /app
COPY --from=build /app/dist ./dist
COPY server ./server
ENV PORT=8686 DATA_DIR=/data
VOLUME /data
EXPOSE 8686
USER node
CMD ["node", "server/server.mjs"]
