#!/usr/bin/env bash
# uso: mutar.sh <plantilla con los borradores, p. ej. vt_335_d0> <salida de referencia> [mutación.sql …]
# Por cada mutación: clona la plantilla, aplica la mutación como vt_migrator,
# corre casos-335-fase2.sql y dice qué casos cambian frente a la referencia.
set -uo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
T="$1"; REF="$2"; shift 2; solo335 "$T"
CASOS="${CASOS:-$F2/casos-335-fase2.sql}"
[ $# -gt 0 ] || set -- $(ls -1 "$F2"/mutaciones/m*.sql | sort -V)
for m in "$@"; do
  n=$(basename "$m" .sql)
  clonar "$T" vt_335_mut >/dev/null || { echo "✗ no clona para $n"; continue; }
  if ! e=$(mig vt_335_mut -q -f - < "$m" 2>&1); then echo "✗ $n: la mutación no aplica: $e"; borrar vt_335_mut; continue; fi
  sup vt_335_mut -f - < "$CASOS" > "$SAL/mut.$n.txt" 2> "$SAL/mut.$n.err"; rc=$?
  cambian=$(diff "$REF" "$SAL/mut.$n.txt" | grep -c '^>')
  echo "── $n · psql=$rc · casos que cambian: $cambian"
  diff "$REF" "$SAL/mut.$n.txt" | grep '^>' | cut -c3-160 | sed 's/^/     /'
  borrar vt_335_mut
done
