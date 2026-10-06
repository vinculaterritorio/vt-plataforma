#!/usr/bin/env bash
# uso: construir.sh <base vt_335_*>
# Base vacía + las migraciones de db/migrations en orden de nombre, como
# vt_migrator, y los recibos con el sello de SELLOS.txt: lo mismo que hace
# `aplicar_migraciones` en scripts/verificacion-autoritativa.sh.
set -uo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
BASE="$1"; solo335 "$BASE"; cd "$REPO"
borrar "$BASE"
admin -qc "CREATE DATABASE $BASE OWNER vt_migrator" || exit 1
n=0; nombres=""
for a in $(ls -1 db/migrations/*.sql | sort); do
  [ -s "$a" ] || continue
  if ! s=$(mig "$BASE" -q -f - < "$a" 2>&1 >/dev/null); then echo "✗ falló $(basename "$a")"; echo "$s" | tail -5; exit 1; fi
  n=$((n+1)); nombres="$nombres$(basename "$a")|"
done
printf '%s' "$nombres" | tr '|' '\n' | grep . | while read -r nombre; do
  sello=$(awk -v n="$nombre" '$2==n {print $1}' db/migrations/SELLOS.txt)
  [ -n "$sello" ] || continue
  printf "INSERT INTO schema_migration (nombre, sello) VALUES ('%s','%s') ON CONFLICT (nombre) DO NOTHING;\n" "$nombre" "$sello"
done | mig "$BASE" -q -f - || { echo "✗ no se pudieron registrar los recibos"; exit 1; }
echo "✓ $BASE: $n migraciones sobre base vacía; recibos: $(sup "$BASE" -tAc 'SELECT count(*) FROM schema_migration')"
