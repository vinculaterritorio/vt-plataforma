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
# El proceso anuncia el commit al arrancar y, desde #237, lo publica en
# `/health` (campo `commit`, solo el SHA validado; el balance esta escrito en
# `health.controller.ts`). El vigia lo lee de ahi y usa los logs de respaldo.
#
# EN RAILWAY el CLI no admite `--build-arg` (medido con la version 5.35), asi
# que `scripts/desplegar-api.sh` fija `VT_COMMIT` como variable del servicio
# antes de subir. Esa variable llega al proceso en ejecucion y, si Railway la
# entrega tambien como argumento de construccion (su documentacion dice que si;
# NO MEDIDO), entra por este `ARG` y se hornea en el bloque de abajo. Fuera de
# Railway: `docker build --build-arg VT_COMMIT=$(git rev-parse HEAD)`.
#
# `desconocido` por defecto a proposito: una imagen construida sin pasar el
# argumento lo DICE, en vez de mentir con un valor plausible.
ARG VT_COMMIT=desconocido
ENV VT_COMMIT=$VT_COMMIT

# ── El commit, HORNEADO en la imagen — #237 ───────────────────────────────────
# La variable de arriba se pisa en tiempo de ejecucion con la del servicio, asi
# que una vuelta atras desde el panel de Railway corre la imagen vieja con la
# variable nueva. Un FICHERO escrito aqui no se pisa: viaja con la imagen. La
# app lo lee primero (`apps/api/src/identidad-de-build.ts`) y cae a la variable
# si no trae un SHA.
#
# Si Railway entrega la variable del servicio `VT_COMMIT` como argumento de
# construccion (su documentacion dice que expone las variables del servicio a
# los `ARG` declarados), el fichero lleva el commit de verdad. Si no, lleva
# `desconocido`, la app lo descarta y todo queda como antes de #237. NO MEDIDO
# en Railway al escribir esto: se comprueba en el primer despliegue.
#
# `RAILWAY_GIT_COMMIT_SHA` solo existe cuando el servicio despliega desde
# GitHub (#70); con `railway up` no llega. Se acepta como segunda opcion.
# El valor NO se valida aqui: lo valida la app al leerlo (SHA o nada).
ARG RAILWAY_GIT_COMMIT_SHA=
RUN c="$VT_COMMIT"; \
    case "$c" in desconocido|"") c="$RAILWAY_GIT_COMMIT_SHA" ;; esac; \
    printf '%s\n' "${c:-desconocido}" > /app/apps/api/.vt-commit

ENV NODE_ENV=production

# ── No correr como root ───────────────────────────────────────────────────────
# La imagen base `node` ya trae el usuario `node` (uid 1000). Root dentro del
# contenedor es root fuera si hay un escape, y un API nacional no tiene por qué
# correr con ese privilegio: no escribe en disco (los logs van a stdout) ni abre
# puertos < 1024. Se le da a `node` la propiedad de /app para que `pnpm exec` y
# `tsx` puedan leer el árbol y escribir su caché bajo /home/node.
RUN chown -R node:node /app

# El commit horneado NO es de `node` (#237, ataque de QA/CONTRA): con el `chown`
# de arriba el proceso podia reescribirlo en ejecucion, y como la app lo relee
# en cada `/health` sin cachear, `/health` cambiaba sin reiniciar. Root y 0444:
# `node` no lo puede abrir para escribir. LIMITE: el directorio `apps/api` si es
# de `node`, asi que podria BORRARLO y crear otro; eso ya exige ejecutar codigo
# arbitrario dentro del contenedor, y entonces el commit es el menor problema.
RUN chown root:root /app/apps/api/.vt-commit && chmod 0444 /app/apps/api/.vt-commit
USER node

WORKDIR /app/apps/api
EXPOSE 3001
CMD ["pnpm", "exec", "tsx", "src/main.ts"]
