#!/usr/bin/env bash
# Prueba de la migración SELLADA 0113 (#388) sobre la cadena hasta la 0112 —
# 15-10-2026. Vive junto a las de #335 porque usa su `lib.sh`.
#
# Lo que una migración «que aplicó sin error» no dice:
#   N-2   con `organization` a nombre de otro propietario, aborta diciendo de
#         quién, y el superusuario, a mano, sí la aplica;
#   N-2b  con un UPDATE concedido por OTRO rol (el propietario no lo revoca),
#         la postcondición aborta y lo nombra; y lo mismo con una concesión
#         POR COLUMNA de otro rol, aunque el privilegio efectivo sea el
#         declarado (CONTRA O-4);
#   O-4   un GRANT directo a vt_app (aunque sea de una columna de la ficha)
#         aborta;
#   paso 0: con RLS en `organization`, con un disparador desconocido, o con el
#         rol de login miembro del propietario, aborta antes de tocar nada;
#   y que sobre la cadena aplica, dos veces, sin perder filas ni tocar ninguna.
# Mutaciones de control de la MIGRACIÓN (cada una aborta en la postcondición):
#   la función SECURITY DEFINER; el disparador sólo en UPDATE; UPDATE de toda la
#   tabla para la aplicación; INSERT de region para la aplicación; DELETE para
#   la aplicación; el cuerpo sin la lista de autoridad.
# La SUITE db/tests/la-organizacion-la-escribe-su-duena.sql: sin la 0113 sale
# en rojo (A1, A2, R, I y L en FALLA); con ella, todo PASA. Sus mutaciones de la
# función van dentro de la suite (388-M-1 a 388-M-3). Y las tres suites que la
# 0113 obligó a adaptar (fijan la región como propietario o cambian el tipo con
# el alcance de plataforma) pasan con y sin ella.
#
# uso: prueba-0113.sh <plantilla>
#   <plantilla>: base vt_335_* con las migraciones hasta la 0112 (o la 0113) y
#   las semillas de desarrollo, p. ej. `CREATE DATABASE vt_335_h TEMPLATE
#   vt_ci_modulos`. Si la plantilla ya trae la 0113, se revierte en la COPIA
#   ${B}0 con «CÓMO SE REVIERTE» de su cabecera y se borra su recibo. Sólo
#   escribe en bases vt_335_y*.
set -uo pipefail
. "${LIB_335:-$(dirname "${BASH_SOURCE[0]}")/lib.sh}"
REPO="${REPO_335:-$(cd "$F2/../../../.." && pwd)}"
PLANTILLA="${1:?uso: prueba-0113.sh <plantilla vt_335_*>}"; solo335 "$PLANTILLA"
M113=$(ls "$REPO"/db/migrations/0113_*.sql)
SUITE="$REPO/db/tests/la-organizacion-la-escribe-su-duena.sql"
ADAPTADAS="rol-y-tipo-de-organizacion.sql gobierno-regional-observa-su-region.sql m03-admisibilidad-entre-organizaciones.sql"
B=vt_335_y
pasan=0; fallan=0
si()  { pasan=$((pasan+1));  echo "   PASA  $1"; }
no()  { fallan=$((fallan+1)); echo "   FALLA $1"; }
espera() { if [ "$2" = "0" ]; then si "$1"; else no "$1"; fi; }
huella() { docker exec -i "$CONT" pg_dump -U postgres -s -d "$1" | grep -vE '^\\(un)?restrict ' | sha256sum | cut -c1-16; }
aplica() { solo335 "$1"; docker exec -i "$CONT" psql -U "$2" -d "$1" -X -q -v ON_ERROR_STOP=1 -f - < "$3" 2>&1; }
uno() { sup "$1" -tAc "$2" | tr -d '[:space:]'; }
# disparador / función / UPDATE de tabla entera de la aplicación (1 = lo tiene)
piezas() { uno "$1" "SELECT (SELECT count(*) FROM pg_trigger WHERE tgname = 'organization_la_escribe_su_duena_o_la_plataforma')||'/'||(SELECT count(*) FROM pg_proc WHERE proname = 'vt_organization_la_escribe_su_duena_o_la_plataforma')||'/'||has_table_privilege('vt_app_runtime', 'public.organization', 'UPDATE')::int"; }
filas() { uno "$1" "SELECT (SELECT count(*) FROM organization)||'/'||(SELECT md5(string_agg(o::text, ',' ORDER BY id)) FROM organization o)"; }
reemplaza() { python3 -c 'import sys; s=open(sys.argv[1],encoding="utf8").read(); a,b=sys.argv[2],sys.argv[3]; assert s.count(a)==1, ("no aparece una vez", a); sys.stdout.write(s.replace(a,b))' "$M113" "$1" "$2"; }
mutada_txt() { reemplaza "$2" "$3" | docker exec -i "$CONT" psql -U "${4:-vt_migrator}" -d "$1" -X -q -v ON_ERROR_STOP=1 -f - 2>&1; }
# Cada suite, sobre su PROPIA copia de la base (como la puerta): algunas
# confirman su partida y contaminarían a la siguiente.
juzga() { clonar "$1" ${B}s >/dev/null; sup ${B}s -f - < "$2" 2> /tmp/prueba-0113.err | node "$REPO/scripts/juzgar-suite-sql.mjs" "$2" /tmp/prueba-0113.err; borrar ${B}s; }

clonar "$PLANTILLA" ${B}0 >/dev/null
if [ "$(piezas ${B}0)" != "0/0/1" ]; then
  echo "la plantilla $PLANTILLA trae la 0113 ($(piezas ${B}0)): se revierte en la copia ${B}0"
  { echo "BEGIN;
DROP TRIGGER IF EXISTS organization_la_escribe_su_duena_o_la_plataforma ON organization;
DROP FUNCTION IF EXISTS vt_organization_la_escribe_su_duena_o_la_plataforma();
REVOKE INSERT, UPDATE ON organization FROM vt_app_runtime;
GRANT INSERT, UPDATE ON organization TO vt_app_runtime;
DELETE FROM schema_migration WHERE nombre LIKE '0113\_%';
COMMIT;"; } | sup ${B}0 -q -v ON_ERROR_STOP=1 >/dev/null || exit 1
fi
[ "$(piezas ${B}0)" = "0/0/1" ] || { echo "✗ la copia ${B}0 sigue con piezas de la 0113"; borrar ${B}0; exit 2; }
echo "plantilla ${B}0: organizaciones = $(filas ${B}0 | cut -d/ -f1); $(uno ${B}0 'SELECT count(*) FROM schema_migration') recibos"

echo "════ la suite sobre la cadena SIN la 0113 sale en rojo ════"
v=$(juzga ${B}0 "$SUITE"); echo "      │ $(echo "$v" | head -1)"
espera "sin la 0113 la suite no pasa (A1 y A2 en FALLA)" "$(echo "$v" | grep -q 'FALLA 388-A1-a' && echo "$v" | grep -q 'FALLA 388-A2-a'; echo $?)"
for s in $ADAPTADAS; do
  v=$(juzga ${B}0 "$REPO/db/tests/$s"); echo "      │ $v" | head -1
  espera "sin la 0113, $s pasa" "$(echo "$v" | head -1 | grep -qE ': [0-9]+ PASA, 0 FALLA · mínimo declarado [0-9]+$'; echo $?)"
done

echo "════ datos de la cadena: aplica, dos veces, sin tocar ninguna fila ════"
clonar ${B}0 ${B}1 >/dev/null
antes=$(filas ${B}1)
aplica ${B}1 vt_migrator "$M113" >/dev/null; r1=$?
aplica ${B}1 vt_migrator "$M113" >/dev/null || r1=1
espera "0113, y otra vez, como vt_migrator: rc 0" "$r1"
espera "ninguna organización cambia ni se pierde ($(echo "$antes" | cut -d/ -f1))" "$([ "$(filas ${B}1)" = "$antes" ]; echo $?)"
espera "el disparador, su función, y sin UPDATE de tabla entera" "$([ "$(piezas ${B}1)" = "1/1/0" ]; echo $?)"
v=$(juzga ${B}1 "$SUITE"); echo "      │ $v"
espera "con la 0113 la suite da todo PASA" "$(echo "$v" | grep -qE ': [0-9]+ PASA, 0 FALLA · mínimo declarado [0-9]+$'; echo $?)"
for s in $ADAPTADAS; do
  v=$(juzga ${B}1 "$REPO/db/tests/$s"); echo "      │ $v" | head -1
  espera "con la 0113, $s pasa" "$(echo "$v" | head -1 | grep -qE ': [0-9]+ PASA, 0 FALLA · mínimo declarado [0-9]+$'; echo $?)"
done

echo "════ mutaciones de forma: cada una aborta en la postcondición ════"
forma_mal() { # nombre, patrón, viejo, nuevo [, usuario]
  clonar ${B}0 ${B}5 >/dev/null
  salida=$(mutada_txt ${B}5 "$3" "$4" "${5:-vt_migrator}"); rc=$?
  espera "$1: aborta" "$([ $rc -ne 0 ] && echo "$salida" | grep -q "$2" && [ "$(piezas ${B}5)" = "0/0/1" ]; echo $?)"
}
forma_mal "la función SECURITY DEFINER" "0113: postcondición: la función vt_organization_la_escribe_su_duena_o_la_plataforma" \
  "LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS \$\$" "LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS \$\$"
forma_mal "el disparador sólo en UPDATE" "0113: postcondición: el disparador organization_la_escribe_su_duena_o_la_plataforma" \
  "  BEFORE INSERT OR UPDATE ON organization" "  BEFORE UPDATE ON organization"
forma_mal "UPDATE de toda la tabla para la aplicación" "0113: postcondición: los privilegios de organization no son los declarados" \
  "GRANT INSERT (legal_name, kind, comuna_cut) ON organization TO vt_app_runtime;" "GRANT INSERT (legal_name, kind, comuna_cut) ON organization TO vt_app_runtime;
GRANT UPDATE ON organization TO vt_app_runtime;"
forma_mal "INSERT de region para la aplicación" "vt_app_runtime INSERT(region) = t]" \
  "GRANT INSERT (legal_name, kind, comuna_cut) ON organization" "GRANT INSERT (legal_name, kind, comuna_cut, region) ON organization"
forma_mal "DELETE para la aplicación" "0113: postcondición: los privilegios de organization no son los declarados" \
  "GRANT INSERT (legal_name, kind, comuna_cut) ON organization TO vt_app_runtime;" "GRANT INSERT (legal_name, kind, comuna_cut) ON organization TO vt_app_runtime;
GRANT DELETE ON organization TO vt_app_runtime;"
forma_mal "un GRANT directo a vt_app (O-4)" "vt_app tiene entradas directas: organization.description UPDATE" \
  "GRANT INSERT (legal_name, kind, comuna_cut) ON organization TO vt_app_runtime;" "GRANT INSERT (legal_name, kind, comuna_cut) ON organization TO vt_app_runtime;
GRANT UPDATE (description) ON organization TO vt_app;"
forma_mal "el cuerpo sin la región en la lista de autoridad" "0113: postcondición: la función vt_organization_la_escribe_su_duena_o_la_plataforma" \
  "     OR NEW.region IS DISTINCT FROM OLD.region
" ""

echo "════ el paso 0 exige lo medido ════"
paso0_mal() { # nombre, patrón, sentencias…
  local nombre="$1" patron="$2"; shift 2
  clonar ${B}0 ${B}6 >/dev/null
  sup ${B}6 -q "$@" >/dev/null
  salida=$(aplica ${B}6 vt_migrator "$M113"); rc=$?
  espera "$nombre: aborta antes de tocar nada" "$([ $rc -ne 0 ] && echo "$salida" | grep -q "$patron" && [ "$(piezas ${B}6)" = "0/0/1" ]; echo $?)"
}
paso0_mal "organization con RLS" "0113: organization lleva RLS" \
  -c "ALTER TABLE organization ENABLE ROW LEVEL SECURITY"
paso0_mal "un disparador desconocido en organization" "0113: organization tiene disparadores de usuario que esta migración no conoce: organization_ajeno" \
  -c "CREATE FUNCTION pg_temp_ajena() RETURNS trigger LANGUAGE plpgsql AS \$f\$ BEGIN RETURN NEW; END \$f\$" \
  -c "CREATE TRIGGER organization_ajeno BEFORE UPDATE ON organization FOR EACH ROW EXECUTE FUNCTION pg_temp_ajena()"
# Los roles son del clúster: se usan dos propios de la prueba (vt_335_*), no se
# toca la membresía de vt_app, y se borran al final.
admin -qc "DROP ROLE IF EXISTS vt_335_puerta" >/dev/null 2>&1
admin -qc "CREATE ROLE vt_335_puerta NOLOGIN" -c "GRANT vt_app_runtime TO vt_335_puerta" -c "GRANT vt_migrator TO vt_335_puerta" >/dev/null
paso0_mal "un rol que actúa como vt_app_runtime y es miembro del propietario (A8)" "0113: actúan como vt_app_runtime y son superusuario, tienen BYPASSRLS o son miembros del propietario de organization: vt_335_puerta" \
  -c "SELECT 1"
admin -qc "DROP ROLE IF EXISTS vt_335_puerta" >/dev/null 2>&1

echo "════ N-2: organization de otro propietario ════"
clonar ${B}0 ${B}7 >/dev/null
sup ${B}7 -q -c "ALTER TABLE organization OWNER TO postgres" >/dev/null
h0=$(huella ${B}7)
salida=$(aplica ${B}7 vt_migrator "$M113"); rc=$?
espera "0113 aborta diciendo de quién es la tabla" "$([ $rc -ne 0 ] && echo "$salida" | grep -q 'no es propietario de: organization (de postgres)'; echo $?)"
espera "…y el esquema queda idéntico" "$([ "$(huella ${B}7)" = "$h0" ]; echo $?)"

echo "════ N-2b: un UPDATE concedido por otro rol ════"
clonar ${B}0 ${B}8 >/dev/null
admin -qc "DROP ROLE IF EXISTS vt_335_tercero" >/dev/null 2>&1
admin -qc "CREATE ROLE vt_335_tercero NOLOGIN" >/dev/null
sup ${B}8 -q -v ON_ERROR_STOP=1 -c "GRANT UPDATE ON organization TO vt_335_tercero WITH GRANT OPTION" \
  -c "SET ROLE vt_335_tercero" -c "GRANT UPDATE ON organization TO vt_app_runtime" >/dev/null || no "N-2b: no se pudo plantar la concesión de otro rol"
salida=$(aplica ${B}8 vt_migrator "$M113"); rc=$?
espera "0113 aborta en la postcondición: el propietario no revoca lo que concedió otro" "$([ $rc -ne 0 ] && echo "$salida" | grep -q '0113: postcondición: los privilegios de organization no son los declarados' && [ "$(piezas ${B}8)" = "0/0/1" ]; echo $?)"
echo "════ O-4: una concesión POR COLUMNA hecha por otro rol, con el privilegio efectivo declarado ════"
clonar ${B}0 ${B}9 >/dev/null
sup ${B}9 -q -v ON_ERROR_STOP=1 -c "GRANT UPDATE (description) ON organization TO vt_335_tercero WITH GRANT OPTION" \
  -c "SET ROLE vt_335_tercero" -c "GRANT UPDATE (description) ON organization TO vt_app_runtime" >/dev/null || no "O-4: no se pudo plantar la concesión por columna de otro rol"
salida=$(aplica ${B}9 vt_migrator "$M113"); rc=$?
espera "0113 aborta y nombra al concedente (organization.description UPDATE a vt_app_runtime concedido por vt_335_tercero)" "$([ $rc -ne 0 ] && echo "$salida" | grep -q 'concedido por quien no es el propietario: organization.description UPDATE a vt_app_runtime concedido por vt_335_tercero' && [ "$(piezas ${B}9)" = "0/0/1" ]; echo $?)"
salida=$(aplica ${B}7 postgres "$M113"); rc=$?
espera "…y con la tabla del superusuario, él, a mano, sí la aplica (runbook §4.2)" "$([ $rc -eq 0 ] && [ "$(piezas ${B}7)" = "1/1/0" ]; echo $?)"

for b in 0 1 5 6 7 8 9; do borrar ${B}$b; done
admin -qc "DROP ROLE IF EXISTS vt_335_tercero" >/dev/null 2>&1
echo "prueba de la 0113: $fallan fallan | $pasan pasan"
[ "$fallan" -eq 0 ]
