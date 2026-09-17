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

# ── Identidad del artefacto — #173 ────────────────────────────────────────────
# El despliegue de Railway NO declara commit: se sube por CLI y lo unico que
# queda es el digest de la imagen. Medido el 17-09-2026, y con consecuencias:
# produccion corrio veinte horas un codigo que nadie podia nombrar, incluido un
# defecto de datos ya arreglado en `main`.
#
# El commit entra COMO ARGUMENTO DE CONSTRUCCION y se queda dentro de la imagen.
# A partir de ahi el proceso lo anuncia al arrancar, y el vigia lo lee de los
# logs de Railway. No sale al publico: `health.controller.ts` tiene escrito desde
# su primer dia que no publica versiones, y eso no se toca aqui.
#
# `desconocido` por defecto a proposito: una imagen construida sin pasar el
# argumento lo DICE, en vez de mentir con un valor plausible.
ARG VT_COMMIT=desconocido
ENV VT_COMMIT=$VT_COMMIT

ENV NODE_ENV=production
WORKDIR /app/apps/api
EXPOSE 3001
CMD ["pnpm", "exec", "tsx", "src/main.ts"]
