#!/usr/bin/env bash
# Prueba de la migración SELLADA 0112 (#355, interina I-29) sobre la cadena
# hasta la 0111 — 15-10-2026. Vive junto a las de #335 porque usa su `lib.sh`.
#
# Lo que una migración «que aplicó sin error» no dice:
#   N-2   con `need` a nombre de otro propietario, aborta diciendo de quién, y
#         el superusuario, a mano, sí la aplica;
#   paso 0: con la política de escritura de `need` cambiada, o con RLS en
#         `organization`, aborta antes de tocar nada;
#   y que sobre la cadena aplica, dos veces, sin perder filas, y que la
#   relación nace vacía (nadie lee nada nuevo hasta que se marque a alguien).
# Mutaciones de control de la MIGRACIÓN (cada una aborta en la postcondición):
#   la regla SECURITY DEFINER; la regla sin el EXISTS de la relación; la
#   política de `need` para todo comando (escribiría); el disparador sólo en UPDATE; UPDATE de
#   toda la tabla para la aplicación; una política abierta (USING (true)) en
#   `regional_observation`; una hija (`file_asset`) que también usa la regla;
#   sin el disparador que frena cambiar el tipo de quien observa (O-2).
# Mutaciones de control de la SUITE, sobre la base ya migrada (CONTRA O-2):
#   la regla sin `lectora.kind = 'estado'` → FALLA 355-T-5 y sólo ése;
#   el disparador de organization que deja pasar todo → FALLA 355-T-1a/b/c y 355-T-4.
# La SUITE db/tests/gobierno-regional-observa-su-region.sql: sin la 0112 sale
# en rojo (aborta en 355-00b); con ella, todo PASA. Sus mutaciones de la regla
# (sin el EXISTS, sin la vigencia) van dentro de la suite (355-M-1, 355-M-2).
# Y cross-tenant.sql: sin la 0112 da FALLA en 355-G1.
#
# uso: prueba-0112.sh <plantilla>
#   <plantilla>: base vt_335_* con las migraciones hasta la 0111 (o la 0112) y
#   las semillas de desarrollo, p. ej. `CREATE DATABASE vt_335_h TEMPLATE
#   vt_ci_modulos`. Si la plantilla ya trae la 0112, se revierte en la COPIA
#   ${B}0 con «CÓMO SE REVIERTE» de su cabecera y se borra su recibo. Sólo
#   escribe en bases vt_335_x*.
set -uo pipefail
. "${LIB_335:-$(dirname "${BASH_SOURCE[0]}")/lib.sh}"
REPO="${REPO_335:-$(cd "$F2/../../../.." && pwd)}"
PLANTILLA="${1:?uso: prueba-0112.sh <plantilla vt_335_*>}"; solo335 "$PLANTILLA"
M112=$(ls "$REPO"/db/migrations/0112_*.sql)
SUITE="$REPO/db/tests/gobierno-regional-observa-su-region.sql"
B=vt_335_x
pasan=0; fallan=0
si()  { pasan=$((pasan+1));  echo "   PASA  $1"; }
no()  { fallan=$((fallan+1)); echo "   FALLA $1"; }
espera() { if [ "$2" = "0" ]; then si "$1"; else no "$1"; fi; }
huella() { docker exec -i "$CONT" pg_dump -U postgres -s -d "$1" | grep -vE '^\\(un)?restrict ' | sha256sum | cut -c1-16; }
aplica() { solo335 "$1"; docker exec -i "$CONT" psql -U "$2" -d "$1" -X -q -v ON_ERROR_STOP=1 -f - < "$3" 2>&1; }
uno() { sup "$1" -tAc "$2" | tr -d '[:space:]'; }
# tabla / regla / disparador / política de need
piezas() { uno "$1" "SELECT (to_regclass('public.regional_observation') IS NOT NULL)::int||'/'||(SELECT count(*) FROM pg_proc WHERE proname IN ('vt_empresas_que_observa','vt_regional_observation_valida','vt_organization_tipo_no_cambia_si_observa'))||'/'||(SELECT count(*) FROM pg_policy WHERE polname = 'need_convertida_la_lee_quien_observa_su_region')"; }
filas() { uno "$1" "SELECT (SELECT count(*) FROM need)||'/'||(SELECT count(*) FROM organization)"; }
reemplaza() { python3 -c 'import sys; s=open(sys.argv[1],encoding="utf8").read(); a,b=sys.argv[2],sys.argv[3]; assert s.count(a)==1, ("no aparece una vez", a); sys.stdout.write(s.replace(a,b))' "$M112" "$1" "$2"; }
mutada_txt() { reemplaza "$2" "$3" | docker exec -i "$CONT" psql -U "${4:-vt_migrator}" -d "$1" -X -q -v ON_ERROR_STOP=1 -f - 2>&1; }
juzga() { sup "$1" -f - < "$2" 2> /tmp/prueba-0112.err | node "$REPO/scripts/juzgar-suite-sql.mjs" "$2" /tmp/prueba-0112.err; }

clonar "$PLANTILLA" ${B}0 >/dev/null
if [ "$(piezas ${B}0)" != "0/0/0" ]; then
  echo "la plantilla $PLANTILLA trae la 0112 ($(piezas ${B}0)): se revierte en la copia ${B}0"
  { echo "BEGIN;
DROP POLICY IF EXISTS need_convertida_la_lee_quien_observa_su_region ON need;
DROP FUNCTION IF EXISTS vt_empresas_que_observa();
DROP TRIGGER IF EXISTS organization_tipo_no_cambia_si_observa ON organization;
DROP FUNCTION IF EXISTS vt_organization_tipo_no_cambia_si_observa();
DROP TABLE IF EXISTS regional_observation;
DROP FUNCTION IF EXISTS vt_regional_observation_valida();
DELETE FROM schema_migration WHERE nombre LIKE '0112\_%';
COMMIT;"; } | sup ${B}0 -q -v ON_ERROR_STOP=1 >/dev/null || exit 1
fi
[ "$(piezas ${B}0)" = "0/0/0" ] || { echo "✗ la copia ${B}0 sigue con piezas de la 0112"; borrar ${B}0; exit 2; }
echo "plantilla ${B}0: necesidades/organizaciones = $(filas ${B}0); $(uno ${B}0 'SELECT count(*) FROM schema_migration') recibos"

echo "════ la suite sobre la cadena SIN la 0112 sale en rojo ════"
v=$(juzga ${B}0 "$SUITE"); echo "      │ $(echo "$v" | head -1)"
espera "sin la 0112 la suite no pasa (aborta en 355-00b)" "$(echo "$v" | head -1 | grep -q '0 PASA, 1 FALLA'; echo $?)"

echo "════ datos de la cadena: aplica, dos veces, sin perder filas ════"
clonar ${B}0 ${B}1 >/dev/null
antes=$(filas ${B}1)
aplica ${B}1 vt_migrator "$M112" >/dev/null; r1=$?
aplica ${B}1 vt_migrator "$M112" >/dev/null || r1=1
espera "0112, y otra vez, como vt_migrator: rc 0" "$r1"
espera "no se pierde ninguna fila ($antes)" "$([ "$(filas ${B}1)" = "$antes" ]; echo $?)"
espera "la tabla, sus tres funciones y la política" "$([ "$(piezas ${B}1)" = "1/3/1" ]; echo $?)"
espera "la relación nace vacía" "$([ "$(uno ${B}1 'SELECT count(*) FROM regional_observation')" = "0" ]; echo $?)"
v=$(juzga ${B}1 "$SUITE"); echo "      │ $v"
espera "con la 0112 la suite da todo PASA" "$(echo "$v" | grep -qE ': [0-9]+ PASA, 0 FALLA · mínimo declarado [0-9]+$'; echo $?)"

echo "════ mutaciones de forma: cada una aborta en la postcondición ════"
forma_mal() { # nombre, patrón, viejo, nuevo [, usuario]
  clonar ${B}0 ${B}5 >/dev/null
  salida=$(mutada_txt ${B}5 "$3" "$4" "${5:-vt_migrator}"); rc=$?
  espera "$1: aborta" "$([ $rc -ne 0 ] && echo "$salida" | grep -q "$2" && [ "$(piezas ${B}5)" = "0/0/0" ]; echo $?)"
}
forma_mal "la regla SECURITY DEFINER" "0112: postcondición: la función vt_empresas_que_observa" \
  "RETURNS uuid[]
LANGUAGE sql STABLE AS" "RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER AS"
forma_mal "la regla sin el EXISTS de la relación" "0112: postcondición: la función vt_empresas_que_observa" \
  "         AND EXISTS (
           SELECT 1
             FROM regional_observation ro
            WHERE ro.observer_organization_id = lectora.id
              AND ro.revoked_at IS NULL
              AND lower(btrim(ro.region)) = lower(btrim(duena.region)))
" ""
forma_mal "la política de need para todo comando (escribe)" "0112: postcondición: la política need_convertida_la_lee_quien_observa_su_region" \
  "CREATE POLICY need_convertida_la_lee_quien_observa_su_region ON need
  FOR SELECT
" "CREATE POLICY need_convertida_la_lee_quien_observa_su_region ON need
"
forma_mal "el disparador sólo en UPDATE" "0112: postcondición: el disparador regional_observation_valida" \
  "  BEFORE INSERT OR UPDATE ON regional_observation" "  BEFORE UPDATE ON regional_observation"
forma_mal "UPDATE de toda la tabla para la aplicación" "0112: postcondición: vt_app_runtime no tiene exactamente" \
  "GRANT UPDATE (revoked_at, revoked_by) ON regional_observation TO vt_app_runtime;" "GRANT UPDATE ON regional_observation TO vt_app_runtime;"
forma_mal "una política abierta en regional_observation" "0112: postcondición: las políticas de regional_observation" \
  "GRANT SELECT, INSERT ON regional_observation TO vt_app_runtime;" "GRANT SELECT, INSERT ON regional_observation TO vt_app_runtime;
CREATE POLICY regional_observation_abierta ON regional_observation FOR SELECT USING (true);"
forma_mal "una hija (file_asset) que también usa la regla" "0112: postcondición: 1 política(s) más usan vt_empresas_que_observa" \
  "-- ---------------------------------------------------------------- postcondición" "CREATE POLICY file_asset_lo_lee_quien_observa ON file_asset FOR SELECT USING (organization_id = ANY ((SELECT vt_empresas_que_observa())::uuid[]));
-- ---------------------------------------------------------------- postcondición"

forma_mal "sin el disparador del tipo de quien observa" "0112: postcondición: el disparador organization_tipo_no_cambia_si_observa" \
  "CREATE TRIGGER organization_tipo_no_cambia_si_observa
  BEFORE UPDATE OF kind ON organization
  FOR EACH ROW EXECUTE FUNCTION vt_organization_tipo_no_cambia_si_observa();" ""

echo "════ mutaciones de control de la suite (O-2) ════"
fallas() { sup "$1" -f - < "$SUITE" 2>/dev/null | grep -oE '^ *FALLA +355-[^ ]+' | awk '{print $2}' | sort | tr '\n' ' '; }
mutar_suite() { # nombre, esperado, sentencias SQL
  clonar ${B}1 ${B}m >/dev/null
  printf '%s\n' "$3" | sup ${B}m -q -v ON_ERROR_STOP=1 >/dev/null || { no "$1: la mutación no aplica"; return; }
  local f; f=$(fallas ${B}m); echo "   $1 → FALLA: ${f:-(ninguna)}"
  espera "$1 cambia exactamente: $2" "$([ "$f" = "$2" ]; echo $?)"
}
REGLA=$(sed -n '/^CREATE OR REPLACE FUNCTION vt_empresas_que_observa/,/^\$\$;/p' "$M112")
mutar_suite "la regla sin lectora.kind = estado" "355-T-5 " "$(printf '%s' "$REGLA" | python3 -c 'import sys; s=sys.stdin.read(); a="         AND lectora.kind = \x27estado\x27\n"; assert s.count(a)==1; sys.stdout.write(s.replace(a,""))')"
mutar_suite "el disparador del tipo deja pasar todo" "355-T-1a 355-T-1b 355-T-1c 355-T-4 " \
  "CREATE OR REPLACE FUNCTION vt_organization_tipo_no_cambia_si_observa() RETURNS trigger LANGUAGE plpgsql AS \$f\$ BEGIN RETURN NEW; END \$f\$;"

echo "════ el paso 0 exige lo medido ════"
paso0_mal() { # nombre, patrón, sentencias…
  local nombre="$1" patron="$2"; shift 2
  clonar ${B}0 ${B}6 >/dev/null
  sup ${B}6 -q "$@" >/dev/null
  salida=$(aplica ${B}6 vt_migrator "$M112"); rc=$?
  espera "$nombre: aborta antes de tocar nada" "$([ $rc -ne 0 ] && echo "$salida" | grep -q "$patron" && [ "$(piezas ${B}6)" = "0/0/0" ]; echo $?)"
}
paso0_mal "need_tenant_isolation con WITH CHECK (true)" "0112: need_tenant_isolation ya no es la política de la 0003" \
  -c "DROP POLICY need_tenant_isolation ON need" \
  -c "CREATE POLICY need_tenant_isolation ON need USING (organization_id = vt_current_org()) WITH CHECK (true)"
paso0_mal "organization con RLS" "0112: organization lleva RLS" \
  -c "ALTER TABLE organization ENABLE ROW LEVEL SECURITY"

echo "════ N-2: need de otro propietario ════"
clonar ${B}0 ${B}7 >/dev/null
sup ${B}7 -q -c "ALTER TABLE need OWNER TO postgres" >/dev/null
h0=$(huella ${B}7)
salida=$(aplica ${B}7 vt_migrator "$M112"); rc=$?
espera "0112 aborta diciendo de quién es la tabla" "$([ $rc -ne 0 ] && echo "$salida" | grep -q 'no es propietario de: need (de postgres)'; echo $?)"
espera "…y el esquema queda idéntico" "$([ "$(huella ${B}7)" = "$h0" ]; echo $?)"
salida=$(aplica ${B}7 postgres "$M112"); rc=$?
espera "…y el superusuario, a mano, sí la aplica (runbook §4.2)" "$([ $rc -eq 0 ] && [ "$(piezas ${B}7)" = "1/3/1" ]; echo $?)"

for b in 0 1 5 6 7 m; do borrar ${B}$b; done
echo "prueba de la 0112: $fallan fallan | $pasan pasan"
[ "$fallan" -eq 0 ]
