#!/usr/bin/env bash
# Prueba de la migración SELLADA 0109 (#377; H-375-1 del constructor de #375)
# sobre la cadena actual (94 migraciones, hasta la 0108) — 15-10-2026.
# Vive junto a las de #335 porque usa su `lib.sh` y su patrón.
#
# Lo que una migración «que aplicó sin error» no dice:
#   H-1   con un hito, un entregable Y un riesgo que ya son de OTRA organización
#         que su proyecto, el paso ABORTA, los NOMBRA a los tres (sólo
#         identificadores: el título, la descripción y la mitigación pueden
#         llevar datos personales y no salen) y deja el esquema exactamente como
#         estaba (huella del volcado), con las cuatro tablas forzadas y las
#         filas en su sitio;
#   N-2   con una tabla a nombre de otro propietario, aborta diciendo de quién;
#   y que sobre datos válidos aplica, dos veces, sin perder filas.
# Mutaciones de control de la MIGRACIÓN (qué pieza sostiene qué):
#   sin el `NO FORCE` de milestone o de project → el cable trampa da error (no
#     cero filas);
#   sin el recuento → la validación de la clave lo frena igual (por eso la
#     clave va validando y con las tablas sin forzar), sin nombrar las filas;
#   sin reponer el FORCE de project_risk → la postcondición aborta;
#   de forma (valores exactos, sin LIKE): la clave NOT VALID, con ON UPDATE
#     CASCADE, con ON DELETE CASCADE, MATCH FULL; la única sobre otras columnas;
#     la clave llana de partida retirada (se pierde el borrado en cascada) →
#     cada una aborta;
#   los disparadores de integridad referencial de milestone apagados por el
#     superusuario (H-1 del CONTRA) → aborta por `tgenabled`;
#   la clave atada a OTRO índice único con las mismas columnas, creado antes →
#     aborta por `conindid`; y el control: sin la condición `conindid` esa
#     misma mutación ENTRA;
#   una clave llana de partida cambiada, o una columna de la clave sin NOT
#     NULL, antes de aplicar → el paso 0 aborta.
# Mutaciones de control de la SUITE db/tests/m05-el-hijo-es-de-su-proyecto.sql:
#   mH   sin la clave compuesta del hito;
#   mR   sin la clave compuesta del riesgo;
#   mK   la clave del entregable con ON UPDATE CASCADE;
#   mP   una política que deja a todos LEER los proyectos: la precondición
#        aborta la suite.
#
# uso: prueba-0109.sh <plantilla>
#   <plantilla>: base vt_335_* con las migraciones hasta la 0108 y las semillas
#   de desarrollo, p. ej. `CREATE DATABASE vt_335_h0 TEMPLATE vt_ci_modulos`.
#   Si la plantilla ya trae la 0109 (`vt_ci_modulos` la trae: la puerta la
#   construye con todas), se revierte en la COPIA ${B}0, nunca en la plantilla:
#   las cuatro sentencias de «CÓMO SE REVIERTE» de su cabecera, y se borra su
#   recibo. Si después de revertir queda alguna pieza, se niega (exit 2).
#   Sólo escribe en bases vt_335_w*, que crea y borra.
set -uo pipefail
. "${LIB_335:-$(dirname "${BASH_SOURCE[0]}")/lib.sh}"
# lib.sh calcula la raíz con tres «..» (la carpeta vivía fuera del árbol): aquí son cuatro.
REPO="${REPO_335:-$(cd "$F2/../../../.." && pwd)}"
PLANTILLA="${1:?uso: prueba-0109.sh <plantilla vt_335_*>}"; solo335 "$PLANTILLA"
M109=$(ls "$REPO"/db/migrations/0109_*.sql)
# La 0110 (#377, I-28) cuelga de la única de la 0109: si la plantilla la trae,
# se revierte antes; y la suite, que mide las dos, corre sus mutaciones con la
# 0110 aplicada encima.
M110=$(ls "$REPO"/db/migrations/0110_*.sql 2>/dev/null || true)
SUITE="$REPO/db/tests/m05-el-hijo-es-de-su-proyecto.sql"
B=vt_335_w
TABLAS="'project','milestone','deliverable','project_risk'"
pasan=0; fallan=0
si()  { pasan=$((pasan+1));  echo "   PASA  $1"; }
no()  { fallan=$((fallan+1)); echo "   FALLA $1"; }
espera() { if [ "$2" = "0" ]; then si "$1"; else no "$1"; fi; }
huella() { docker exec -i "$CONT" pg_dump -U postgres -s -d "$1" | grep -vE '^\\(un)?restrict ' | sha256sum | cut -c1-16; }
aplica() { solo335 "$1"; docker exec -i "$CONT" psql -U "$2" -d "$1" -X -q -v ON_ERROR_STOP=1 -f - < "$3" 2>&1; }
uno() { sup "$1" -tAc "$2" | tr -d '[:space:]'; }
forzadas() { uno "$1" "SELECT count(*) FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relname IN ($TABLAS) AND relrowsecurity AND relforcerowsecurity"; }
piezas() { uno "$1" "SELECT count(*) FROM pg_constraint WHERE conname IN ('project_id_org_unica', 'milestone_misma_organizacion_que_su_proyecto', 'deliverable_misma_organizacion_que_su_proyecto', 'project_risk_misma_organizacion_que_su_proyecto')"; }
filas() { uno "$1" "SELECT (SELECT count(*) FROM project)||'/'||(SELECT count(*) FROM milestone)||'/'||(SELECT count(*) FROM deliverable)||'/'||(SELECT count(*) FROM project_risk)"; }
cruzados() { uno "$1" "SELECT (SELECT count(*) FROM milestone h JOIN project p ON p.id = h.project_id WHERE p.organization_id <> h.organization_id)
  + (SELECT count(*) FROM deliverable d JOIN project p ON p.id = d.project_id WHERE p.organization_id <> d.organization_id)
  + (SELECT count(*) FROM project_risk r JOIN project p ON p.id = r.project_id WHERE p.organization_id <> r.organization_id)"; }
como_mig() { docker exec -i "$CONT" psql -U vt_migrator -d "$1" -X -tAc "$2" | tr -d '[:space:]'; }
veredictos() { sup "$1" -f - < "$SUITE" 2>/dev/null | grep -oE '^ (PASA|FALLA) +377-[^ ]+' | sed 's/^ //; s/  */ /'; }
# Una suite que aborta no imprime FALLA: si salen menos veredictos de los
# declarados, se dice «ABORTA(n)» en vez de una lista vacía (falso verde).
cambian() { local v; v=$(veredictos "$1"); if [ "$(echo "$v" | grep -c .)" -lt "$TOTAL" ]; then echo "ABORTA($(echo "$v" | grep -c .)) "; else echo "$v" | grep '^FALLA' | awk '{print $2}' | tr '\n' ' '; fi; }
TOTAL=$(grep -oE '^-- juez: al menos [0-9]+ PASA' "$SUITE" | grep -oE '[0-9]+')
reemplaza() { python3 -c 'import sys; s=open(sys.argv[1],encoding="utf8").read(); a,b=sys.argv[2],sys.argv[3]; assert s.count(a)==1, ("no aparece una vez", a); sys.stdout.write(s.replace(a,b))' "$M109" "$1" "$2"; }
mutada_txt() { reemplaza "$2" "$3" | docker exec -i "$CONT" psql -U vt_migrator -d "$1" -X -q -v ON_ERROR_STOP=1 -f - 2>&1; }
mutada() { sed -E "$2" "$M109" | docker exec -i "$CONT" psql -U vt_migrator -d "$1" -X -q -v ON_ERROR_STOP=1 -f - 2>&1; }

NOMBRE_PERSONAL='Informe-de-Juana-Perez-RUT-11111111-1'

# Plantilla con hitos, entregables y riesgos VÁLIDOS en cantidad: sobre dos
# filas el recuento no distingue «miró y está limpio» de «no miró».
clonar "$PLANTILLA" ${B}0 >/dev/null
# Si la plantilla ya trae la 0110, se revierte primero (cabecera de la 0110).
if [ "$(uno ${B}0 "SELECT count(*) FROM pg_constraint WHERE conname = 'funding_application_proyecto_misma_organizacion'")" != "0" ]; then
  echo "la plantilla $PLANTILLA trae la 0110: se revierte en la copia ${B}0"
  sup ${B}0 -q -v ON_ERROR_STOP=1 <<'SQL' >/dev/null || exit 1
BEGIN;
DROP TRIGGER IF EXISTS agreement_project_proyecto_valido ON agreement_project;
DROP FUNCTION IF EXISTS vt_agreement_project_proyecto_valido();
ALTER TABLE funding_application DROP CONSTRAINT IF EXISTS funding_application_proyecto_misma_organizacion;
DROP POLICY IF EXISTS agreement_project_lo_vincula_la_duena ON agreement_project;
CREATE POLICY agreement_project_lo_vincula_la_duena ON agreement_project FOR INSERT
  WITH CHECK (EXISTS (SELECT 1 FROM agreement a WHERE a.id = agreement_id AND a.organization_id = vt_current_org()));
DROP POLICY IF EXISTS agreement_project_lo_cambia_la_duena ON agreement_project;
CREATE POLICY agreement_project_lo_cambia_la_duena ON agreement_project FOR UPDATE
  USING      (EXISTS (SELECT 1 FROM agreement a WHERE a.id = agreement_id AND a.organization_id = vt_current_org()))
  WITH CHECK (EXISTS (SELECT 1 FROM agreement a WHERE a.id = agreement_id AND a.organization_id = vt_current_org()));
DELETE FROM schema_migration WHERE nombre LIKE '0110\_%';
COMMIT;
SQL
fi
# Si la plantilla ya trae la 0109, se revierte en la copia (cabecera de la 0109).
if [ "$(piezas ${B}0)" != "0" ]; then
  echo "la plantilla $PLANTILLA trae la 0109 ($(piezas ${B}0) piezas): se revierte en la copia ${B}0"
  sup ${B}0 -q -v ON_ERROR_STOP=1 \
    -c "ALTER TABLE milestone    DROP CONSTRAINT IF EXISTS milestone_misma_organizacion_que_su_proyecto" \
    -c "ALTER TABLE deliverable  DROP CONSTRAINT IF EXISTS deliverable_misma_organizacion_que_su_proyecto" \
    -c "ALTER TABLE project_risk DROP CONSTRAINT IF EXISTS project_risk_misma_organizacion_que_su_proyecto" \
    -c "ALTER TABLE project      DROP CONSTRAINT IF EXISTS project_id_org_unica" \
    -c "DELETE FROM schema_migration WHERE nombre LIKE '0109\_%'" >/dev/null || exit 1
fi
[ "$(piezas ${B}0)" = "0" ] && [ "$(uno ${B}0 "SELECT count(*) FROM schema_migration WHERE nombre LIKE '0109\_%'")" = "0" ] \
  || { echo "✗ la copia ${B}0 sigue con piezas o recibo de la 0109 tras revertir"; borrar ${B}0; exit 2; }
sup ${B}0 -q -v ON_ERROR_STOP=1 <<'SQL' || exit 1
CREATE TEMP TABLE yo AS SELECT id FROM vt_identity ORDER BY id LIMIT 1;
INSERT INTO project (organization_id, created_by, title)
  SELECT o.id, (SELECT id FROM yo), 'Ensayo 0109 · ' || g FROM organization o, generate_series(1, 3) g WHERE o.kind = 'empresa';
INSERT INTO milestone (project_id, organization_id, title, planned_on)
  SELECT p.id, p.organization_id, 'Hito ' || g, CURRENT_DATE + g FROM project p, generate_series(1, 2) g WHERE p.title LIKE 'Ensayo 0109 · %';
INSERT INTO deliverable (project_id, organization_id, title)
  SELECT p.id, p.organization_id, 'Entregable ' || g FROM project p, generate_series(1, 2) g WHERE p.title LIKE 'Ensayo 0109 · %';
INSERT INTO project_risk (project_id, organization_id, description, likelihood, impact)
  SELECT p.id, p.organization_id, 'Riesgo ' || g, 'media', 'alto' FROM project p, generate_series(1, 2) g WHERE p.title LIKE 'Ensayo 0109 · %';
SQL
echo "plantilla ${B}0: proyectos/hitos/entregables/riesgos = $(filas ${B}0); $(uno ${B}0 'SELECT count(*) FROM schema_migration') recibos"

echo "════ 0109 con un hito, un entregable Y un riesgo de otra organización que su proyecto (H-1, I-25) ════"
clonar ${B}0 ${B}1 >/dev/null
sup ${B}1 -q -v ON_ERROR_STOP=1 <<SQL || exit 1
-- El más antiguo de cada tipo pasa a la organización de OTRO proyecto de ensayo, sin moverse de proyecto.
CREATE TEMP TABLE otra AS
  SELECT p.organization_id AS org FROM project p WHERE p.title LIKE 'Ensayo 0109 · %' ORDER BY p.organization_id DESC LIMIT 1;
UPDATE milestone SET organization_id = (SELECT org FROM otra), title = '$NOMBRE_PERSONAL'
 WHERE id = (SELECT h.id FROM milestone h JOIN project p ON p.id = h.project_id
              WHERE p.title LIKE 'Ensayo 0109 · %' AND p.organization_id <> (SELECT org FROM otra) ORDER BY h.id LIMIT 1);
UPDATE deliverable SET organization_id = (SELECT org FROM otra), title = '$NOMBRE_PERSONAL', description = '$NOMBRE_PERSONAL'
 WHERE id = (SELECT d.id FROM deliverable d JOIN project p ON p.id = d.project_id
              WHERE p.title LIKE 'Ensayo 0109 · %' AND p.organization_id <> (SELECT org FROM otra) ORDER BY d.id LIMIT 1);
UPDATE project_risk SET organization_id = (SELECT org FROM otra), description = '$NOMBRE_PERSONAL', mitigation = '$NOMBRE_PERSONAL'
 WHERE id = (SELECT r.id FROM project_risk r JOIN project p ON p.id = r.project_id
              WHERE p.title LIKE 'Ensayo 0109 · %' AND p.organization_id <> (SELECT org FROM otra) ORDER BY r.id LIMIT 1);
SQL
VH=$(uno ${B}1 "SELECT h.id FROM milestone h JOIN project p ON p.id = h.project_id WHERE p.organization_id <> h.organization_id")
VD=$(uno ${B}1 "SELECT d.id FROM deliverable d JOIN project p ON p.id = d.project_id WHERE p.organization_id <> d.organization_id")
VR=$(uno ${B}1 "SELECT r.id FROM project_risk r JOIN project p ON p.id = r.project_id WHERE p.organization_id <> r.organization_id")
espera "la siembra dejó exactamente un hito, un entregable y un riesgo violadores" \
  "$([ ${#VH} -eq 36 ] && [ ${#VD} -eq 36 ] && [ ${#VR} -eq 36 ] && [ "$(cruzados ${B}1)" = "3" ]; echo $?)"
espera "control: vt_migrator sin inquilino ve 0 hitos (la RLS forzada lo ciega)" \
  "$([ "$(como_mig ${B}1 'SELECT count(*) FROM milestone')" = "0" ]; echo $?)"
h0=$(huella ${B}1); antes=$(filas ${B}1)
salida=$(aplica ${B}1 vt_migrator "$M109"); rc=$?
echo "$salida" | grep -E "ERROR|DETAIL" | sed 's/^/      │ /' | cut -c1-700
espera "0109 aborta (rc ≠ 0)" "$([ $rc -ne 0 ]; echo $?)"
espera "…con el mensaje de la 0109: 1 hito, 1 entregable y 1 riesgo" \
  "$(echo "$salida" | grep -q '0109: 1 hito(s), 1 entregable(s) y 1 riesgo(s) son de otra organización que su proyecto'; echo $?)"
espera "…y el DETAIL nombra los tres por identificador" \
  "$(echo "$salida" | grep -qE "hito $VH \(organización [0-9a-f-]+\) → proyecto [0-9a-f-]+ \(organización [0-9a-f-]+\)" \
     && echo "$salida" | grep -qE "entregable $VD \(organización [0-9a-f-]+\) → proyecto" \
     && echo "$salida" | grep -qE "riesgo $VR \(organización [0-9a-f-]+\) → proyecto"; echo $?)"
espera "…y NO saca el título, la descripción ni la mitigación (pueden llevar datos personales)" "$(echo "$salida" | grep -q 'Juana'; [ $? -ne 0 ]; echo $?)"
espera "el esquema queda idéntico (huella del volcado)" "$([ "$(huella ${B}1)" = "$h0" ]; echo $?)"
espera "las cuatro tablas siguen forzadas" "$([ "$(forzadas ${B}1)" = "4" ]; echo $?)"
espera "las violadoras siguen ahí (no se corrigen ni se borran): $antes" "$([ "$(filas ${B}1)" = "$antes" ] && [ "$(cruzados ${B}1)" = "3" ]; echo $?)"

echo "════ mutaciones de la migración, sobre la base con las violadoras ════"
clonar ${B}1 ${B}2 >/dev/null
salida=$(mutada ${B}2 '/^ALTER TABLE milestone +NO FORCE ROW LEVEL SECURITY;/d'); rc=$?
espera "sin el NO FORCE de milestone: el cable trampa da error (no cero filas)" "$([ $rc -ne 0 ] && echo "$salida" | grep -q 'row-level security'; echo $?)"
clonar ${B}1 ${B}2 >/dev/null
salida=$(mutada ${B}2 '/^ALTER TABLE project +NO FORCE ROW LEVEL SECURITY;/d'); rc=$?
espera "sin el NO FORCE de project: el cable trampa da error (no cero filas)" "$([ $rc -ne 0 ] && echo "$salida" | grep -q 'row-level security'; echo $?)"
clonar ${B}1 ${B}3 >/dev/null
salida=$(mutada ${B}3 '/^DO \$datos\$/,/^\$datos\$;/d'); rc=$?
espera "sin el recuento: la validación de la clave compuesta aborta igual (23503), sin nombrar las filas" \
  "$([ $rc -ne 0 ] && echo "$salida" | grep -qE '_misma_organizacion_que_su_proyecto' && ! echo "$salida" | grep -q '0109: 1 hito' && [ "$(piezas ${B}3)" = "0" ]; echo $?)"
clonar ${B}0 ${B}4 >/dev/null
salida=$(mutada ${B}4 '/^ALTER TABLE project_risk +FORCE ROW LEVEL SECURITY;/d'); rc=$?
espera "sin reponer el FORCE de project_risk: la postcondición aborta" "$([ $rc -ne 0 ] && echo "$salida" | grep -q '0109: postcondición: quedaron sin RLS habilitada y forzada: project_risk'; echo $?)"
espera "…y project_risk sigue forzada" "$([ "$(forzadas ${B}4)" = "4" ]; echo $?)"

echo "════ mutaciones de forma: cada una aborta en la postcondición (valores exactos, sin LIKE) ════"
forma_mal() { # nombre, patrón del mensaje, viejo, nuevo
  clonar ${B}0 ${B}5 >/dev/null
  salida=$(mutada_txt ${B}5 "$3" "$4"); rc=$?
  espera "$1: aborta" "$([ $rc -ne 0 ] && echo "$salida" | grep -q "$2" && [ "$(piezas ${B}5)" = "0" ]; echo $?)"
}
FKH="ALTER TABLE milestone ADD CONSTRAINT milestone_misma_organizacion_que_su_proyecto
  FOREIGN KEY (project_id, organization_id) REFERENCES project (id, organization_id);"
FKD="ALTER TABLE deliverable ADD CONSTRAINT deliverable_misma_organizacion_que_su_proyecto
  FOREIGN KEY (project_id, organization_id) REFERENCES project (id, organization_id);"
FKR="ALTER TABLE project_risk ADD CONSTRAINT project_risk_misma_organizacion_que_su_proyecto
  FOREIGN KEY (project_id, organization_id) REFERENCES project (id, organization_id);"
forma_mal "la clave del hito NOT VALID" "0109: postcondición: milestone_misma_organizacion_que_su_proyecto" "$FKH" "${FKH%;} NOT VALID;"
forma_mal "la clave del entregable con ON UPDATE CASCADE" "0109: postcondición: deliverable_misma_organizacion_que_su_proyecto" "$FKD" "${FKD%;} ON UPDATE CASCADE;"
forma_mal "la clave del riesgo con ON DELETE CASCADE" "0109: postcondición: project_risk_misma_organizacion_que_su_proyecto" "$FKR" "${FKR%;} ON DELETE CASCADE;"
forma_mal "la clave del hito MATCH FULL" "0109: postcondición: milestone_misma_organizacion_que_su_proyecto" "$FKH" "${FKH%;} MATCH FULL;"
forma_mal "la única sobre (organization_id, id)" "0109: postcondición: la clave única project_id_org_unica" \
  "ALTER TABLE project ADD CONSTRAINT project_id_org_unica UNIQUE (id, organization_id);" "ALTER TABLE project ADD CONSTRAINT project_id_org_unica UNIQUE (organization_id, id);
ALTER TABLE project ADD CONSTRAINT project_id_org_otra UNIQUE (id, organization_id);"
forma_mal "sin la clave llana del entregable (se pierde la cascada)" "0109: postcondición: la clave llana deliverable_project_id_fkey" \
  "$FKD" "$FKD
ALTER TABLE deliverable DROP CONSTRAINT deliverable_project_id_fkey;"
# Otro índice único sobre las mismas columnas, creado ANTES: la clave se ata
# a él (el motor toma el primero que sirve) y `pg_get_constraintdef` no lo
# distingue. Sólo `conindid` lo ve.
OTRO="CREATE UNIQUE INDEX project_id_org_otro ON project (id, organization_id);
ALTER TABLE project ADD CONSTRAINT project_id_org_unica UNIQUE (id, organization_id);"
forma_mal "las claves atadas a OTRO índice único (mismas columnas, creado antes): por conindid" \
  "0109: postcondición: milestone_misma_organizacion_que_su_proyecto" \
  "ALTER TABLE project ADD CONSTRAINT project_id_org_unica UNIQUE (id, organization_id);" "$OTRO"
clonar ${B}0 ${B}5 >/dev/null
salida=$(reemplaza "ALTER TABLE project ADD CONSTRAINT project_id_org_unica UNIQUE (id, organization_id);" "$OTRO" \
  | python3 -c 'import sys,re; s=sys.stdin.read(); a="                      AND k.conindid = (SELECT u.conindid FROM pg_constraint u\n                                         WHERE u.conrelid = '"'"'public.project'"'"'::regclass\n                                           AND u.conname = '"'"'project_id_org_unica'"'"')\n"; assert s.count(a)==1; sys.stdout.write(s.replace(a,""))' \
  | docker exec -i "$CONT" psql -U vt_migrator -d ${B}5 -X -q -v ON_ERROR_STOP=1 -f - 2>&1); rc=$?
espera "control: la misma mutación SIN la condición conindid ENTRA (por eso está)" \
  "$([ $rc -eq 0 ] && [ "$(uno ${B}5 "SELECT count(DISTINCT conindid::regclass) FROM pg_constraint WHERE conname LIKE '%\_misma\_organizacion\_que\_su\_proyecto' AND conindid = 'project_id_org_otro'::regclass")" = "1" ]; echo $?)"

# H-1 del CONTRA: los disparadores de integridad referencial apagados (sólo
# superusuario: al propietario el motor no le deja). La clave sigue en el
# catálogo, validada, y no mira nada: la postcondición mira `tgenabled`.
clonar ${B}0 ${B}5 >/dev/null
salida=$(sed 's/^ALTER TABLE project_risk FORCE ROW LEVEL SECURITY;$/&\nALTER TABLE milestone DISABLE TRIGGER ALL;/' "$M109" \
  | docker exec -i "$CONT" psql -U postgres -d ${B}5 -X -q -v ON_ERROR_STOP=1 -f - 2>&1); rc=$?
espera "H-1: el superusuario apaga los disparadores de milestone (DISABLE TRIGGER ALL): aborta" \
  "$([ $rc -ne 0 ] && echo "$salida" | grep -q '0109: postcondición: las claves de milestone hacia project no tienen sus cuatro disparadores' && [ "$(piezas ${B}5)" = "0" ] \
     && [ "$(uno ${B}5 "SELECT count(*) FROM pg_trigger WHERE tgrelid = 'public.milestone'::regclass AND tgenabled <> 'O'")" = "0" ]; echo $?)"

echo "════ el paso 0 exige las claves de partida y las columnas medidas ════"
clonar ${B}0 ${B}5 >/dev/null
sup ${B}5 -q -c "ALTER TABLE project_risk DROP CONSTRAINT project_risk_project_id_fkey" \
            -c "ALTER TABLE project_risk ADD CONSTRAINT project_risk_project_id_fkey FOREIGN KEY (project_id) REFERENCES project (id)" >/dev/null
salida=$(aplica ${B}5 vt_migrator "$M109"); rc=$?
espera "la clave llana del riesgo sin ON DELETE CASCADE: aborta antes de tocar nada" \
  "$([ $rc -ne 0 ] && echo "$salida" | grep -q '0109: las claves de partida' && [ "$(piezas ${B}5)" = "0" ]; echo $?)"
clonar ${B}0 ${B}5 >/dev/null
sup ${B}5 -q -c "ALTER TABLE deliverable ALTER COLUMN organization_id DROP NOT NULL" >/dev/null
salida=$(aplica ${B}5 vt_migrator "$M109"); rc=$?
espera "deliverable.organization_id sin NOT NULL (la clave MATCH SIMPLE no miraría): aborta antes de tocar nada" \
  "$([ $rc -ne 0 ] && echo "$salida" | grep -q '0109: las columnas de la clave no son las medidas' && echo "$salida" | grep -q 'deliverable.organization_id' && [ "$(piezas ${B}5)" = "0" ]; echo $?)"

echo "════ N-2: project_risk de otro propietario ════"
clonar ${B}0 ${B}7 >/dev/null
sup ${B}7 -q -c "ALTER TABLE project_risk OWNER TO postgres" >/dev/null
h0=$(huella ${B}7)
salida=$(aplica ${B}7 vt_migrator "$M109"); rc=$?
espera "0109 aborta diciendo de quién es la tabla" "$([ $rc -ne 0 ] && echo "$salida" | grep -q 'no es propietario de: project_risk (de postgres)'; echo $?)"
espera "…y el esquema queda idéntico" "$([ "$(huella ${B}7)" = "$h0" ]; echo $?)"
salida=$(aplica ${B}7 postgres "$M109"); rc=$?
espera "…y el superusuario, a mano, sí la aplica (runbook §4.2)" "$([ $rc -eq 0 ] && [ "$(forzadas ${B}7)" = "4" ] && [ "$(piezas ${B}7)" = "4" ]; echo $?)"

echo "════ datos válidos: aplica, dos veces, sin perder filas ════"
clonar ${B}0 ${B}8 >/dev/null
antes=$(filas ${B}8)
salida=$(aplica ${B}8 vt_migrator "$M109"); r1=$?
espera "…el aviso cuenta los hijos, ninguno cruzado" "$(echo "$salida" | grep -qE "0109: [1-9][0-9]* hito\(s\), entregable\(s\) y riesgo\(s\) en total, ninguno de otra organización que su proyecto"; echo $?)"
aplica ${B}8 vt_migrator "$M109" >/dev/null || r1=1
espera "0109, y otra vez, como vt_migrator: rc 0" "$r1"
espera "no se pierde ninguna fila ($antes)" "$([ "$(filas ${B}8)" = "$antes" ]; echo $?)"
espera "las cuatro tablas forzadas" "$([ "$(forzadas ${B}8)" = "4" ]; echo $?)"
espera "una única y tres claves compuestas" "$([ "$(piezas ${B}8)" = "4" ]; echo $?)"
espera "control: vt_migrator sin inquilino vuelve a ver 0 hitos" "$([ "$(como_mig ${B}8 'SELECT count(*) FROM milestone')" = "0" ]; echo $?)"
espera "borrar un proyecto de ensayo (superusuario) sigue borrando sus hijos: la cascada de la clave llana" \
  "$(sup ${B}8 -q -v ON_ERROR_STOP=1 -c "BEGIN; DELETE FROM project WHERE title = 'Ensayo 0109 · 1'; ROLLBACK;" >/dev/null 2>&1; echo $?)"

echo "════ la suite sobre la cadena SIN la 0109 (ni la 0110) sale en rojo ════"
c=$(cambian ${B}0); echo "   HEAD → cambian: $c"
espera "sin la 0109 ni la 0110 dan FALLA 52 casos: los 35 de la 0109 (E1, E2 (3), X (12), S (7), P (12)) y los 17 de la 0110" \
  "$([ "$(echo "$c" | wc -w)" = "52" ] && echo "$c" | grep -q '377-X.entregable-alta' && echo "$c" | grep -q '377-S.plataforma' && echo "$c" | grep -q '377-P.super-proyecto-con-riesgo'; echo $?)"

echo "════ mutaciones de control de la suite ════"
[ -n "$M110" ] && { aplica ${B}8 vt_migrator "$M110" >/dev/null || echo "✗ la 0110 no aplicó sobre ${B}8"; }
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
mutacion mH "377-E2.milestone 377-X.hito-alta 377-X.hito-update 377-X.hito-on-conflict 377-X.hito-mixto 377-S.E-hito 377-P.mig-hito 377-P.super-hito 377-P.super-hito-org 377-P.super-proyecto-con-hito " \
  sup ${B}m -q -c "ALTER TABLE milestone DROP CONSTRAINT milestone_misma_organizacion_que_su_proyecto"
mutacion mR "377-E2.project_risk 377-X.riesgo-alta 377-X.riesgo-update 377-X.riesgo-on-conflict 377-X.riesgo-mixto 377-S.E-riesgo 377-P.mig-riesgo 377-P.super-riesgo 377-P.super-riesgo-org 377-P.super-proyecto-con-riesgo " \
  sup ${B}m -q -c "ALTER TABLE project_risk DROP CONSTRAINT project_risk_misma_organizacion_que_su_proyecto"
mutacion mK "377-E2.deliverable 377-P.super-proyecto-con-entregable " \
  sup ${B}m -q -c "ALTER TABLE deliverable DROP CONSTRAINT deliverable_misma_organizacion_que_su_proyecto" \
    -c "ALTER TABLE deliverable ADD CONSTRAINT deliverable_misma_organizacion_que_su_proyecto FOREIGN KEY (project_id, organization_id) REFERENCES project (id, organization_id) ON UPDATE CASCADE"
clonar ${B}8 ${B}m >/dev/null
# mP: todos leen todos los proyectos. C «ve» el de A y la suite no mediría lo que dice.
sup ${B}m -q -c "CREATE POLICY mutacion_todos_leen ON project FOR SELECT USING (true)" >/dev/null
salida=$(docker exec -i "$CONT" psql -U postgres -d ${B}m -X -f - < "$SUITE" 2>&1); rc=$?
espera "mP (todos leen los proyectos): la precondición ABORTA la suite (rc ≠ 0) antes de los casos" \
  "$([ $rc -ne 0 ] && echo "$salida" | grep -q 'precondición' && ! echo "$salida" | grep -q '377-A.hito-alta'; echo $?)"

for b in 0 1 2 3 4 5 7 8 m; do borrar ${B}$b; done
echo "prueba de la 0109: $fallan fallan | $pasan pasan"
[ "$fallan" -eq 0 ]
