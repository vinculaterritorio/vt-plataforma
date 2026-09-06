#!/usr/bin/env bash
#
# Comprobación rápida mientras se trabaja. NO es la puerta.
#
#   pnpm verify            estático: tipos, tests, fronteras, contraste, contrato
#   pnpm verify --e2e      además, sondas contra un entorno levantado
#
# Existe porque «no hay errores nuevos» no es una verificación: una pantalla que
# nadie visitó puede llevar rota semanas. Lo estático se ejecuta siempre; las sondas
# necesitan `pnpm dev` en otra terminal.
#
# LO QUE ESTO NO COMPRUEBA, y conviene saberlo antes de fiarse:
#   · el lint;
#   · el build del front, que es lo único que caza una página a la que le falta
#     su hoja de estilos —`tsc --noEmit` la da por buena y la página responde 500—;
#   · las diez suites SQL de ataque de db/tests;
#   · que las migraciones apliquen sobre una base VACÍA;
#   · las pruebas de navegador.
#
# Todo eso lo hace `scripts/verificacion-autoritativa.sh`, que además construye la
# base desde cero y es el mismo guion que ejecuta GitHub Actions. Corre aquí lo
# rápido; antes de dar algo por hecho, corre la puerta:
#
#   docker run -d --name vt_ci_pg -e POSTGRES_PASSWORD=vt_password_dev -p 55433:5432 postgres:18-alpine
#   PSQL_BIN="docker exec -i vt_ci_pg psql" PGPORT_APP=55433 bash scripts/verificacion-autoritativa.sh
set -uo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO"

fallos=0
paso() {
  local nombre="$1"; shift
  printf '▸ %-34s ' "$nombre"
  if salida=$("$@" 2>&1); then
    echo "ok"
  else
    echo "FALLÓ"
    echo "$salida" | tail -12 | sed 's/^/    /'
    fallos=$((fallos + 1))
  fi
}

echo "════ Verificación ════"
paso "tipos · api"        pnpm --dir apps/api typecheck
paso "tipos · web"        pnpm --dir apps/web typecheck
paso "tests · api"        pnpm --dir apps/api test
paso "tests · web"        pnpm --dir apps/web test
paso "fronteras (ADR-001)" node scripts/check-boundaries.mjs
paso "contraste AA"       node scripts/check-contrast.mjs packages/ui/src/styles/tokens.css
paso "contrato OpenAPI"   pnpm dlx @apidevtools/swagger-cli validate ../specs/001-vs01/contracts/openapi.yaml
paso "build · api"        pnpm --dir apps/api build

if [ "${1:-}" = "--e2e" ]; then
  echo
  echo "════ Sondas (requieren pnpm dev en otra terminal) ════"
  paso "barrido de rutas"   node scripts/probe-rutas.mjs
  paso "acceso por rol"     node scripts/probe-acceso.mjs
fi

echo
if [ "$fallos" -eq 0 ]; then
  echo "════ Todo pasa ════"
else
  echo "════ $fallos comprobación(es) fallida(s) ════"
fi
exit "$fallos"
