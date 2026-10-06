#!/usr/bin/env bash
# uso: aplicar.sh <base vt_335_*> <rol: vt_migrator|postgres> <fichero.sql> [más ficheros]
# Aplica cada fichero como lo haría migrar.mjs: psql -q -v ON_ERROR_STOP=1, el
# SQL por la entrada estándar. Se detiene en el primero que falle. Imprime el
# código de salida de psql y el stderr de cada uno.
set -uo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
BASE="$1"; ROL="$2"; shift 2; solo335 "$BASE"
for f in "$@"; do
  n=$(basename "$f")
  salida=$(docker exec -i "$CONT" psql -U "$ROL" -d "$BASE" -X -q -v ON_ERROR_STOP=1 -f - < "$f" 2>&1); rc=$?
  if [ $rc -eq 0 ]; then
    echo "  ✓ $n (psql=0)${salida:+ · salida: $(echo "$salida" | tr '\n' ' ' | cut -c1-300)}"
  else
    echo "  ✗ $n (psql=$rc)"; echo "$salida" | sed 's/^/      /'
    exit $rc
  fi
done
