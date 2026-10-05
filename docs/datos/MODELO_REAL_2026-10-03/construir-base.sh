#!/usr/bin/env bash
# Construye (o borra) la base desechable sobre la que se mide el modelo real (#298).
#
# Aplica db/migrations en orden de nombre sobre una base vacía, igual que la
# puerta (`scripts/verificacion-autoritativa.sh`, `aplicar_migraciones`). No toca
# `vt` ni ninguna otra base: crea `vt_modelo_298` y nada más.
#
#   bash docs/datos/MODELO_REAL_2026-10-03/construir-base.sh           # la crea
#   bash docs/datos/MODELO_REAL_2026-10-03/construir-base.sh --borrar  # la quita
set -uo pipefail
raiz="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
cd "$raiz"
BASE="vt_modelo_298"
CONTENEDOR="${CONTENEDOR_PG:-vt_postgres}"
p() { docker exec -i "$CONTENEDOR" psql -v ON_ERROR_STOP=1 "$@"; }

p -U postgres -d postgres -qc "DROP DATABASE IF EXISTS $BASE" 2>/dev/null || { echo "✗ no se pudo borrar $BASE"; exit 1; }
if [ "${1:-}" = "--borrar" ]; then echo "✓ $BASE borrada"; exit 0; fi

p -U postgres -d postgres -qc "CREATE DATABASE $BASE OWNER vt_migrator" || exit 1
aplicadas=0
for archivo in $(ls -1 db/migrations/*.sql | sort); do
  [ -s "$archivo" ] || continue
  if ! salida=$(p -U vt_migrator -d "$BASE" -q -f - < "$archivo" 2>&1 >/dev/null); then
    echo "✗ falló $(basename "$archivo")"; echo "$salida" | tail -5; exit 1
  fi
  aplicadas=$((aplicadas + 1))
done
echo "✓ $BASE: $aplicadas de $(ls -1 db/migrations/*.sql | wc -l | tr -d ' ') migraciones sobre base vacía"
