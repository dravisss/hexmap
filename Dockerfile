FROM node:24-bookworm-slim AS build
WORKDIR /app

RUN apt-get update \
    && apt-get install -y --no-install-recommends python3 make g++ \
    && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./
RUN npm ci --include=dev

COPY . .
RUN npm run build:web \
    && npm prune --omit=dev \
    && chmod -R a+rX /app

FROM node:24-bookworm-slim AS runtime
ENV NODE_ENV=production \
    HEXMAP_CREATION_PROXY=coolify-proxy \
    HEXMAP_HOST=0.0.0.0 \
    HEXMAP_PORT=3100 \
    HEXMAP_DATABASE=/var/lib/hexmap/hexmap.sqlite
WORKDIR /app

RUN install -d -m 0700 -o node -g node /var/lib/hexmap

COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/collaboration ./collaboration
COPY --from=build /app/ops/serve-collaboration.mjs ./ops/serve-collaboration.mjs
COPY --from=build /app/apps/studio/src ./apps/studio/src
COPY --from=build /app/apps/studio/vendor ./apps/studio/vendor
COPY --from=build /app/shared/contracts/protocol ./shared/contracts/protocol
COPY --from=build /app/artifacts/web ./artifacts/web

USER node
EXPOSE 3100
CMD ["node", "ops/serve-collaboration.mjs"]
