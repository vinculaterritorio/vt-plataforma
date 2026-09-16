#!/usr/bin/env bash
#
# Entorno local completo — base de datos, API y frontend.
#
#   pnpm dev
#
# Deja tres cosas corriendo:
#   PostgreSQL  127.0.0.1:55432   (clúster propio del proyecto)
#   vt-api      localhost:3001    (no se visita directo)
#   vt-web      localhost:3000    ← aquí entras
#
# El navegador habla sólo con el 3000: Next reescribe /api/v1 hacia la API para que
# la cookie de sesión (HttpOnly, SameSite=Lax) viaje en el mismo origen.
#
# Antes de dar nada por terminado: `pnpm verify` (tipos, tests, fronteras, contraste,
# contrato y build) y `pnpm verify --e2e` con este entorno levantado, que además barre
# todas las rutas y comprueba el acceso por rol.
set -euo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO"

# El .env de la raiz es la unica fuente (CLAUDE.md). Este guion exigia
# `apps/api/.env`, un fichero que la propia regla prohibe: quien la siguiera no
# podia arrancar el entorno local.
if [ ! -f .env ]; then
  echo "Falta .env en la raiz. Es la unica fuente de variables; ver docs/operaciones/VARIABLES-DE-ENTORNO.md"; exit 1
fi

echo "▸ Base de datos"
./scripts/db-local.sh start
./scripts/db-local.sh status

pids=()
limpiar() {
  echo
  echo "▸ Deteniendo API y frontend (la base sigue arriba; pnpm db stop la detiene)"
  for pid in "${pids[@]:-}"; do kill "$pid" 2>/dev/null || true; done
  wait 2>/dev/null || true
}
trap limpiar EXIT INT TERM

echo "▸ vt-api  → http://localhost:3001/api/v1"
pnpm --dir apps/api dev & pids+=($!)

echo "▸ vt-web  → http://localhost:3000"
# `next dev` NO lee el .env de la raiz: Next solo mira apps/web/.env*, que esta
# prohibido (CLAUDE.md, #72, #122). Sin API_ORIGIN no hay reescritura y /api/v1
# lo sirve Next con un 404, que es como se veia este fallo. Se lee de la fuente
# unica y se exporta al hijo; el entorno real sigue mandando sobre el fichero.
export API_ORIGIN="${API_ORIGIN:-$(node -e "process.loadEnvFile('.env');process.stdout.write(process.env.API_ORIGIN||'http://localhost:3001')")}"
echo "  API_ORIGIN=$API_ORIGIN"
pnpm --dir apps/web dev & pids+=($!)

echo
echo "Entra por http://localhost:3000 — te llevará a la puerta única."
wait
