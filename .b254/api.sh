#!/usr/bin/env bash
# Corre ficheros de prueba del API contra un clon desechable de la base molde.
# Uso: bash .b254/api.sh <molde> [ficheros de prueba...]
MOLDE=$1; shift
P="docker exec -i vt_postgres psql"
SUYA="${MOLDE}_api"
$P -U postgres -d postgres -qc "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname IN ('$SUYA','$MOLDE') AND pid<>pg_backend_pid()" >/dev/null
$P -U postgres -d postgres -qc "DROP DATABASE IF EXISTS $SUYA" >/dev/null
$P -U postgres -d postgres -qc "CREATE DATABASE $SUYA TEMPLATE $MOLDE OWNER vt_migrator" || exit 3
$P -U postgres -d postgres -qc "GRANT CONNECT ON DATABASE $SUYA TO vt_app" >/dev/null
export DATABASE_URL="postgresql://vt_app:vt_password_dev@127.0.0.1:55432/$SUYA"
export DATABASE_MIGRATION_URL="postgresql://vt_migrator:vt_password_dev@127.0.0.1:55432/$SUYA"
export NODE_ENV=test
[ "$1" = "@lista" ] && set -- $(cat .b254/lista.txt)
cd apps/api && npx vitest run "$@" 2>&1 | tail -${COLA:-60}
