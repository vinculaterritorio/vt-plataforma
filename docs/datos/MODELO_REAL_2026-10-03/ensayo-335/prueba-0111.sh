#!/usr/bin/env bash
# Prueba de la migración SELLADA 0111 (#314 grupo 2, interina I-30) sobre la
# cadena hasta la 0110 — 15-10-2026. Vive junto a las de #335 porque usa su
# `lib.sh`.
#
# Lo que una migración «que aplicó sin error» no dice:
#   H-1   con una postulación SELECCIONADA por quien no es de la organización
#         que publica y otra REGISTRADA por quien no es de la postulante, el
#         paso ABORTA, las NOMBRA (sólo identificadores: la motivación y los
#         nombres son datos personales y no salen) y deja el esquema
#         exactamente como estaba (huella), con las tres tablas forzadas y las
#         filas en su sitio;
#   N-2   con una tabla a nombre de otro propietario, aborta diciendo de quién;
#   y que sobre datos válidos aplica, dos veces, sin perder filas.
# Mutaciones de control de la MIGRACIÓN:
#   sin el `NO FORCE` de membership → el recuento da error (no cero filas);
#   sin el recuento → ENTRA con las violadoras dentro (el disparador sólo mira
#     lo que se escribe después): el recuento es lo único que las ve;
#   sin reponer el FORCE de internship_application → la postcondición aborta;
#   de forma: el disparador sólo en UPDATE; la función SECURITY DEFINER; la
#     función sin la motivación entre las inmutables; el disparador apagado
#     por el superusuario; una segunda política abierta (USING (true)) → cada
#     una aborta;
#   la política de la 0019 cambiada, una columna de más u otro disparador de
#     usuario, antes de aplicar → el paso 0 aborta.
# Mutaciones de control de la SUITE db/tests/m07-cada-parte-su-transicion.sql:
#   mI   la motivación deja de ser inmutable;
#   mP   «quien publica» no mira la organización de la oportunidad;
#   mA   el alta no exige ser la organización postulante;
#   mV   el alta no exige ver la oportunidad;
#   mS   el alta no exige `postulada`;
#   mL   «sello libre»: ni el alta exige `registered_by` ni la selección
#        `selected_by` igual a la identidad de la sesión (CONTRA, H1).
#
# uso: prueba-0111.sh <plantilla>
#   <plantilla>: base vt_335_* con las migraciones hasta la 0110 (o la 0111) y
#   las semillas de desarrollo, p. ej. `CREATE DATABASE vt_335_h TEMPLATE
#   vt_ci_modulos`. Si la plantilla ya trae la 0111, se revierte en la COPIA
#   ${B}0 con «CÓMO SE REVIERTE» de su cabecera y se borra su recibo. Si queda
#   alguna pieza, se niega (exit 2). Sólo escribe en bases vt_335_w*.
set -uo pipefail
. "${LIB_335:-$(dirname "${BASH_SOURCE[0]}")/lib.sh}"
REPO="${REPO_335:-$(cd "$F2/../../../.." && pwd)}"
PLANTILLA="${1:?uso: prueba-0111.sh <plantilla vt_335_*>}"; solo335 "$PLANTILLA"
M111=$(ls "$REPO"/db/migrations/0111_*.sql)
SUITE="$REPO/db/tests/m07-cada-parte-su-transicion.sql"
B=vt_335_w
TABLAS="'internship_application','internship_opportunity','membership'"
pasan=0; fallan=0
si()  { pasan=$((pasan+1));  echo "   PASA  $1"; }
no()  { fallan=$((fallan+1)); echo "   FALLA $1"; }
espera() { if [ "$2" = "0" ]; then si "$1"; else no "$1"; fi; }
huella() { docker exec -i "$CONT" pg_dump -U postgres -s -d "$1" | grep -vE '^\\(un)?restrict ' | sha256sum | cut -c1-16; }
aplica() { solo335 "$1"; docker exec -i "$CONT" psql -U "$2" -d "$1" -X -q -v ON_ERROR_STOP=1 -f - < "$3" 2>&1; }
uno() { sup "$1" -tAc "$2" | tr -d '[:space:]'; }
forzadas() { uno "$1" "SELECT count(*) FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relname IN ($TABLAS) AND relrowsecurity AND relforcerowsecurity"; }
# disparador / función
piezas() { uno "$1" "SELECT (SELECT count(*) FROM pg_trigger WHERE tgname = 'internship_application_cada_parte_su_transicion')||'/'||(SELECT count(*) FROM pg_proc WHERE proname = 'vt_internship_application_cada_parte')"; }
filas() { uno "$1" "SELECT (SELECT count(*) FROM internship_opportunity)||'/'||(SELECT count(*) FROM internship_application)||'/'||(SELECT count(*) FROM membership)"; }
violadoras() { uno "$1" "SELECT (SELECT count(*) FROM internship_application a JOIN internship_opportunity o ON o.id = a.opportunity_id
    WHERE a.status = 'seleccionada' AND NOT EXISTS (SELECT 1 FROM membership m WHERE m.vt_identity_id = a.selected_by AND m.organization_id = o.organization_id))
  + (SELECT count(*) FROM internship_application a
    WHERE a.registered_by IS NOT NULL AND NOT EXISTS (SELECT 1 FROM membership m WHERE m.vt_identity_id = a.registered_by AND m.organization_id = a.applicant_organization_id))"; }
veredictos() { sup "$1" -f - < "$SUITE" 2>/dev/null | grep -oE '^ (PASA|FALLA) +314-[^ ]+' | sed 's/^ //; s/  */ /'; }
cambian() { local v; v=$(veredictos "$1"); if [ "$(echo "$v" | grep -c .)" -lt "$TOTAL" ]; then echo "ABORTA($(echo "$v" | grep -c .)) "; else echo "$v" | grep '^FALLA' | awk '{print $2}' | tr '\n' ' '; fi; }
TOTAL=$(grep -oE '^-- juez: al menos [0-9]+ PASA' "$SUITE" | grep -oE '[0-9]+')
reemplaza() { python3 -c 'import sys; s=open(sys.argv[1],encoding="utf8").read(); a,b=sys.argv[2],sys.argv[3]; assert s.count(a)==1, ("no aparece una vez", a); sys.stdout.write(s.replace(a,b))' "$M111" "$1" "$2"; }
mutada_txt() { reemplaza "$2" "$3" | docker exec -i "$CONT" psql -U "${4:-vt_migrator}" -d "$1" -X -q -v ON_ERROR_STOP=1 -f - 2>&1; }
mutada() { sed -E "$2" "$M111" | docker exec -i "$CONT" psql -U vt_migrator -d "$1" -X -q -v ON_ERROR_STOP=1 -f - 2>&1; }
FUNCION=$(sed -n '/^CREATE OR REPLACE FUNCTION vt_internship_application_cada_parte/,/^\$\$;/p' "$M111")

NOMBRE_PERSONAL='Juana Perez RUT 11111111-1 quiere la práctica'
# Las organizaciones del corpus de desarrollo: Agrícola publica; UnACh postula.
ORG_P='00000000-0000-4000-8000-000000000004'
ORG_U='00000000-0000-4000-8000-000000000001'

clonar "$PLANTILLA" ${B}0 >/dev/null
if [ "$(piezas ${B}0)" != "0/0" ]; then
  echo "la plantilla $PLANTILLA trae la 0111 ($(piezas ${B}0)): se revierte en la copia ${B}0"
  { echo "BEGIN;
DROP TRIGGER IF EXISTS internship_application_cada_parte_su_transicion ON internship_application;
DROP FUNCTION IF EXISTS vt_internship_application_cada_parte();
DELETE FROM schema_migration WHERE nombre LIKE '0111\_%';
COMMIT;"; } | sup ${B}0 -q -v ON_ERROR_STOP=1 >/dev/null || exit 1
fi
[ "$(piezas ${B}0)" = "0/0" ] && [ "$(uno ${B}0 "SELECT count(*) FROM schema_migration WHERE nombre LIKE '0111\_%'")" = "0" ] \
  || { echo "✗ la copia ${B}0 sigue con piezas o recibo de la 0111 tras revertir"; borrar ${B}0; exit 2; }
IP=$(uno ${B}0 "SELECT vt_identity_id FROM membership WHERE organization_id = '$ORG_P' ORDER BY id LIMIT 1")
IU=$(uno ${B}0 "SELECT vt_identity_id FROM membership WHERE organization_id = '$ORG_U' AND vt_identity_id NOT IN (SELECT vt_identity_id FROM membership WHERE organization_id = '$ORG_P') ORDER BY id LIMIT 1")
[ ${#IP} -eq 36 ] && [ ${#IU} -eq 36 ] || { echo "✗ la plantilla no trae membresías en $ORG_P y $ORG_U"; borrar ${B}0; exit 2; }
# Datos válidos: una oportunidad publicada de P y seis postulaciones de U,
# registradas por alguien de U; una seleccionada por alguien de P, una
# descartada y una retirada.
sup ${B}0 -q -v ON_ERROR_STOP=1 <<SQL || exit 1
INSERT INTO person (id, full_name)
  SELECT ('c3140000-0000-4000-8000-0000000e00' || lpad(g::text, 2, '0'))::uuid, 'Persona del ensayo 0111 ' || g FROM generate_series(1, 6) g;
INSERT INTO internship_opportunity (id, organization_id, kind, title, status, applications_close_on, created_by)
  VALUES ('c3140000-0000-4000-8000-0000000e0a01', '$ORG_P', 'practica', 'Ensayo 0111', 'publicada', CURRENT_DATE + 30, '$IP');
INSERT INTO internship_application (opportunity_id, applicant_person_id, applicant_organization_id, registered_by, motivation, status, selected_by, selected_at, rejected_reason)
  SELECT 'c3140000-0000-4000-8000-0000000e0a01', ('c3140000-0000-4000-8000-0000000e00' || lpad(g::text, 2, '0'))::uuid,
         '$ORG_U', '$IU', 'Ensayo 0111 · motivación ' || g,
         CASE g WHEN 1 THEN 'seleccionada' WHEN 2 THEN 'descartada' WHEN 3 THEN 'retirada' ELSE 'postulada' END,
         CASE g WHEN 1 THEN '$IP'::uuid END, CASE g WHEN 1 THEN now() END,
         CASE g WHEN 2 THEN 'Ensayo 0111 · no cumple' END
    FROM generate_series(1, 4) g;
SQL
echo "plantilla ${B}0: oportunidades/postulaciones/membresías = $(filas ${B}0); $(uno ${B}0 'SELECT count(*) FROM schema_migration') recibos"

echo "════ 0111 con una postulación seleccionada por la postulante y otra registrada por quien publica (H-1, I-25) ════"
clonar ${B}0 ${B}1 >/dev/null
sup ${B}1 -q -v ON_ERROR_STOP=1 <<SQL || exit 1
INSERT INTO internship_application (id, opportunity_id, applicant_person_id, applicant_organization_id, registered_by, motivation, status, selected_by, selected_at)
  VALUES ('c3140000-0000-4000-8000-0000000e0b01', 'c3140000-0000-4000-8000-0000000e0a01', 'c3140000-0000-4000-8000-0000000e0005',
          '$ORG_U', '$IU', '$NOMBRE_PERSONAL', 'seleccionada', '$IU', now()),
         ('c3140000-0000-4000-8000-0000000e0b02', 'c3140000-0000-4000-8000-0000000e0a01', 'c3140000-0000-4000-8000-0000000e0006',
          '$ORG_U', '$IP', '$NOMBRE_PERSONAL', 'postulada', NULL, NULL);
SQL
espera "la siembra dejó exactamente dos violadoras" "$([ "$(violadoras ${B}1)" = "2" ]; echo $?)"
h0=$(huella ${B}1); antes=$(filas ${B}1)
salida=$(aplica ${B}1 vt_migrator "$M111"); rc=$?
echo "$salida" | grep -E "ERROR|DETAIL" | sed 's/^/      │ /' | cut -c1-600
espera "0111 aborta (rc ≠ 0)" "$([ $rc -ne 0 ]; echo $?)"
espera "…con el mensaje de la 0111: 1 seleccionada y 1 registrada por otra parte" \
  "$(echo "$salida" | grep -q '0111: 1 postulación(es) seleccionada(s) por quien no es de la organización que publica y 1 registrada(s) por quien no es de la organización postulante'; echo $?)"
espera "…y el DETAIL nombra las dos por identificador" \
  "$(echo "$salida" | grep -q "postulación c3140000-0000-4000-8000-0000000e0b01 (oportunidad c3140000-0000-4000-8000-0000000e0a01 de la organización $ORG_P) seleccionada por la identidad $IU" \
     && echo "$salida" | grep -q "postulación c3140000-0000-4000-8000-0000000e0b02 (organización postulante $ORG_U) registrada por la identidad $IP"; echo $?)"
espera "…y NO saca la motivación ni nombres (datos personales)" "$(echo "$salida" | grep -qE 'Juana|Persona del ensayo'; [ $? -ne 0 ]; echo $?)"
espera "el esquema queda idéntico (huella del volcado)" "$([ "$(huella ${B}1)" = "$h0" ]; echo $?)"
espera "las tres tablas siguen forzadas" "$([ "$(forzadas ${B}1)" = "3" ]; echo $?)"
espera "las violadoras siguen ahí: $antes" "$([ "$(filas ${B}1)" = "$antes" ] && [ "$(violadoras ${B}1)" = "2" ]; echo $?)"

echo "════ mutaciones de la migración ════"
clonar ${B}1 ${B}2 >/dev/null
salida=$(mutada ${B}2 '/^ALTER TABLE membership +NO FORCE ROW LEVEL SECURITY;/d'); rc=$?
espera "sin el NO FORCE de membership: el recuento da error (no cero filas)" "$([ $rc -ne 0 ] && echo "$salida" | grep -q 'row-level security' && [ "$(piezas ${B}2)" = "0/0" ]; echo $?)"
clonar ${B}1 ${B}3 >/dev/null
salida=$(mutada ${B}3 '/^DO \$datos\$/,/^\$datos\$;/d'); rc=$?
espera "sin el recuento: ENTRA con las violadoras dentro (el disparador no mira lo ya escrito)" \
  "$([ $rc -eq 0 ] && [ "$(piezas ${B}3)" = "1/1" ] && [ "$(violadoras ${B}3)" = "2" ]; echo $?)"
clonar ${B}0 ${B}4 >/dev/null
salida=$(mutada ${B}4 '/^ALTER TABLE internship_application FORCE ROW LEVEL SECURITY;/d'); rc=$?
espera "sin reponer el FORCE de internship_application: la postcondición aborta" \
  "$([ $rc -ne 0 ] && echo "$salida" | grep -q '0111: postcondición: quedaron sin RLS habilitada y forzada: internship_application' && [ "$(piezas ${B}4)" = "0/0" ]; echo $?)"

echo "════ mutaciones de forma: cada una aborta en la postcondición ════"
forma_mal() { # nombre, patrón, viejo, nuevo [, usuario]
  clonar ${B}0 ${B}5 >/dev/null
  salida=$(mutada_txt ${B}5 "$3" "$4" "${5:-vt_migrator}"); rc=$?
  espera "$1: aborta" "$([ $rc -ne 0 ] && echo "$salida" | grep -q "$2" && [ "$(piezas ${B}5)" = "0/0" ]; echo $?)"
}
DISP="0111: postcondición: el disparador internship_application_cada_parte_su_transicion"
FUN="0111: postcondición: la función vt_internship_application_cada_parte"
POL="0111: postcondición: la política de internship_application"
forma_mal "el disparador sólo en UPDATE" "$DISP" \
  "  BEFORE INSERT OR UPDATE ON internship_application" "  BEFORE UPDATE ON internship_application"
forma_mal "la función SECURITY DEFINER" "$FUN" \
  "CREATE OR REPLACE FUNCTION vt_internship_application_cada_parte() RETURNS trigger
LANGUAGE plpgsql AS" "CREATE OR REPLACE FUNCTION vt_internship_application_cada_parte() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER AS"
forma_mal "la función sin la motivación entre las inmutables" "$FUN" \
  "       OR NEW.motivation IS DISTINCT FROM OLD.motivation
" ""
forma_mal "el superusuario apaga el disparador dentro de la ventana" "$DISP" \
  "ALTER TABLE membership             FORCE ROW LEVEL SECURITY;" "ALTER TABLE membership             FORCE ROW LEVEL SECURITY;
ALTER TABLE internship_application DISABLE TRIGGER internship_application_cada_parte_su_transicion;" postgres
forma_mal "una segunda política abierta (USING (true)) dentro de la ventana" "$POL" \
  "ALTER TABLE membership             FORCE ROW LEVEL SECURITY;" "ALTER TABLE membership             FORCE ROW LEVEL SECURITY;
CREATE POLICY internship_application_abierta ON internship_application FOR SELECT USING (true);"

echo "════ el paso 0 exige lo medido ════"
paso0_mal() { # nombre, patrón, sentencias…
  local nombre="$1" patron="$2"; shift 2
  clonar ${B}0 ${B}5 >/dev/null
  sup ${B}5 -q "$@" >/dev/null
  salida=$(aplica ${B}5 vt_migrator "$M111"); rc=$?
  espera "$nombre: aborta antes de tocar nada" "$([ $rc -ne 0 ] && echo "$salida" | grep -q "$patron" && [ "$(piezas ${B}5)" = "0/0" ]; echo $?)"
}
paso0_mal "la política de la 0019 con WITH CHECK (true)" "0111: la política de internship_application no es la única de la 0019" \
  -c "DROP POLICY internship_application_partes ON internship_application" \
  -c "CREATE POLICY internship_application_partes ON internship_application USING (applicant_organization_id = vt_current_org()) WITH CHECK (true)"
paso0_mal "una segunda política (de lectura abierta)" "0111: la política de internship_application no es la única de la 0019" \
  -c "CREATE POLICY internship_application_abierta ON internship_application FOR SELECT USING (true)"
paso0_mal "una columna de más en internship_application" "0111: las columnas de internship_application no son las trece medidas" \
  -c "ALTER TABLE internship_application ADD COLUMN nota_libre text"
paso0_mal "otro disparador de usuario" "0111: internship_application ya tiene otro disparador de usuario" \
  -c "CREATE FUNCTION pg_temp_nada() RETURNS trigger LANGUAGE plpgsql AS \$\$ BEGIN RETURN NEW; END \$\$" \
  -c "CREATE TRIGGER otro BEFORE UPDATE ON internship_application FOR EACH ROW EXECUTE FUNCTION pg_temp_nada()"
paso0_mal "el CHECK del sello cambiado" "0111: los estados, el sello o la clave de la oportunidad" \
  -c "ALTER TABLE internship_application DROP CONSTRAINT internship_application_seleccion_humana" \
  -c "ALTER TABLE internship_application ADD CONSTRAINT internship_application_seleccion_humana CHECK (status <> 'seleccionada' OR selected_by IS NOT NULL)"

echo "════ N-2: membership de otro propietario ════"
clonar ${B}0 ${B}7 >/dev/null
sup ${B}7 -q -c "ALTER TABLE membership OWNER TO postgres" >/dev/null
h0=$(huella ${B}7)
salida=$(aplica ${B}7 vt_migrator "$M111"); rc=$?
espera "0111 aborta diciendo de quién es la tabla" "$([ $rc -ne 0 ] && echo "$salida" | grep -q 'no es propietario de: membership (de postgres)'; echo $?)"
espera "…y el esquema queda idéntico" "$([ "$(huella ${B}7)" = "$h0" ]; echo $?)"
salida=$(aplica ${B}7 postgres "$M111"); rc=$?
espera "…y el superusuario, a mano, sí la aplica (runbook §4.2)" "$([ $rc -eq 0 ] && [ "$(forzadas ${B}7)" = "3" ] && [ "$(piezas ${B}7)" = "1/1" ]; echo $?)"

echo "════ datos válidos: aplica, dos veces, sin perder filas ════"
clonar ${B}0 ${B}8 >/dev/null
antes=$(filas ${B}8)
salida=$(aplica ${B}8 vt_migrator "$M111"); r1=$?
espera "…el aviso cuenta las postulaciones por estado, ninguna de otra parte" \
  "$(echo "$salida" | grep -qE "0111: [1-9][0-9]* postulación\(es\) \(.*1 seleccionada.*\), ninguna seleccionada ni registrada por otra parte"; echo $?)"
aplica ${B}8 vt_migrator "$M111" >/dev/null || r1=1
espera "0111, y otra vez, como vt_migrator: rc 0" "$r1"
espera "no se pierde ninguna fila ($antes)" "$([ "$(filas ${B}8)" = "$antes" ]; echo $?)"
espera "las tres tablas forzadas" "$([ "$(forzadas ${B}8)" = "3" ]; echo $?)"
espera "un disparador y una función" "$([ "$(piezas ${B}8)" = "1/1" ]; echo $?)"

echo "════ la suite sobre la cadena SIN la 0111 sale en rojo ════"
c=$(cambian ${B}0); echo "   HEAD → cambian: $c"
espera "sin la 0111 dan FALLA 39 casos: A (8), B1-B5, B8-B12, C1-C12, C23-C25, D1-D5 y K1" \
  "$([ "$(echo "$c" | wc -w)" = "39" ] && echo "$c" | grep -q '314-A8 ' && echo "$c" | grep -q '314-B12 ' && echo "$c" | grep -q '314-C25 ' && echo "$c" | grep -q '314-K1 '; echo $?)"

echo "════ mutaciones de control de la suite ════"
base_v=$(veredictos ${B}8 | sort)
espera "sin mutar, la suite da todo PASA ($(echo "$base_v" | grep -c '^PASA') de $TOTAL)" \
  "$([ "$(echo "$base_v" | grep -c '^PASA')" = "$TOTAL" ] && ! echo "$base_v" | grep -q '^FALLA'; echo $?)"
mutacion() { # nombre, esperado, «viejo|||nuevo» [, «viejo|||nuevo» …] sobre la función
  local nombre="$1" esperado="$2"; shift 2
  clonar ${B}8 ${B}m >/dev/null
  local f="$FUNCION" cambio
  for cambio in "$@"; do
    f=$(printf '%s' "$f" | python3 -c 'import sys; s=sys.stdin.read(); a,b=sys.argv[1],sys.argv[2]; assert s.count(a)==1, a; sys.stdout.write(s.replace(a,b))' "${cambio%%|||*}" "${cambio#*|||}") || { no "$nombre: la mutación no aplica"; return; }
  done
  echo "$f" | sup ${B}m -q -v ON_ERROR_STOP=1 >/dev/null || { no "$nombre: la función mutada no compila"; return; }
  local c; c=$(cambian ${B}m); echo "   $nombre → cambian: ${c:-(ninguno)}"
  espera "$nombre cambia exactamente: $esperado" "$([ "$c" = "$esperado" ]; echo $?)"
}
mutacion mI "314-A2 314-A6 314-D1 " \
  "       OR NEW.motivation IS DISTINCT FROM OLD.motivation
|||"
# Desde el CONTRA (H1, H3) varias barreras se solapan a propósito: C2 y D5
# los frena también el sello de la sesión; B2 y D2, la firma del alta; B3, el
# alta sin sello. Las mutaciones mP, mA y mS ven sólo lo que nada más frena.
mutacion mP "314-C1 314-C3 " \
  "     WHERE o.id = NEW.opportunity_id AND o.organization_id = org);|||     WHERE o.id = NEW.opportunity_id);"
mutacion mA "314-B1 " \
  "    IF postula AND NEW.status = 'postulada'|||    IF NEW.status = 'postulada'"
mutacion mV "314-B4 " \
  "       AND EXISTS (SELECT 1 FROM public.internship_opportunity o WHERE o.id = NEW.opportunity_id) THEN|||       THEN"
mutacion mS "314-B5 " \
  "    IF postula AND NEW.status = 'postulada'|||    IF postula"
mutacion mL "314-B8 314-B9 314-B12 314-C23 314-C24 " \
  "       AND NEW.registered_by IS NOT NULL AND NEW.registered_by = public.vt_current_identity()
|||" \
  "        AND NEW.selected_by IS NOT NULL AND NEW.selected_by = public.vt_current_identity()
|||"

for b in 0 1 2 3 4 5 7 8 m; do borrar ${B}$b; done
echo "prueba de la 0111: $fallan fallan | $pasan pasan"
[ "$fallan" -eq 0 ]
