#!/usr/bin/env bash
# Prueba de la migración SELLADA 0106 (#335, etapa 2.2, pieza 4, SB-5 y SB-6)
# sobre la cadena actual (91 migraciones, hasta la 0105) — 15-10-2026.
#
# Lo que una migración «que aplicó sin error» no dice:
#   N-2   con `need` de otro propietario, aborta diciendo de quién (cable
#         trampa) y deja el esquema idéntico; el superusuario sí la aplica;
#   N-2b  con un DELETE concedido por OTRO rol con opción de concesión (que el
#         propietario no puede revocar, y sin aviso), la postcondición aborta
#         y lo nombra; sin la postcondición, ENTRA sin haber revocado;
#   N-2c  con un GRANT directo a vt_app (miembro de vt_app_runtime) o a PUBLIC,
#         aborta y lo nombra;
#   A8    un rol que actúa como vt_app_runtime (el de login) y es miembro del
#         propietario, superusuario o BYPASSRLS: la 0106 aborta y la suite lo
#         pone en rojo (336-P6), nombrándolo;
#   N-6   con una columna de need que la 0106 no clasifica, aborta nombrándola;
#   y que aplica, dos veces, sin tocar una fila, con los privilegios exactos.
# Mutaciones de control de la MIGRACIÓN: sin el REVOKE de challenge, con
#   original_text en el UPDATE, con visibility en el INSERT, sin el REVOKE de
#   need → cada una aborta en la postcondición.
# Mutaciones de control de las SUITES (db/tests/m03-la-aplicacion-no-borra-ni-
#   reescribe.sql y m03-el-desafio-es-de-su-necesidad.sql): se concede de vuelta
#   un privilegio, como superusuario, y se comprueba qué casos exactos cambian.
#
# uso: prueba-0106.sh <plantilla>
#   <plantilla>: base vt_335_* con las 91 migraciones (hasta la 0105) y las
#   semillas de desarrollo, p. ej. `CREATE DATABASE vt_335_hm TEMPLATE vt_ci_modulos`.
#   Sólo escribe en bases vt_335_p*, que crea y borra, y crea y borra el rol
#   de clúster `vt_335_concedente`.
set -uo pipefail
. "${LIB_335:-$(dirname "${BASH_SOURCE[0]}")/lib.sh}"
# lib.sh calcula la raíz con tres «..» (la carpeta vivía fuera del árbol): aquí son cuatro.
REPO="${REPO_335:-$(cd "$F2/../../../.." && pwd)}"
PLANTILLA="${1:?uso: prueba-0106.sh <plantilla vt_335_*>}"; solo335 "$PLANTILLA"
M106=$(ls "$REPO"/db/migrations/0106_*.sql)
SUITE="$REPO/db/tests/m03-la-aplicacion-no-borra-ni-reescribe.sql"
SUITE_F2="$REPO/db/tests/m03-el-desafio-es-de-su-necesidad.sql"
B=vt_335_p
pasan=0; fallan=0
si()  { pasan=$((pasan+1));  echo "   PASA  $1"; }
no()  { fallan=$((fallan+1)); echo "   FALLA $1"; }
espera() { if [ "$2" = "0" ]; then si "$1"; else no "$1"; fi; }
huella() { docker exec -i "$CONT" pg_dump -U postgres -s -d "$1" | grep -vE '^\\(un)?restrict ' | sha256sum | cut -c1-16; }
aplica() { solo335 "$1"; docker exec -i "$CONT" psql -U "$2" -d "$1" -X -q -v ON_ERROR_STOP=1 -f - < "$3" 2>&1; }
uno() { sup "$1" -tAc "$2" | tr -d '[:space:]'; }
# Huella de los privilegios de need y challenge (tabla y columnas).
acl() { uno "$1" "SELECT md5(coalesce((SELECT relacl::text FROM pg_class WHERE oid='need'::regclass),'') || coalesce((SELECT relacl::text FROM pg_class WHERE oid='challenge'::regclass),'') || coalesce((SELECT string_agg(attname||':'||coalesce(attacl::text,''), ',' ORDER BY attnum) FROM pg_attribute WHERE attrelid='need'::regclass AND attnum>0),''))"; }
filas() { uno "$1" "SELECT (SELECT count(*) FROM need)||'/'||(SELECT count(*) FROM challenge)"; }
borra_need() { uno "$1" "SELECT has_table_privilege('vt_app_runtime','need','DELETE')"; }
veredictos() { sup "$1" -f - < "$2" 2>/dev/null | grep -oE '^ (PASA|FALLA) +33[56]-[^ ]+' | sed 's/^ //; s/  */ /'; }
cambian() { veredictos "$1" "$2" | grep '^FALLA' | awk '{print $2}' | tr '\n' ' '; }
reemplaza() { python3 -c 'import sys; s=open(sys.argv[1],encoding="utf8").read(); a,b=sys.argv[2],sys.argv[3]; assert s.count(a)==1, ("no aparece una vez", a); sys.stdout.write(s.replace(a,b))' "$M106" "$1" "$2"; }
mutada_txt() { reemplaza "$2" "$3" | docker exec -i "$CONT" psql -U vt_migrator -d "$1" -X -q -v ON_ERROR_STOP=1 -f - 2>&1; }
juez() { local e; e=$(mktemp); sup "$1" -f - < "$2" 2>"$e" | node "$REPO/scripts/juzgar-suite-sql.mjs" "$2" "$e"; local r=$?; rm -f "$e"; return $r; }

echo "plantilla $PLANTILLA: $(uno "$PLANTILLA" 'SELECT count(*) FROM schema_migration') recibos; need/challenge = $(filas "$PLANTILLA")"
clonar "$PLANTILLA" ${B}0 >/dev/null

echo "════ la suite de la 0106 sobre la plantilla SIN la 0106: en rojo ════"
v=$(juez ${B}0 "$SUITE"); echo "      │ $(echo "$v" | head -1)"
espera "sin la 0106 la suite sale en rojo" "$(echo "$v" | head -1 | grep -qE ' [1-9][0-9]* FALLA'; echo $?)"

echo "════ datos válidos: aplica, dos veces, sin tocar filas, y los privilegios son los declarados ════"
clonar ${B}0 ${B}1 >/dev/null
antes=$(filas ${B}1)
r=0; for f in "$M106" "$M106"; do aplica ${B}1 vt_migrator "$f" >/dev/null || r=1; done
espera "0106, y otra vez, como vt_migrator: rc 0" "$r"
espera "no cambia ninguna fila ($antes)" "$([ "$(filas ${B}1)" = "$antes" ]; echo $?)"
espera "vt_app_runtime ya no borra need" "$([ "$(borra_need ${B}1)" = "f" ]; echo $?)"
v=$(juez ${B}1 "$SUITE"); echo "      │ $(echo "$v" | head -1)"
espera "la suite de la 0106 en verde" "$(echo "$v" | head -1 | grep -q ' 0 FALLA'; echo $?)"
v=$(juez ${B}1 "$SUITE_F2"); echo "      │ $(echo "$v" | head -1)"
espera "m03-el-desafio-es-de-su-necesidad en verde (F2.g)" "$(echo "$v" | head -1 | grep -q ' 0 FALLA'; echo $?)"

echo "════ N-2: need de otro propietario ════"
clonar ${B}0 ${B}2 >/dev/null
sup ${B}2 -q -c "ALTER TABLE need OWNER TO postgres" >/dev/null
h0=$(huella ${B}2)
salida=$(aplica ${B}2 vt_migrator "$M106"); rc=$?
espera "0106 aborta diciendo de quién es la tabla" "$([ $rc -ne 0 ] && echo "$salida" | grep -q '0106: vt_migrator no es propietario de: need (de postgres)'; echo $?)"
espera "…y el esquema queda idéntico" "$([ "$(huella ${B}2)" = "$h0" ]; echo $?)"
salida=$(aplica ${B}2 postgres "$M106"); rc=$?
espera "…y el superusuario, a mano, sí la aplica (runbook §4.2)" "$([ $rc -eq 0 ] && [ "$(borra_need ${B}2)" = "f" ]; echo $?)"

echo "════ N-2b: un DELETE concedido por OTRO rol con opción de concesión ════"
admin -qc "DROP ROLE IF EXISTS vt_335_concedente" >/dev/null 2>&1
admin -qc "CREATE ROLE vt_335_concedente NOLOGIN" >/dev/null
clonar ${B}0 ${B}3 >/dev/null
sup ${B}3 -q -c "GRANT DELETE ON need TO vt_335_concedente WITH GRANT OPTION" \
            -c "SET ROLE vt_335_concedente" -c "GRANT DELETE ON need TO vt_app_runtime" -c "RESET ROLE" >/dev/null
a0=$(acl ${B}3)
salida=$(aplica ${B}3 vt_migrator "$M106"); rc=$?
echo "$salida" | grep -E "ERROR" | sed 's/^/      │ /' | cut -c1-300
espera "la postcondición aborta y lo nombra: vt_app_runtime conserva DELETE sobre need" \
  "$([ $rc -ne 0 ] && echo "$salida" | grep -q '\[vt_app_runtime conserva DELETE sobre need\]'; echo $?)"
espera "…y los privilegios quedan como estaban (huella de las ACL)" "$([ "$(acl ${B}3)" = "$a0" ]; echo $?)"
clonar ${B}0 ${B}4 >/dev/null
sup ${B}4 -q -c "GRANT DELETE ON need TO vt_335_concedente WITH GRANT OPTION" \
            -c "SET ROLE vt_335_concedente" -c "GRANT DELETE ON need TO vt_app_runtime" -c "RESET ROLE" >/dev/null
salida=$(sed -E '/^DO \$post\$/,/^\$post\$;/d' "$M106" | docker exec -i "$CONT" psql -U vt_migrator -d ${B}4 -X -q -v ON_ERROR_STOP=1 -f - 2>&1); rc=$?
espera "mutación: sin la postcondición, ENTRA sin error y el rol conserva el DELETE (el falso verde de N-2)" \
  "$([ $rc -eq 0 ] && [ "$(borra_need ${B}4)" = "t" ]; echo $?)"

echo "════ N-2c: un GRANT directo a vt_app (miembro) o a PUBLIC ════"
clonar ${B}0 ${B}5 >/dev/null
sup ${B}5 -q -c "GRANT DELETE ON challenge TO vt_app" >/dev/null
salida=$(aplica ${B}5 vt_migrator "$M106"); rc=$?
espera "GRANT DELETE ON challenge TO vt_app: aborta y nombra a vt_app" "$([ $rc -ne 0 ] && echo "$salida" | grep -q '\[vt_app conserva DELETE sobre challenge\]'; echo $?)"
clonar ${B}0 ${B}5 >/dev/null
sup ${B}5 -q -c "GRANT UPDATE (original_text) ON need TO PUBLIC" >/dev/null
salida=$(aplica ${B}5 vt_migrator "$M106"); rc=$?
espera "GRANT UPDATE (original_text) a PUBLIC: aborta nombrando a PUBLIC" "$([ $rc -ne 0 ] && echo "$salida" | grep -q '\[PUBLIC tiene need.original_text UPDATE\]'; echo $?)"

echo "════ A8: un rol que actúa como vt_app_runtime y puede actuar como el propietario ════"
# Roles de clúster propios de la prueba (no se toca vt_app: un GRANT de rol vale
# para TODAS las bases del clúster). vt_335_login hace de rol de login: miembro
# de vt_app_runtime, como vt_app. Se retiran al salir, pase lo que pase.
quita_roles() { for r in vt_335_login vt_335_login_brls vt_335_login_super; do admin -qc "DROP ROLE IF EXISTS $r" >/dev/null 2>&1; done; }
trap 'quita_roles; admin -qc "DROP ROLE IF EXISTS vt_335_concedente" >/dev/null 2>&1' EXIT
a8() { # nombre, rol, CREATE ROLE…, texto que tiene que salir
  quita_roles
  admin -qc "$3" >/dev/null && admin -qc "GRANT vt_app_runtime TO $2" >/dev/null
  [ -n "${5:-}" ] && admin -qc "$5" >/dev/null
  clonar ${B}0 ${B}8 >/dev/null
  salida=$(aplica ${B}8 vt_migrator "$M106"); rc=$?
  espera "$1: la 0106 aborta nombrándolo" "$([ $rc -ne 0 ] && echo "$salida" | grep -qF "$4"; echo $?)"
  clonar ${B}1 ${B}8 >/dev/null
  local c; c=$(cambian ${B}8 "$SUITE"); echo "   $1 en la suite (con la 0106 ya aplicada) → cambian: ${c:-(ninguno)}"
  espera "$1: la suite lo pone en rojo (336-P6)" "$(echo "$c" | grep -q '336-P6'; echo $?)"
  quita_roles
}
a8 "A8 (miembro de vt_migrator)" vt_335_login "CREATE ROLE vt_335_login NOLOGIN" \
   "[vt_335_login, que es o actúa como vt_app_runtime, es: miembro del propietario de need, miembro del propietario de challenge]" \
   "GRANT vt_migrator TO vt_335_login"
a8 "A8b (BYPASSRLS)" vt_335_login_brls "CREATE ROLE vt_335_login_brls NOLOGIN BYPASSRLS" \
   "[vt_335_login_brls, que es o actúa como vt_app_runtime, es: BYPASSRLS]"
a8 "A8c (superusuario)" vt_335_login_super "CREATE ROLE vt_335_login_super NOLOGIN SUPERUSER" \
   "[vt_335_login_super, que es o actúa como vt_app_runtime, es: superusuario"
# Sin un rol así, en ESTE clúster la regla no dispara sobre lo legítimo:
# postgres es miembro de vt_migrator pero no de vt_app_runtime; vt_app lo es de
# vt_app_runtime y no de vt_migrator (se comprueba arriba: la 0106 aplica y la
# suite da verde).
echo "════ N-6: una columna de need sin clasificar ════"
clonar ${B}0 ${B}6 >/dev/null
sup ${B}6 -q -c "ALTER TABLE need ADD COLUMN columna_nueva text" >/dev/null
salida=$(aplica ${B}6 vt_migrator "$M106"); rc=$?
espera "aborta: columnas de need sin clasificar: columna_nueva" "$([ $rc -ne 0 ] && echo "$salida" | grep -q 'columnas de need sin clasificar: columna_nueva'; echo $?)"
clonar ${B}1 ${B}6 >/dev/null
sup ${B}6 -q -c "ALTER TABLE need ADD COLUMN columna_nueva text" >/dev/null
v=$(juez ${B}6 "$SUITE"); echo "      │ $(echo "$v" | head -1)"
espera "…y en la puerta, con la 0106 ya aplicada: la suite nombra la columna (336-P0)" \
  "$(echo "$v" | grep -q 'FALLA 336-P0 .*columna_nueva'; echo $?)"

echo "════ mutaciones de la migración: cada una aborta en la postcondición ════"
mig_mal() { # nombre, viejo, nuevo, texto que tiene que salir
  clonar ${B}0 ${B}7 >/dev/null
  a0=$(acl ${B}7)
  salida=$(mutada_txt ${B}7 "$2" "$3"); rc=$?
  espera "$1: aborta con «$4»" "$([ $rc -ne 0 ] && echo "$salida" | grep -qF "$4" && [ "$(acl ${B}7)" = "$a0" ]; echo $?)"
}
mig_mal "sin el REVOKE de challenge" "REVOKE DELETE, TRUNCATE ON challenge FROM vt_app_runtime;" "" \
  "[vt_app_runtime conserva DELETE sobre challenge]"
mig_mal "con original_text en el UPDATE" "GRANT UPDATE (title, description," "GRANT UPDATE (original_text, title, description," \
  "[vt_app_runtime UPDATE(original_text) = t]"
mig_mal "con visibility en el INSERT" "GRANT INSERT (id, organization_id," "GRANT INSERT (visibility, id, organization_id," \
  "[vt_app_runtime INSERT(visibility) = t]"
mig_mal "sin el REVOKE de need" "REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON need FROM vt_app_runtime;" "" \
  "[vt_app_runtime conserva DELETE sobre need]"

echo "════ mutaciones de control de las suites (se devuelve un privilegio, como superusuario) ════"
mutacion() { # nombre, suite, esperado, sql…
  local nombre="$1" suite="$2" esperado="$3"; shift 3
  clonar ${B}1 ${B}m >/dev/null
  sup ${B}m -q "$@" >/dev/null
  local c; c=$(cambian ${B}m "$suite"); echo "   $nombre → cambian: ${c:-(ninguno)}"
  espera "$nombre cambia exactamente: $esperado" "$([ "$c" = "$esperado" ]; echo $?)"
}
mutacion "mC (DELETE en challenge)" "$SUITE" "336-P3 336-P4 336-D2 " -c "GRANT DELETE ON challenge TO vt_app_runtime"
mutacion "mC en la suite de F2" "$SUITE_F2" "335-F2.g 335-F2.g2 " -c "GRANT DELETE ON challenge TO vt_app_runtime"
mutacion "mO (UPDATE de original_text)" "$SUITE" "336-P1.original_text 336-P4 336-C.original_text 336-C.junto-al-titulo " -c "GRANT UPDATE (original_text) ON need TO vt_app_runtime"
mutacion "mV (INSERT de visibility)" "$SUITE" "336-P1.visibility 336-P4 336-B.visibility " -c "GRANT INSERT (visibility) ON need TO vt_app_runtime"
mutacion "mN (DELETE en need)" "$SUITE" "336-P2 336-P4 336-D1 " -c "GRANT DELETE ON need TO vt_app_runtime"
mutacion "mA (vt_app con DELETE propio sobre need)" "$SUITE" "336-P4 " -c "GRANT DELETE ON need TO vt_app"
mutacion "mU (se retira el UPDATE de title: rompería el guardado)" "$SUITE" "336-P1.title 336-A3 " -c "REVOKE UPDATE (title) ON need FROM vt_app_runtime"

for b in 0 1 2 3 4 5 6 7 m; do borrar ${B}$b; done
admin -qc "DROP ROLE IF EXISTS vt_335_concedente" >/dev/null 2>&1
echo "prueba de la 0106: $fallan fallan | $pasan pasan"
[ "$fallan" -eq 0 ]
