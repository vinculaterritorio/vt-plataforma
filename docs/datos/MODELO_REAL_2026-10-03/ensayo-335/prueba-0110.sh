#!/usr/bin/env bash
# Prueba de la migración SELLADA 0110 (#377, interina I-28) sobre la cadena
# hasta la 0109 — 15-10-2026. Vive junto a las de #335 porque usa su `lib.sh`.
#
# Lo que una migración «que aplicó sin error» no dice:
#   H-1   con una postulación Y un vínculo de convenio que ya enlazan un
#         proyecto de OTRA organización, el paso ABORTA, los NOMBRA (sólo
#         identificadores: el título puede llevar datos personales y no sale) y
#         deja el esquema exactamente como estaba (huella), con las cuatro
#         tablas forzadas y las filas en su sitio;
#   N-2   con una tabla a nombre de otro propietario, aborta diciendo de quién;
#   y que sobre datos válidos aplica, dos veces, sin perder filas.
# Mutaciones de control de la MIGRACIÓN:
#   sin el `NO FORCE` de agreement → el cable trampa da error (no cero filas);
#   sin el recuento, con sólo el vínculo violador → ENTRA (el disparador sólo
#     mira lo que se escribe después): el recuento es lo único que lo ve; con
#     sólo la postulación violadora, la validación de la clave lo frena igual;
#   sin reponer el FORCE de agreement_project → la postcondición aborta;
#   de forma: la clave NOT VALID, ON UPDATE CASCADE, MATCH FULL; la política de
#     alta sin la condición del proyecto, la de cambio sin ella; el disparador
#     sólo en INSERT; la función sin comparar la organización, o SECURITY
#     DEFINER; los disparadores de integridad referencial de
#     funding_application apagados por el superusuario (H-1 del CONTRA) →
#     cada una aborta;
#   la política de lectura abierta (O-1), dentro de la migración o antes;
#   la política de la 0084 cambiada, o una clave llana de partida cambiada,
#     antes de aplicar → el paso 0 aborta.
# Mutaciones de control de la SUITE db/tests/m05-el-hijo-es-de-su-proyecto.sql:
#   mF   sin la clave compuesta de la postulación;
#   mT   sin el disparador del vínculo;
#   mW   las dos políticas con su forma de la 0084 (cambian el caso de catálogo
#        y los dos de comportamiento: alta y cambio);
#   mO   la función del disparador no compara la organización (sólo cambia
#        lo del superusuario: a los demás el proyecto ajeno ya es invisible).
#
# uso: prueba-0110.sh <plantilla>
#   <plantilla>: base vt_335_* con las migraciones hasta la 0109 (o la 0110) y
#   las semillas de desarrollo, p. ej. `CREATE DATABASE vt_335_h0 TEMPLATE
#   vt_ci_modulos`. Si la plantilla ya trae la 0110, se revierte en la COPIA
#   ${B}0 con «CÓMO SE REVIERTE» de su cabecera y se borra su recibo. Si queda
#   alguna pieza, se niega (exit 2). Sólo escribe en bases vt_335_v*.
set -uo pipefail
. "${LIB_335:-$(dirname "${BASH_SOURCE[0]}")/lib.sh}"
REPO="${REPO_335:-$(cd "$F2/../../../.." && pwd)}"
PLANTILLA="${1:?uso: prueba-0110.sh <plantilla vt_335_*>}"; solo335 "$PLANTILLA"
M110=$(ls "$REPO"/db/migrations/0110_*.sql)
SUITE="$REPO/db/tests/m05-el-hijo-es-de-su-proyecto.sql"
B=vt_335_v
TABLAS="'project','funding_application','agreement','agreement_project'"
pasan=0; fallan=0
si()  { pasan=$((pasan+1));  echo "   PASA  $1"; }
no()  { fallan=$((fallan+1)); echo "   FALLA $1"; }
espera() { if [ "$2" = "0" ]; then si "$1"; else no "$1"; fi; }
huella() { docker exec -i "$CONT" pg_dump -U postgres -s -d "$1" | grep -vE '^\\(un)?restrict ' | sha256sum | cut -c1-16; }
aplica() { solo335 "$1"; docker exec -i "$CONT" psql -U "$2" -d "$1" -X -q -v ON_ERROR_STOP=1 -f - < "$3" 2>&1; }
uno() { sup "$1" -tAc "$2" | tr -d '[:space:]'; }
forzadas() { uno "$1" "SELECT count(*) FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relname IN ($TABLAS) AND relrowsecurity AND relforcerowsecurity"; }
# clave compuesta / disparador / políticas con la condición del proyecto
piezas() { uno "$1" "SELECT (SELECT count(*) FROM pg_constraint WHERE conname = 'funding_application_proyecto_misma_organizacion')||'/'||(SELECT count(*) FROM pg_trigger WHERE tgname = 'agreement_project_proyecto_valido')||'/'||(SELECT count(*) FROM pg_policy WHERE polrelid = 'public.agreement_project'::regclass AND pg_get_expr(polwithcheck, polrelid) LIKE '%project p%')"; }
filas() { uno "$1" "SELECT (SELECT count(*) FROM project)||'/'||(SELECT count(*) FROM funding_application WHERE project_id IS NOT NULL)||'/'||(SELECT count(*) FROM agreement_project)"; }
cruzados() { uno "$1" "SELECT (SELECT count(*) FROM funding_application fa JOIN project p ON p.id = fa.project_id WHERE p.organization_id <> fa.organization_id)
  + (SELECT count(*) FROM agreement_project ap JOIN agreement a ON a.id = ap.agreement_id JOIN project p ON p.id = ap.project_id WHERE p.organization_id <> a.organization_id)"; }
veredictos() { sup "$1" -f - < "$SUITE" 2>/dev/null | grep -oE '^ (PASA|FALLA) +377-[^ ]+' | sed 's/^ //; s/  */ /'; }
cambian() { local v; v=$(veredictos "$1"); if [ "$(echo "$v" | grep -c .)" -lt "$TOTAL" ]; then echo "ABORTA($(echo "$v" | grep -c .)) "; else echo "$v" | grep '^FALLA' | awk '{print $2}' | tr '\n' ' '; fi; }
TOTAL=$(grep -oE '^-- juez: al menos [0-9]+ PASA' "$SUITE" | grep -oE '[0-9]+')
reemplaza() { python3 -c 'import sys; s=open(sys.argv[1],encoding="utf8").read(); a,b=sys.argv[2],sys.argv[3]; assert s.count(a)==1, ("no aparece una vez", a); sys.stdout.write(s.replace(a,b))' "$M110" "$1" "$2"; }
mutada_txt() { reemplaza "$2" "$3" | docker exec -i "$CONT" psql -U "${4:-vt_migrator}" -d "$1" -X -q -v ON_ERROR_STOP=1 -f - 2>&1; }
mutada() { sed -E "$2" "$M110" | docker exec -i "$CONT" psql -U vt_migrator -d "$1" -X -q -v ON_ERROR_STOP=1 -f - 2>&1; }
POL084="DROP POLICY IF EXISTS agreement_project_lo_vincula_la_duena ON agreement_project;
CREATE POLICY agreement_project_lo_vincula_la_duena ON agreement_project FOR INSERT
  WITH CHECK (EXISTS (SELECT 1 FROM agreement a WHERE a.id = agreement_id AND a.organization_id = vt_current_org()));
DROP POLICY IF EXISTS agreement_project_lo_cambia_la_duena ON agreement_project;
CREATE POLICY agreement_project_lo_cambia_la_duena ON agreement_project FOR UPDATE
  USING      (EXISTS (SELECT 1 FROM agreement a WHERE a.id = agreement_id AND a.organization_id = vt_current_org()))
  WITH CHECK (EXISTS (SELECT 1 FROM agreement a WHERE a.id = agreement_id AND a.organization_id = vt_current_org()));"

NOMBRE_PERSONAL='Informe-de-Juana-Perez-RUT-11111111-1'

clonar "$PLANTILLA" ${B}0 >/dev/null
[ "$(uno ${B}0 "SELECT count(*) FROM pg_constraint WHERE conname = 'project_id_org_unica'")" = "1" ] \
  || { echo "✗ la plantilla no trae la 0109 (project_id_org_unica): la 0110 va detrás"; borrar ${B}0; exit 2; }
if [ "$(piezas ${B}0)" != "0/0/0" ]; then
  echo "la plantilla $PLANTILLA trae la 0110 ($(piezas ${B}0)): se revierte en la copia ${B}0"
  { echo "BEGIN;
DROP TRIGGER IF EXISTS agreement_project_proyecto_valido ON agreement_project;
DROP FUNCTION IF EXISTS vt_agreement_project_proyecto_valido();
ALTER TABLE funding_application DROP CONSTRAINT IF EXISTS funding_application_proyecto_misma_organizacion;
$POL084
DELETE FROM schema_migration WHERE nombre LIKE '0110\_%';
COMMIT;"; } | sup ${B}0 -q -v ON_ERROR_STOP=1 >/dev/null || exit 1
fi
[ "$(piezas ${B}0)" = "0/0/0" ] && [ "$(uno ${B}0 "SELECT count(*) FROM schema_migration WHERE nombre LIKE '0110\_%'")" = "0" ] \
  || { echo "✗ la copia ${B}0 sigue con piezas o recibo de la 0110 tras revertir"; borrar ${B}0; exit 2; }
sup ${B}0 -q -v ON_ERROR_STOP=1 <<'SQL' || exit 1
CREATE TEMP TABLE yo AS SELECT id FROM vt_identity ORDER BY id LIMIT 1;
INSERT INTO project (organization_id, created_by, title)
  SELECT o.id, (SELECT id FROM yo), 'Ensayo 0110 · ' || g FROM organization o, generate_series(1, 3) g WHERE o.kind = 'empresa';
INSERT INTO funding_source (id, name, kind, official_url, verified_on)
  VALUES ('c3770000-0000-4000-8000-00000000e0f1', 'Fuente ensayo 0110', 'estado', 'https://example.org/0110', CURRENT_DATE);
INSERT INTO funding_instrument (id, source_id, name, official_url, verified_on)
  VALUES ('c3770000-0000-4000-8000-00000000e0f2', 'c3770000-0000-4000-8000-00000000e0f1', 'Instrumento ensayo 0110', 'https://example.org/0110/i', CURRENT_DATE);
INSERT INTO funding_call (id, instrument_id, name, official_url, verified_on)
  VALUES ('c3770000-0000-4000-8000-00000000e0f3', 'c3770000-0000-4000-8000-00000000e0f2', 'Convocatoria ensayo 0110', 'https://example.org/0110/c', CURRENT_DATE);
INSERT INTO funding_application (organization_id, call_id, project_id, title)
  SELECT p.organization_id, 'c3770000-0000-4000-8000-00000000e0f3', p.id, 'Ensayo 0110 · postulación'
    FROM project p WHERE p.title LIKE 'Ensayo 0110 · %';
INSERT INTO funding_application (organization_id, call_id, project_id, title)
  SELECT o.id, 'c3770000-0000-4000-8000-00000000e0f3', NULL, 'Ensayo 0110 · sin proyecto' FROM organization o WHERE o.kind = 'empresa';
INSERT INTO agreement (organization_id, title)
  SELECT o.id, 'Ensayo 0110 · convenio' FROM organization o WHERE o.kind = 'empresa';
INSERT INTO agreement_project (agreement_id, project_id)
  SELECT a.id, p.id FROM agreement a JOIN project p ON p.organization_id = a.organization_id
   WHERE a.title = 'Ensayo 0110 · convenio' AND p.title LIKE 'Ensayo 0110 · %';
SQL
echo "plantilla ${B}0: proyectos/postulaciones con proyecto/vínculos = $(filas ${B}0); $(uno ${B}0 'SELECT count(*) FROM schema_migration') recibos"

echo "════ 0110 con una postulación Y un vínculo que enlazan un proyecto de otra organización (H-1, I-25) ════"
clonar ${B}0 ${B}1 >/dev/null
sup ${B}1 -q -v ON_ERROR_STOP=1 <<SQL || exit 1
UPDATE funding_application fa SET project_id = (SELECT p.id FROM project p WHERE p.title LIKE 'Ensayo 0110 · %' AND p.organization_id <> fa.organization_id ORDER BY p.id LIMIT 1),
                                  title = '$NOMBRE_PERSONAL'
 WHERE fa.id = (SELECT id FROM funding_application WHERE title = 'Ensayo 0110 · postulación' ORDER BY id LIMIT 1);
INSERT INTO agreement_project (agreement_id, project_id)
  SELECT a.id, (SELECT p.id FROM project p WHERE p.title LIKE 'Ensayo 0110 · %' AND p.organization_id <> a.organization_id ORDER BY p.id LIMIT 1)
    FROM agreement a WHERE a.title = 'Ensayo 0110 · convenio' ORDER BY a.id LIMIT 1;
UPDATE agreement SET title = '$NOMBRE_PERSONAL' WHERE title = 'Ensayo 0110 · convenio';
SQL
VP=$(uno ${B}1 "SELECT fa.id FROM funding_application fa JOIN project p ON p.id = fa.project_id WHERE p.organization_id <> fa.organization_id")
VA=$(uno ${B}1 "SELECT ap.agreement_id FROM agreement_project ap JOIN agreement a ON a.id = ap.agreement_id JOIN project p ON p.id = ap.project_id WHERE p.organization_id <> a.organization_id")
espera "la siembra dejó exactamente una postulación y un vínculo violadores" "$([ ${#VP} -eq 36 ] && [ ${#VA} -eq 36 ] && [ "$(cruzados ${B}1)" = "2" ]; echo $?)"
h0=$(huella ${B}1); antes=$(filas ${B}1)
salida=$(aplica ${B}1 vt_migrator "$M110"); rc=$?
echo "$salida" | grep -E "ERROR|DETAIL" | sed 's/^/      │ /' | cut -c1-600
espera "0110 aborta (rc ≠ 0)" "$([ $rc -ne 0 ]; echo $?)"
espera "…con el mensaje de la 0110: 1 postulación y 1 vínculo" "$(echo "$salida" | grep -q '0110: 1 postulación(es) y 1 vínculo(s) de convenio enlazan un proyecto de otra organización'; echo $?)"
espera "…y el DETAIL nombra los dos por identificador" \
  "$(echo "$salida" | grep -qE "postulación $VP \(organización [0-9a-f-]+\) → proyecto [0-9a-f-]+ \(organización [0-9a-f-]+\)" && echo "$salida" | grep -qE "convenio $VA \(organización [0-9a-f-]+\) → proyecto"; echo $?)"
espera "…y NO saca títulos (pueden llevar datos personales)" "$(echo "$salida" | grep -q 'Juana'; [ $? -ne 0 ]; echo $?)"
espera "el esquema queda idéntico (huella del volcado)" "$([ "$(huella ${B}1)" = "$h0" ]; echo $?)"
espera "las cuatro tablas siguen forzadas" "$([ "$(forzadas ${B}1)" = "4" ]; echo $?)"
espera "las violadoras siguen ahí: $antes" "$([ "$(filas ${B}1)" = "$antes" ] && [ "$(cruzados ${B}1)" = "2" ]; echo $?)"

echo "════ mutaciones de la migración, sobre la base con las violadoras ════"
clonar ${B}1 ${B}2 >/dev/null
salida=$(mutada ${B}2 '/^ALTER TABLE agreement +NO FORCE ROW LEVEL SECURITY;/d'); rc=$?
espera "sin el NO FORCE de agreement: el cable trampa da error (no cero filas)" "$([ $rc -ne 0 ] && echo "$salida" | grep -q 'row-level security'; echo $?)"
clonar ${B}1 ${B}3 >/dev/null
sup ${B}3 -q -c "UPDATE funding_application SET project_id = NULL WHERE id = '$VP'" >/dev/null
salida=$(mutada ${B}3 '/^DO \$datos\$/,/^\$datos\$;/d'); rc=$?
espera "sin el recuento, con sólo el vínculo violador: ENTRA con él dentro (el disparador no mira lo ya escrito)" \
  "$([ $rc -eq 0 ] && [ "$(piezas ${B}3)" = "1/1/2" ] && [ "$(cruzados ${B}3)" = "1" ]; echo $?)"
clonar ${B}1 ${B}3 >/dev/null
sup ${B}3 -q -c "DELETE FROM agreement_project ap USING agreement a, project p WHERE a.id = ap.agreement_id AND p.id = ap.project_id AND p.organization_id <> a.organization_id" >/dev/null
salida=$(mutada ${B}3 '/^DO \$datos\$/,/^\$datos\$;/d'); rc=$?
espera "sin el recuento, con sólo la postulación violadora: la validación de la clave aborta (23503)" \
  "$([ $rc -ne 0 ] && echo "$salida" | grep -q 'funding_application_proyecto_misma_organizacion' && [ "$(piezas ${B}3)" = "0/0/0" ]; echo $?)"
clonar ${B}0 ${B}4 >/dev/null
salida=$(mutada ${B}4 '/^ALTER TABLE agreement_project +FORCE ROW LEVEL SECURITY;/d'); rc=$?
espera "sin reponer el FORCE de agreement_project: la postcondición aborta" "$([ $rc -ne 0 ] && echo "$salida" | grep -q '0110: postcondición: quedaron sin RLS habilitada y forzada: agreement_project'; echo $?)"

echo "════ mutaciones de forma: cada una aborta en la postcondición ════"
forma_mal() { # nombre, patrón, viejo, nuevo [, usuario]
  clonar ${B}0 ${B}5 >/dev/null
  salida=$(mutada_txt ${B}5 "$3" "$4" "${5:-vt_migrator}"); rc=$?
  espera "$1: aborta" "$([ $rc -ne 0 ] && echo "$salida" | grep -q "$2" && [ "$(piezas ${B}5)" = "0/0/0" ]; echo $?)"
}
FK="  FOREIGN KEY (project_id, organization_id) REFERENCES project (id, organization_id);"
CLAVE="0110: postcondición: funding_application_proyecto_misma_organizacion"
POL="0110: postcondición: las cuatro políticas de agreement_project"
DISP="0110: postcondición: el disparador agreement_project_proyecto_valido"
FUN="0110: postcondición: la función vt_agreement_project_proyecto_valido"
forma_mal "la clave NOT VALID" "$CLAVE" "$FK" "${FK%;} NOT VALID;"
forma_mal "la clave con ON UPDATE CASCADE" "$CLAVE" "$FK" "${FK%;} ON UPDATE CASCADE;"
# MATCH FULL rechaza las postulaciones sin proyecto (project_id NULL con
# organization_id): sobre la plantilla, que las tiene, aborta ya al validar.
forma_mal "la clave MATCH FULL (rechazaría las postulaciones sin proyecto)" "funding_application_proyecto_misma_organizacion" "$FK" "${FK%;} MATCH FULL;"
forma_mal "la política de alta sin la condición del proyecto" "$POL" \
  "  WITH CHECK (EXISTS (SELECT 1 FROM agreement a
                       WHERE a.id = agreement_id AND a.organization_id = vt_current_org())
              AND EXISTS (SELECT 1 FROM project p
                           WHERE p.id = project_id AND p.organization_id = vt_current_org()));

DROP POLICY IF EXISTS agreement_project_lo_cambia_la_duena" \
  "  WITH CHECK (EXISTS (SELECT 1 FROM agreement a
                       WHERE a.id = agreement_id AND a.organization_id = vt_current_org()));

DROP POLICY IF EXISTS agreement_project_lo_cambia_la_duena"
forma_mal "la política de alta RESTRICTIVE" "$POL" \
  "CREATE POLICY agreement_project_lo_vincula_la_duena ON agreement_project
  FOR INSERT" "CREATE POLICY agreement_project_lo_vincula_la_duena ON agreement_project
  AS RESTRICTIVE FOR INSERT"
# O-1 del CONTRA de la 0110: la política de LECTURA abierta (USING (true))
# dejaba la postcondición en 0. Ahora se compara su USING exacto.
forma_mal "O-1: la política de lectura del vínculo abierta (USING (true))" "$POL" \
  "ALTER TABLE agreement_project   FORCE ROW LEVEL SECURITY;" "ALTER TABLE agreement_project   FORCE ROW LEVEL SECURITY;
DROP POLICY agreement_project_se_lee_con_su_convenio ON agreement_project;
CREATE POLICY agreement_project_se_lee_con_su_convenio ON agreement_project FOR SELECT USING (true);"
forma_mal "el disparador sólo en INSERT" "$DISP" \
  "BEFORE INSERT OR UPDATE OF agreement_id, project_id ON agreement_project" "BEFORE INSERT ON agreement_project"
forma_mal "la función sin comparar la organización" "$FUN" \
  "     JOIN public.project p ON p.organization_id = a.organization_id" "     JOIN public.project p ON true"
forma_mal "la función SECURITY DEFINER" "$FUN" \
  "CREATE OR REPLACE FUNCTION vt_agreement_project_proyecto_valido() RETURNS trigger
LANGUAGE plpgsql AS" "CREATE OR REPLACE FUNCTION vt_agreement_project_proyecto_valido() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER AS"
forma_mal "H-1: el superusuario apaga los disparadores de funding_application (DISABLE TRIGGER ALL)" \
  "0110: postcondición: las claves de funding_application hacia project no tienen sus cuatro disparadores" \
  "ALTER TABLE agreement_project   FORCE ROW LEVEL SECURITY;" "ALTER TABLE agreement_project   FORCE ROW LEVEL SECURITY;
ALTER TABLE funding_application DISABLE TRIGGER ALL;" postgres

echo "════ el paso 0 exige lo medido ════"
clonar ${B}0 ${B}5 >/dev/null
sup ${B}5 -q -c "ALTER TABLE agreement_project DROP CONSTRAINT agreement_project_project_id_fkey" \
            -c "ALTER TABLE agreement_project ADD CONSTRAINT agreement_project_project_id_fkey FOREIGN KEY (project_id) REFERENCES project (id)" >/dev/null
salida=$(aplica ${B}5 vt_migrator "$M110"); rc=$?
espera "la clave llana del vínculo sin ON DELETE CASCADE: aborta antes de tocar nada" \
  "$([ $rc -ne 0 ] && echo "$salida" | grep -q '0110: las claves de partida' && [ "$(piezas ${B}5)" = "0/0/0" ]; echo $?)"
clonar ${B}0 ${B}5 >/dev/null
sup ${B}5 -q -c "DROP POLICY agreement_project_lo_vincula_la_duena ON agreement_project" \
            -c "CREATE POLICY agreement_project_lo_vincula_la_duena ON agreement_project FOR INSERT WITH CHECK (true)" >/dev/null
salida=$(aplica ${B}5 vt_migrator "$M110"); rc=$?
espera "la política de alta no es la de la 0084 (WITH CHECK (true)): aborta antes de tocar nada" \
  "$([ $rc -ne 0 ] && echo "$salida" | grep -q '0110: las cuatro políticas de agreement_project no son las de la 0084' && [ "$(piezas ${B}5)" = "0/0/0" ]; echo $?)"

clonar ${B}0 ${B}5 >/dev/null
sup ${B}5 -q -c "DROP POLICY agreement_project_se_lee_con_su_convenio ON agreement_project" \
            -c "CREATE POLICY agreement_project_se_lee_con_su_convenio ON agreement_project FOR SELECT USING (true)" >/dev/null
salida=$(aplica ${B}5 vt_migrator "$M110"); rc=$?
espera "O-1: la política de lectura llega abierta (USING (true)): aborta antes de tocar nada" \
  "$([ $rc -ne 0 ] && echo "$salida" | grep -q '0110: las cuatro políticas de agreement_project no son las de la 0084' && [ "$(piezas ${B}5)" = "0/0/0" ]; echo $?)"

echo "════ N-2: agreement_project de otro propietario ════"
clonar ${B}0 ${B}7 >/dev/null
sup ${B}7 -q -c "ALTER TABLE agreement_project OWNER TO postgres" >/dev/null
h0=$(huella ${B}7)
salida=$(aplica ${B}7 vt_migrator "$M110"); rc=$?
espera "0110 aborta diciendo de quién es la tabla" "$([ $rc -ne 0 ] && echo "$salida" | grep -q 'no es propietario de: agreement_project (de postgres)'; echo $?)"
espera "…y el esquema queda idéntico" "$([ "$(huella ${B}7)" = "$h0" ]; echo $?)"
salida=$(aplica ${B}7 postgres "$M110"); rc=$?
espera "…y el superusuario, a mano, sí la aplica (runbook §4.2)" "$([ $rc -eq 0 ] && [ "$(forzadas ${B}7)" = "4" ] && [ "$(piezas ${B}7)" = "1/1/2" ]; echo $?)"

echo "════ datos válidos: aplica, dos veces, sin perder filas ════"
clonar ${B}0 ${B}8 >/dev/null
antes=$(filas ${B}8)
salida=$(aplica ${B}8 vt_migrator "$M110"); r1=$?
espera "…el aviso cuenta postulaciones con proyecto y vínculos, ninguno cruzado" \
  "$(echo "$salida" | grep -qE "0110: [1-9][0-9]* postulación\(es\) con proyecto y [1-9][0-9]* vínculo\(s\) de convenio, ninguno con un proyecto de otra organización"; echo $?)"
aplica ${B}8 vt_migrator "$M110" >/dev/null || r1=1
espera "0110, y otra vez, como vt_migrator: rc 0" "$r1"
espera "no se pierde ninguna fila ($antes)" "$([ "$(filas ${B}8)" = "$antes" ]; echo $?)"
espera "las cuatro tablas forzadas" "$([ "$(forzadas ${B}8)" = "4" ]; echo $?)"
espera "una clave, un disparador y dos políticas con el proyecto" "$([ "$(piezas ${B}8)" = "1/1/2" ]; echo $?)"

echo "════ la suite sobre la cadena SIN la 0110 sale en rojo ════"
c=$(cambian ${B}0); echo "   HEAD → cambian: $c"
espera "sin la 0110 dan FALLA 18 casos: E5-E7, P.limite (2) y Q (13)" \
  "$([ "$(echo "$c" | wc -w)" = "18" ] && echo "$c" | grep -q '377-P.limite-convenio' && echo "$c" | grep -q '377-Q.convenio-politica ' && echo "$c" | grep -q '377-Q.super-proyecto-con-postulacion'; echo $?)"

echo "════ mutaciones de control de la suite ════"
base_v=$(veredictos ${B}8 | sort)
espera "sin mutar, la suite da todo PASA ($(echo "$base_v" | grep -c '^PASA') de $TOTAL)" \
  "$([ "$(echo "$base_v" | grep -c '^PASA')" = "$TOTAL" ] && ! echo "$base_v" | grep -q '^FALLA'; echo $?)"
mutacion() { # nombre, esperado, preparación…
  local nombre="$1" esperado="$2"; shift 2
  clonar ${B}8 ${B}m >/dev/null
  "$@"
  local c; c=$(cambian ${B}m); echo "   $nombre → cambian: ${c:-(ninguno)}"
  espera "$nombre cambia exactamente: $esperado" "$([ "$c" = "$esperado" ]; echo $?)"
}
mutacion mF "377-E5 377-P.limite-postulacion 377-Q.postulacion-update 377-Q.postulacion-mixta 377-Q.postulacion-admisibilidad 377-Q.mig-postulacion 377-Q.super-postulacion-org 377-Q.super-proyecto-con-postulacion " \
  sup ${B}m -q -c "ALTER TABLE funding_application DROP CONSTRAINT funding_application_proyecto_misma_organizacion"
mutacion mT "377-E7 377-P.limite-convenio 377-Q.convenio-mixto 377-Q.convenio-plataforma 377-Q.mig-convenio 377-Q.super-convenio 377-Q.super-convenio-cambia " \
  sup ${B}m -q -c "DROP TRIGGER agreement_project_proyecto_valido ON agreement_project"
mutacion mW "377-E6 377-Q.convenio-politica 377-Q.convenio-politica-cambio " \
  sup ${B}m -q -v ON_ERROR_STOP=1 -c "$POL084"
# mO: para la aplicación y el propietario con inquilino, el proyecto ajeno ya
# es invisible y el disparador no lo encuentra aunque no compare la
# organización; sólo el superusuario, que lo ve todo, depende de la comparación.
mutacion mO "377-Q.super-convenio 377-Q.super-convenio-cambia " \
  sup ${B}m -q -c "$(sed -n '/^CREATE OR REPLACE FUNCTION vt_agreement_project_proyecto_valido/,/^\$\$;/p' "$M110" | sed 's/JOIN public.project p ON p.organization_id = a.organization_id/JOIN public.project p ON true/')"

for b in 0 1 2 3 4 5 7 8 m; do borrar ${B}$b; done
echo "prueba de la 0110: $fallan fallan | $pasan pasan"
[ "$fallan" -eq 0 ]
