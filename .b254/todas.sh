#!/usr/bin/env bash
# Corre todas las suites de db/tests contra las bases molde de un prefijo.
# Uso: bash .b254/todas.sh vt_b254
PRE=${1:-vt_b254}
rotas=0; total=0
for f in db/tests/*.sql; do
  n=$(basename "$f")
  [ "$n" = seed-test-tenants.sql ] && continue
  m="${PRE}_mod"; [ "$n" = cross-tenant.sql ] && m="${PRE}_ten"
  total=$((total+1))
  if salida=$(bash .b254/suite.sh "$m" "$f" 2>&1); then echo "  ok $salida" | head -1; else rotas=$((rotas+1)); echo "  XX $salida" | head -6; fi
done
echo "suites: $total, en rojo: $rotas"
