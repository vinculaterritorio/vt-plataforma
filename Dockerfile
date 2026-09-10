# API — NestJS Backend (Production)
FROM node:22-alpine AS builder

WORKDIR /app

# Instalar pnpm
RUN npm install -g pnpm@9

# Copiar solo lo necesario (sin pnpm-workspace.yaml que Railway no detecta)
COPY package.json pnpm-lock.yaml ./
COPY pnpm-workspace.yaml ./
COPY apps/api ./apps/api
COPY packages ./packages

# Instalar (skip scripts para evitar issues)
RUN pnpm install --frozen-lockfile --ignore-scripts

# Build solo la API
RUN cd apps/api && npm run build

# Runtime - imagen final
FROM node:22-alpine

WORKDIR /app

# Instalar pnpm para ejecutar start
RUN npm install -g pnpm@9

# Copiar archivo de configuración
COPY package.json ./

# Copiar API compilada
COPY --from=builder /app/apps/api/dist ./apps/api/dist
COPY --from=builder /app/apps/api/node_modules ./apps/api/node_modules
COPY --from=builder /app/apps/api/package.json ./apps/api/

# Puerto
EXPOSE 3001

# Ejecutar
CMD ["node", "apps/api/dist/apps/api/src/main.js"]
