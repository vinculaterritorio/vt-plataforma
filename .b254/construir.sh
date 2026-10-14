#!/usr/bin/env bash
# Construye bases desechables (DB, DB_ten, DB_mod) con todas las migraciones del árbol.
# Uso: bash .b254/construir.sh vt_b254    (desde la raíz del worktree)
set -e
DB=${1:-vt_b254}
P="docker exec -i vt_postgres psql -v ON_ERROR_STOP=1 -q"
$P -U postgres -d postgres -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname IN ('$DB','${DB}_ten','${DB}_mod') AND pid<>pg_backend_pid()" >/dev/null
for d in $DB ${DB}_ten ${DB}_mod; do $P -U postgres -d postgres -c "DROP DATABASE IF EXISTS $d"; done
$P -U postgres -d postgres -c "CREATE DATABASE $DB OWNER vt_migrator"
n=0
for f in $(ls -1 db/migrations/*.sql | sort); do
  [ -s "$f" ] || continue
  if [ -n "$SIN" ] && [ "$(basename "$f")" = "$SIN" ]; then echo "omitida $SIN"; continue; fi
  $P -U vt_migrator -d $DB -f - < "$f" >/dev/null || { echo "FALLO $f"; exit 1; }
  n=$((n+1))
done
echo "$n migraciones"
$P -U postgres -d postgres -c "CREATE DATABASE ${DB}_ten TEMPLATE $DB OWNER vt_migrator"
$P -U postgres -d ${DB}_ten -f - < db/tests/seed-test-tenants.sql >/dev/null
$P -U vt_migrator -d $DB -f - < db/seed-dev.sql >/dev/null || { echo "FALLO seed-dev"; exit 1; }
$P -U postgres -d $DB -f - < db/seeds/indicadores-propuestos.sql >/dev/null
$P -U postgres -d postgres -c "CREATE DATABASE ${DB}_mod TEMPLATE $DB OWNER vt_migrator"
$P -U postgres -d postgres -c "GRANT CONNECT ON DATABASE $DB TO vt_app" >/dev/null
echo listo
