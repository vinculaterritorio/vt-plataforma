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
# El proceso anuncia el commit al arrancar y el vigia lo lee de los logs de
# Railway. No sale al publico: `health.controller.ts` tiene escrito desde su
# primer dia que no publica versiones, y eso no se toca aqui.
#
# EN RAILWAY la identidad NO entra por aqui: su CLI no admite `--build-arg`
# (medido con la version 5.35), asi que `scripts/desplegar-api.sh` la fija como
# variable del servicio antes de subir. Este `ARG` sirve para una construccion
# local —`docker build --build-arg VT_COMMIT=$(git rev-parse HEAD)`— y para que
# la imagen tenga un valor por defecto honesto si nadie la fija.
#
# `desconocido` por defecto a proposito: una imagen construida sin pasar el
# argumento lo DICE, en vez de mentir con un valor plausible.
ARG VT_COMMIT=desconocido
ENV VT_COMMIT=$VT_COMMIT

ENV NODE_ENV=production

# ── No correr como root ───────────────────────────────────────────────────────
# La imagen base `node` ya trae el usuario `node` (uid 1000). Root dentro del
# contenedor es root fuera si hay un escape, y un API nacional no tiene por qué
# correr con ese privilegio: no escribe en disco (los logs van a stdout) ni abre
# puertos < 1024. Se le da a `node` la propiedad de /app para que `pnpm exec` y
# `tsx` puedan leer el árbol y escribir su caché bajo /home/node.
RUN chown -R node:node /app
USER node

WORKDIR /app/apps/api
EXPOSE 3001
CMD ["pnpm", "exec", "tsx", "src/main.ts"]
