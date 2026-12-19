# Drizzle Studio for local development (`bun run db:studio` from the repo root).
# It installs its own copy of drizzle-kit: the host's node_modules are built for
# macOS and won't run in this Linux container. compose.yaml mounts the API's
# drizzle.config.ts and src/ read-only at /app.
FROM node:22-alpine

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force

USER node
EXPOSE 4983
CMD ["npx", "drizzle-kit", "studio", "--host", "0.0.0.0", "--port", "4983"]
