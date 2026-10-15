#!/usr/bin/env bash
# Prueba de la migración SELLADA 0116 (#331, interinas I-10 e I-34) sobre la
# cadena hasta la 0113 — 15-10-2026. Vive junto a las de #335 porque usa su
# `lib.sh`.
#
# Lo que una migración «que aplicó sin error» no dice:
#   N-2   con `challenge` a nombre de otro propietario, aborta diciendo de quién,
#         y el superusuario, a mano, sí la aplica;
#   paso 0: sin la 0112, con su regla cambiada, con la política por la que la
#         función cuenta cambiada (en `challenge` o en `collaboration_invitation`)
#         o con RLS en `organization`, aborta antes de tocar nada;
#   y que sobre la cadena aplica, dos veces, sin perder filas y sin abrir
#   ninguna política.
# Mutaciones de control de la MIGRACIÓN (cada una aborta en la postcondición):
#   la función SECURITY DEFINER; STABLE; sin el suelo de k (otro cuerpo); con
#   EXECUTE para PUBLIC; con una columna de texto más (el objetivo); una política
#   nueva que abre collaboration_invitation al gobierno regional.
# Mutación de control de la SUITE, sobre la base ya migrada: la regla vieja del
#   total (dos o más escondidas que suman k, R-1 del CONTRA) → FALLA en 331-N-2,
#   331-N-6, 331-N-7, los tres casos de cotas y 331-M-2, y sólo ésos.
# La SUITE db/tests/m04-el-gobierno-regional-cuenta-sus-procesos.sql: sin la
# 0116 sale en rojo (aborta tras 331-00); con ella, todo PASA. Sus mutaciones de
# la función van dentro de la suite (331-M-1 a 331-M-6).
#
# uso: prueba-0116.sh <plantilla>
#   <plantilla>: base vt_335_* con las migraciones hasta la 0113 (o la 0116) y
#   las semillas de desarrollo, p. ej. `CREATE DATABASE vt_335_h TEMPLATE
#   vt_ci_modulos`. Si la plantilla ya trae la 0116, se revierte en la COPIA
#   ${B}0 con «CÓMO SE REVIERTE» de su cabecera y se borra su recibo. Sólo
#   escribe en bases vt_335_x*.
set -uo pipefail
. "${LIB_335:-$(dirname "${BASH_SOURCE[0]}")/lib.sh}"
REPO="${REPO_335:-$(cd "$F2/../../../.." && pwd)}"
PLANTILLA="${1:?uso: prueba-0116.sh <plantilla vt_335_*>}"; solo335 "$PLANTILLA"
M116=$(ls "$REPO"/db/migrations/0116_*.sql)
SUITE="$REPO/db/tests/m04-el-gobierno-regional-cuenta-sus-procesos.sql"
ERR="${TMPDIR:-/tmp}/prueba-0116.err"
B=vt_335_y
pasan=0; fallan=0
si()  { pasan=$((pasan+1));  echo "   PASA  $1"; }
no()  { fallan=$((fallan+1)); echo "   FALLA $1"; }
espera() { if [ "$2" = "0" ]; then si "$1"; else no "$1"; fi; }
huella() { docker exec -i "$CONT" pg_dump -U postgres -s -d "$1" | grep -vE '^\\(un)?restrict ' | sha256sum | cut -c1-16; }
aplica() { solo335 "$1"; docker exec -i "$CONT" psql -U "$2" -d "$1" -X -q -v ON_ERROR_STOP=1 -f - < "$3" 2>&1; }
uno() { sup "$1" -tAc "$2" | tr -d '[:space:]'; }
# la función / políticas de las tres tablas del proceso
piezas() { uno "$1" "SELECT (SELECT count(*) FROM pg_proc WHERE proname = 'vt_procesos_que_observa')||'/'||(SELECT count(*) FROM pg_policy WHERE polrelid IN ('public.challenge'::regclass, 'public.match_candidate'::regclass, 'public.collaboration_invitation'::regclass))"; }
filas() { uno "$1" "SELECT (SELECT count(*) FROM challenge)||'/'||(SELECT count(*) FROM match_candidate)||'/'||(SELECT count(*) FROM collaboration_invitation)"; }
reemplaza() { python3 -c 'import sys; s=open(sys.argv[1],encoding="utf8").read(); a,b=sys.argv[2],sys.argv[3]; assert s.count(a)==1, ("no aparece una vez", a); sys.stdout.write(s.replace(a,b))' "$M116" "$1" "$2"; }
mutada_txt() { reemplaza "$2" "$3" | docker exec -i "$CONT" psql -U "${4:-vt_migrator}" -d "$1" -X -q -v ON_ERROR_STOP=1 -f - 2>&1; }
juzga() { sup "$1" -f - < "$2" 2> "$ERR" | node "$REPO/scripts/juzgar-suite-sql.mjs" "$2" "$ERR"; }

clonar "$PLANTILLA" ${B}0 >/dev/null
if [ "$(uno ${B}0 "SELECT count(*) FROM pg_proc WHERE proname = 'vt_procesos_que_observa'")" != "0" ]; then
  echo "la plantilla $PLANTILLA trae la 0116: se revierte en la copia ${B}0"
  { echo "BEGIN;
DROP FUNCTION IF EXISTS vt_procesos_que_observa(integer);
DELETE FROM schema_migration WHERE nombre LIKE '0116\_%';
COMMIT;"; } | sup ${B}0 -q -v ON_ERROR_STOP=1 >/dev/null || exit 1
fi
SIN=$(piezas ${B}0)
case "$SIN" in 0/*) ;; *) echo "✗ la copia ${B}0 sigue con la función de la 0116"; borrar ${B}0; exit 2;; esac
echo "plantilla ${B}0: desafíos/candidatos/invitaciones = $(filas ${B}0); función/políticas = $SIN; $(uno ${B}0 'SELECT count(*) FROM schema_migration') recibos"

echo "════ la suite sobre la cadena SIN la 0116 sale en rojo ════"
v=$(juzga ${B}0 "$SUITE"); echo "      │ $(echo "$v" | head -1)"
espera "sin la 0116 la suite no pasa (aborta tras 331-00)" "$(echo "$v" | head -1 | grep -q ' PASA, 1 FALLA'; echo $?)"

echo "════ datos de la cadena: aplica, dos veces, sin perder filas ni abrir políticas ════"
clonar ${B}0 ${B}1 >/dev/null
antes=$(filas ${B}1)
aplica ${B}1 vt_migrator "$M116" >/dev/null; r1=$?
aplica ${B}1 vt_migrator "$M116" >/dev/null || r1=1
espera "0116, y otra vez, como vt_migrator: rc 0" "$r1"
espera "no se pierde ninguna fila ($antes)" "$([ "$(filas ${B}1)" = "$antes" ]; echo $?)"
espera "la función y las MISMAS políticas (${SIN#0/})" "$([ "$(piezas ${B}1)" = "1/${SIN#0/}" ]; echo $?)"
v=$(juzga ${B}1 "$SUITE"); echo "      │ $v"
espera "con la 0116 la suite da todo PASA" "$(echo "$v" | grep -qE ': [0-9]+ PASA, 0 FALLA · mínimo declarado [0-9]+$'; echo $?)"

echo "════ mutación de control de la suite: la regla vieja del total (R-1 del CONTRA) ════"
# La primera versión publicaba el total con dos o más escondidas que sumaran k;
# el total y la cota k−1 de cada escondida las reconstruían. Con esa regla,
# sobre la base ya migrada, la suite tiene que dar FALLA exactamente en los
# casos que la miden (y en 331-M-2, cuya mutación ya no encuentra su texto).
fallas() { sup "$1" -f - < "$SUITE" 2>/dev/null | grep -oE '^ *FALLA +331-[^ ]+' | awk '{print $2}' | sort | tr '\n' ' '; }
clonar ${B}1 ${B}m >/dev/null
VIEJA=$(sed -n '/^CREATE OR REPLACE FUNCTION vt_procesos_que_observa/,/^\$\$;/p' "$M116" | python3 -c '
import sys
s = sys.stdin.read()
a = " AND e.n_escondidas = 0 THEN"
assert s.count(a) == 1, "no aparece la regla nueva"
suma = ("(CASE WHEN e.enviadas < v_k THEN e.enviadas ELSE 0 END + CASE WHEN e.aceptadas < v_k THEN e.aceptadas ELSE 0 END"
        " + CASE WHEN e.rechazadas < v_k THEN e.rechazadas ELSE 0 END + CASE WHEN e.expiradas < v_k THEN e.expiradas ELSE 0 END)")
sys.stdout.write(s.replace(a, " AND (e.n_escondidas = 0 OR (e.n_escondidas >= 2 AND " + suma + " >= v_k)) THEN"))')
if printf '%s\n' "$VIEJA" | sup ${B}m -q -v ON_ERROR_STOP=1 >/dev/null; then
  f=$(fallas ${B}m); echo "   la regla vieja → FALLA: ${f:-(ninguna)}"
  ESPERADO="331-M-2 331-N-2 331-N-6 331-N-7 331-N-cotas-1 331-N-cotas-2 331-N-cotas-3 "
  espera "la regla vieja pone en rojo exactamente: $ESPERADO" "$([ "$f" = "$ESPERADO" ]; echo $?)"
else
  no "la regla vieja: la mutación no aplica"
fi
borrar ${B}m

echo "════ mutaciones de forma: cada una aborta en la postcondición ════"
forma_mal() { # nombre, patrón, viejo, nuevo [, usuario]
  clonar ${B}0 ${B}5 >/dev/null
  salida=$(mutada_txt ${B}5 "$3" "$4" "${5:-vt_migrator}"); rc=$?
  espera "$1: aborta" "$([ $rc -ne 0 ] && echo "$salida" | grep -q "$2" && [ "$(piezas ${B}5)" = "$SIN" ]; echo $?)"
}
forma_mal "la función SECURITY DEFINER" "0116: postcondición: vt_procesos_que_observa no es exactamente la escrita" \
  "LANGUAGE plpgsql
VOLATILE
" "LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
"
forma_mal "la función STABLE" "0116: postcondición: vt_procesos_que_observa no es exactamente la escrita" \
  "LANGUAGE plpgsql
VOLATILE
" "LANGUAGE plpgsql
STABLE
"
forma_mal "sin el suelo de k (otro cuerpo)" "0116: postcondición: vt_procesos_que_observa no es exactamente la escrita" \
  "v_k         integer := greatest(COALESCE(p_k, 0), 5);" "v_k         integer := COALESCE(p_k, 0);"
forma_mal "con EXECUTE para PUBLIC" "0116: postcondición: PUBLIC conserva EXECUTE" \
  "REVOKE ALL ON FUNCTION vt_procesos_que_observa(integer) FROM PUBLIC;" "GRANT EXECUTE ON FUNCTION vt_procesos_que_observa(integer) TO PUBLIC;"
forma_mal "con una columna de texto más (el objetivo)" "0116: postcondición: vt_procesos_que_observa no es exactamente la escrita" \
  "  invitaciones_total      integer
)" "  invitaciones_total      integer,
  objective               text
)"
forma_mal "una política nueva que abre collaboration_invitation" "0116: postcondición: las políticas de challenge, match_candidate o collaboration_invitation" \
  "-- ---------------------------------------------------------------- postcondición" "CREATE POLICY collaboration_invitation_la_lee_quien_observa ON collaboration_invitation FOR SELECT USING (current_setting('vt.alcance', true) = 'observacion');
-- ---------------------------------------------------------------- postcondición"

echo "════ el paso 0 exige lo medido ════"
paso0_mal() { # nombre, patrón, sentencias…
  local nombre="$1" patron="$2"; shift 2
  clonar ${B}0 ${B}6 >/dev/null
  sup ${B}6 -q "$@" >/dev/null
  salida=$(aplica ${B}6 vt_migrator "$M116"); rc=$?
  espera "$nombre: aborta antes de tocar nada" "$([ $rc -ne 0 ] && echo "$salida" | grep -q "$patron" && [ "$(uno ${B}6 "SELECT count(*) FROM pg_proc WHERE proname = 'vt_procesos_que_observa'")" = "0" ]; echo $?)"
}
paso0_mal "sin la regla de la 0112" "0116: vt_empresas_que_observa no es la de la 0112" \
  -c "DROP POLICY need_convertida_la_lee_quien_observa_su_region ON need" -c "DROP FUNCTION vt_empresas_que_observa()"
paso0_mal "la regla de la 0112 cambiada" "0116: vt_empresas_que_observa no es la de la 0112" \
  -c "CREATE OR REPLACE FUNCTION vt_empresas_que_observa() RETURNS uuid[] LANGUAGE sql STABLE AS \$f\$ SELECT '{}'::uuid[] \$f\$"
paso0_mal "challenge_tenant_isolation con WITH CHECK (true)" "0116: challenge_tenant_isolation ya no es la política de la 0003" \
  -c "DROP POLICY challenge_tenant_isolation ON challenge" \
  -c "CREATE POLICY challenge_tenant_isolation ON challenge USING (organization_id = vt_current_org()) WITH CHECK (true)"
paso0_mal "la invitación la lee su dueña con otra condición" "0116: collaboration_invitation_la_lee_su_duena ya no es la escrita" \
  -c "DROP POLICY collaboration_invitation_la_lee_su_duena ON collaboration_invitation" \
  -c "CREATE POLICY collaboration_invitation_la_lee_su_duena ON collaboration_invitation FOR SELECT USING (true)"
paso0_mal "organization con RLS" "0116: organization lleva RLS" \
  -c "ALTER TABLE organization ENABLE ROW LEVEL SECURITY"

echo "════ N-2: challenge de otro propietario ════"
clonar ${B}0 ${B}7 >/dev/null
sup ${B}7 -q -c "ALTER TABLE challenge OWNER TO postgres" >/dev/null
h0=$(huella ${B}7)
salida=$(aplica ${B}7 vt_migrator "$M116"); rc=$?
espera "0116 aborta diciendo de quién es la tabla" "$([ $rc -ne 0 ] && echo "$salida" | grep -q 'no es propietario de: challenge (de postgres)'; echo $?)"
espera "…y el esquema queda idéntico" "$([ "$(huella ${B}7)" = "$h0" ]; echo $?)"
salida=$(aplica ${B}7 postgres "$M116"); rc=$?
espera "…y el superusuario, a mano, sí la aplica (runbook §4.2)" "$([ $rc -eq 0 ] && [ "$(uno ${B}7 "SELECT count(*) FROM pg_proc WHERE proname = 'vt_procesos_que_observa'")" = "1" ]; echo $?)"

for b in 0 1 5 6 7; do borrar ${B}$b; done
echo "prueba de la 0116: $fallan fallan | $pasan pasan"
[ "$fallan" -eq 0 ]
