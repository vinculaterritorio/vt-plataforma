#!/usr/bin/env bash
# uso: suites.sh <prefijo vt_335_X> <etiqueta> [directorio de suites, por defecto db/tests]
# Corre cada suite de db/tests como la puerta: un clon propio de <prefijo>_ten
# (cross-tenant.sql) o de <prefijo>_mod (el resto), psql como superusuario, stdout
# y stderr por separado, y el juez scripts/juzgar-suite-sql.mjs.
set -uo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
P="$1"; E="$2"; DIR="${3:-db/tests}"; solo335 "$P"; cd "$REPO"
SAL="$SAL/suites-$E"; rm -rf "$SAL"; mkdir -p "$SAL"
ok=0; mal=0; rojas=""
for a in $(ls -1 "$DIR"/*.sql | sort); do
  n=$(basename "$a"); [ "$n" = seed-test-tenants.sql ] && continue
  case "$n" in cross-tenant.sql) db="${P}_ten";; *) db="${P}_mod";; esac
  s="${P}_s"
  clonar "$db" "$s" >/dev/null || { echo "  ✗ no clona para $n"; mal=$((mal+1)); continue; }
  err="$SAL/${n%.sql}.err"; out="$SAL/${n%.sql}.out"
  sup "$s" -f - < "$a" 2> "$err" > "$out"
  if v=$(node scripts/juzgar-suite-sql.mjs "$a" "$err" < "$out"); then ok=$((ok+1)); echo "  ✓ $v"
  else mal=$((mal+1)); rojas="$rojas $n"; echo "  ✗ $v" | head -8; fi
  borrar "$s"
done
echo "== $E: $mal fallan | $ok pasan (de $((ok+mal)) suites)${rojas:+ · en rojo:$rojas}"
