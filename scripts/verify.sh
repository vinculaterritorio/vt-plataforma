#!/usr/bin/env bash
#
# Puerta de verificación — todo lo que tiene que pasar antes de dar algo por hecho.
#
#   pnpm verify            estático: tipos, tests, fronteras, contraste, contrato
#   pnpm verify --e2e      además, sondas contra un entorno levantado
#
# Existe porque «no hay errores nuevos» no es una verificación: una pantalla que
# nadie visitó puede llevar rota semanas. Lo estático se ejecuta siempre; las sondas
# necesitan `pnpm dev` en otra terminal.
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
