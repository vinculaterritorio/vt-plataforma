#!/usr/bin/env bash
# Corre una suite de db/tests sobre un clon desechable de la base molde y la juzga.
# Uso: bash .b254/suite.sh <molde> <archivo.sql>
MOLDE=$1; ARCHIVO=$2
P="docker exec -i vt_postgres psql"
SUYA="${MOLDE}_s"
$P -U postgres -d postgres -qc "DROP DATABASE IF EXISTS $SUYA" >/dev/null 2>&1
$P -U postgres -d postgres -qc "CREATE DATABASE $SUYA TEMPLATE $MOLDE OWNER vt_migrator" || exit 3
mkdir -p .b254/out
ERR=".b254/out/$(basename "$ARCHIVO" .sql).$MOLDE.err"
OUT=".b254/out/$(basename "$ARCHIVO" .sql).$MOLDE.out"
$P -U postgres -d "$SUYA" -f - < "$ARCHIVO" > "$OUT" 2> "$ERR"
node scripts/juzgar-suite-sql.mjs "$ARCHIVO" "$ERR" < "$OUT"
rc=$?
$P -U postgres -d postgres -qc "DROP DATABASE IF EXISTS $SUYA" >/dev/null 2>&1
exit $rc
