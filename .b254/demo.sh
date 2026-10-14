#!/usr/bin/env bash
# Corre la semilla de demostración y su reversión como vt_migrator (FORCE aplica)
# sobre un clon desechable de vt_b254, para ver que 0073 no las rompe.
P="docker exec -i vt_postgres psql"
DB=vt_b254_demo
$P -U postgres -d postgres -qc "DROP DATABASE IF EXISTS $DB" >/dev/null 2>&1
$P -U postgres -d postgres -qc "CREATE DATABASE $DB TEMPLATE vt_b254 OWNER vt_migrator" || exit 3
$P -U postgres -d $DB -qc "UPDATE authentication_identity SET email = 'demo-a@prueba.invalid' WHERE vt_identity_id = '00000000-0000-4000-8000-000000000031';
UPDATE authentication_identity SET email = 'demo-b@prueba.invalid' WHERE vt_identity_id = '00000000-0000-4000-8000-000000000032';
UPDATE authentication_identity SET email = 'demo-c@prueba.invalid' WHERE vt_identity_id = '00000000-0000-4000-8000-000000000033';"
VARS="-v correo_a=demo-a@prueba.invalid -v correo_b=demo-b@prueba.invalid -v correo_c=demo-c@prueba.invalid -v org_empresa=00000000-0000-4000-8000-000000000004"
echo "--- semilla"
$P -U vt_migrator -d $DB -v ON_ERROR_STOP=1 $VARS -f - < db/seed-demo-operadores.sql 2>&1 | grep -E "ERROR|contextos|demo-" | head -12
echo "--- membresias hacia de300000 tras la semilla"
$P -U postgres -d $DB -tAc "SELECT count(*) FROM membership WHERE organization_id::text LIKE 'de300000%' OR (organization_id = '00000000-0000-4000-8000-000000000004' AND vt_identity_id = '00000000-0000-4000-8000-000000000033')"
echo "--- reversion"
$P -U vt_migrator -d $DB -v ON_ERROR_STOP=1 $VARS -f - < db/seed-demo-operadores-revertir.sql 2>&1 | grep -E "ERROR" | head -5
$P -U postgres -d $DB -tAc "SELECT count(*) FROM membership WHERE organization_id::text LIKE 'de300000%'"
$P -U postgres -d postgres -qc "DROP DATABASE IF EXISTS $DB" >/dev/null 2>&1
