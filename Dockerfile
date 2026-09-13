# API NestJS — imagen de producción (Railway).
# Runtime = tsx, el mismo de dev y compose: `nest build` emite ESM sin extensiones
# que node no carga. El typecheck lo cubre CI (sast.yml), no esta imagen.
FROM node:22-alpine

WORKDIR /app
RUN npm install -g pnpm@9.12.0

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/api/package.json ./apps/api/
COPY packages ./packages
RUN pnpm install --frozen-lockfile --filter @vt/api...

COPY apps/api ./apps/api

ENV NODE_ENV=production
WORKDIR /app/apps/api
EXPOSE 3001
CMD ["pnpm", "exec", "tsx", "src/main.ts"]
