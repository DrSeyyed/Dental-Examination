FROM node:24-bookworm-slim AS dependencies
WORKDIR /app
RUN apt-get update \
    && apt-get install -y --no-install-recommends python3 make g++ \
    && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
RUN npm ci \
    && node --input-type=module -e "import Database from 'better-sqlite3'; import bcrypt from 'bcrypt'; const db=new Database(':memory:'); if(db.prepare('SELECT 1 AS ok').get().ok!==1)process.exit(1); db.close(); if(!bcrypt.compareSync('build-check',bcrypt.hashSync('build-check',4)))process.exit(1)"

FROM dependencies AS builder
COPY . .
RUN npm run check && npm run build
RUN npm prune --omit=dev

FROM node:24-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production PORT=3000 HOST=0.0.0.0 DATABASE_PATH=/app/data/database.sqlite AUDIO_STORAGE_PATH=/app/data/recordings BODY_SIZE_LIMIT=256M
COPY --from=builder /app/build ./build
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/package.json ./package.json
COPY migrations ./migrations
COPY scripts ./scripts
RUN mkdir -p /app/data/recordings && chown -R node:node /app/data && chmod 700 /app/data /app/data/recordings
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||'3000')+'/login').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node","build"]
