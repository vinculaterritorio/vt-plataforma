#!/usr/bin/env bash
# Prueba de la migración SELLADA 0108 (#375; el sentido inverso de la 0107)
# sobre la cadena actual (93 migraciones, hasta la 0107) — 15-10-2026.
# Vive junto a las de #335 porque usa su `lib.sh` y su patrón.
#
# Lo que una migración «que aplicó sin error» no dice:
#   H-1   con un entregable Y un ítem de postulación que ya apuntan a un
#         documento de OTRA organización, el paso ABORTA, los NOMBRA a los dos
#         (sólo identificadores: el título, la etiqueta y el nombre del fichero
#         pueden llevar datos personales y no salen) y deja el esquema
#         exactamente como estaba (huella del volcado), con las cuatro tablas
#         forzadas y las filas en su sitio;
#   N-2   con una tabla a nombre de otro propietario, aborta diciendo de quién;
#   y que sobre datos válidos aplica, dos veces, sin perder filas.
# Mutaciones de control de la MIGRACIÓN (qué pieza sostiene qué):
#   sin el `NO FORCE` de deliverable o de funding_application → el cable trampa
#     da error (no cero filas);
#   sin el recuento, con sólo el ítem violador → ENTRA (el disparador sólo mira
#     lo que se escribe después): el recuento es lo único que lo ve; y con sólo
#     el entregable violador, la validación de la clave lo frena igual (por eso
#     la clave va validando y con las tablas sin forzar);
#   sin reponer el FORCE de deliverable → la postcondición aborta;
#   de forma (valores exactos, sin LIKE): la clave NOT VALID, con ON UPDATE
#     CASCADE o con ON DELETE CASCADE, la única sobre otras columnas; el WHEN
#     cambiado, UPDATE OF sin application_id, sólo INSERT; la función sin
#     comparar la organización, con rama de escape por alcance, con el texto
#     exigido sólo en un comentario, SECURITY DEFINER → cada una aborta;
#   el disparador atado a una función con el mismo cuerpo en OTRO esquema,
#     delante en el search_path → aborta por `tgfoid`; y el control: sin la
#     condición `tgfoid` esa misma mutación ENTRA;
#   la clave llana de partida cambiada antes de aplicar → el paso 0 aborta.
# Mutaciones de control de la SUITE db/tests/m05-el-documento-apuntado-es-de-quien-apunta.sql:
#   mO   la función no compara la organización;
#   mA   rama del alcance (cualquier alcance declarado abre);
#   mI   el disparador sólo en INSERT;
#   mU   UPDATE OF sin application_id;
#   mD   la función es SECURITY DEFINER;
#   mF   sin la clave compuesta del entregable;
#   mK   la clave compuesta con ON UPDATE CASCADE;
#   mP   el desafío d3 sin enviar: la precondición aborta la suite.
#
# uso: prueba-0108.sh <plantilla>
#   <plantilla>: base vt_335_* con las 93 migraciones (hasta la 0107) y las
#   semillas de desarrollo, p. ej. `CREATE DATABASE vt_335_h0 TEMPLATE vt_ci_modulos`.
#   Si la plantilla ya trae la 0108 (`vt_ci_modulos` la trae: la puerta la
#   construye con todas), se revierte en la COPIA ${B}0, nunca en la plantilla:
#   las cuatro sentencias de «CÓMO SE REVIERTE» de su cabecera, y se borra su
#   recibo. Si después de revertir queda alguna pieza, se niega (exit 2).
#   Sólo escribe en bases vt_335_u*, que crea y borra.
#   Desde la 0109 (#377) la suite espera la 0109 en la plantilla (su caso
#   375-P.limite-proyecto pasó a RECHAZA): una plantilla sin ella da ese caso en
#   FALLA en las dos corridas y cambia las cuentas de abajo.
set -uo pipefail
. "${LIB_335:-$(dirname "${BASH_SOURCE[0]}")/lib.sh}"
# lib.sh calcula la raíz con tres «..» (la carpeta vivía fuera del árbol): aquí son cuatro.
REPO="${REPO_335:-$(cd "$F2/../../../.." && pwd)}"
PLANTILLA="${1:?uso: prueba-0108.sh <plantilla vt_335_*>}"; solo335 "$PLANTILLA"
M108=$(ls "$REPO"/db/migrations/0108_*.sql)
SUITE="$REPO/db/tests/m05-el-documento-apuntado-es-de-quien-apunta.sql"
B=vt_335_u
TABLAS="'file_asset','deliverable','funding_application','funding_application_item'"
pasan=0; fallan=0
si()  { pasan=$((pasan+1));  echo "   PASA  $1"; }
no()  { fallan=$((fallan+1)); echo "   FALLA $1"; }
espera() { if [ "$2" = "0" ]; then si "$1"; else no "$1"; fi; }
huella() { docker exec -i "$CONT" pg_dump -U postgres -s -d "$1" | grep -vE '^\\(un)?restrict ' | sha256sum | cut -c1-16; }
aplica() { solo335 "$1"; docker exec -i "$CONT" psql -U "$2" -d "$1" -X -q -v ON_ERROR_STOP=1 -f - < "$3" 2>&1; }
uno() { sup "$1" -tAc "$2" | tr -d '[:space:]'; }
forzadas() { uno "$1" "SELECT count(*) FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relname IN ($TABLAS) AND relrowsecurity AND relforcerowsecurity"; }
piezas() { uno "$1" "SELECT (SELECT count(*) FROM pg_trigger WHERE tgname = 'funding_application_item_documento_valido')||'/'||(SELECT count(*) FROM pg_constraint WHERE conname IN ('deliverable_evidencia_misma_organizacion', 'file_asset_id_org_unica'))"; }
filas() { uno "$1" "SELECT (SELECT count(*) FROM file_asset)||'/'||(SELECT count(*) FROM deliverable WHERE evidence_file_id IS NOT NULL)||'/'||(SELECT count(*) FROM funding_application_item WHERE file_id IS NOT NULL)||'/'||(SELECT count(*) FROM funding_application)"; }
como_mig() { docker exec -i "$CONT" psql -U vt_migrator -d "$1" -X -tAc "$2" | tr -d '[:space:]'; }
veredictos() { sup "$1" -f - < "$SUITE" 2>/dev/null | grep -oE '^ (PASA|FALLA) +375-[^ ]+' | sed 's/^ //; s/  */ /'; }
# Una suite que aborta no imprime FALLA: si salen menos veredictos de los
# declarados, se dice «ABORTA(n)» en vez de una lista vacía (falso verde).
cambian() { local v; v=$(veredictos "$1"); if [ "$(echo "$v" | grep -c .)" -lt "$TOTAL" ]; then echo "ABORTA($(echo "$v" | grep -c .)) "; else echo "$v" | grep '^FALLA' | awk '{print $2}' | tr '\n' ' '; fi; }
TOTAL=$(grep -oE '^-- juez: al menos [0-9]+ PASA' "$SUITE" | grep -oE '[0-9]+')
reemplaza() { python3 -c 'import sys; s=open(sys.argv[1],encoding="utf8").read(); a,b=sys.argv[2],sys.argv[3]; assert s.count(a)==1, ("no aparece una vez", a); sys.stdout.write(s.replace(a,b))' "$M108" "$1" "$2"; }
mutada_txt() { reemplaza "$2" "$3" | docker exec -i "$CONT" psql -U vt_migrator -d "$1" -X -q -v ON_ERROR_STOP=1 -f - 2>&1; }
mutada() { sed -E "$2" "$M108" | docker exec -i "$CONT" psql -U vt_migrator -d "$1" -X -q -v ON_ERROR_STOP=1 -f - 2>&1; }

NOMBRE_PERSONAL='Informe-de-Juana-Perez-RUT-11111111-1'

# Plantilla con entregables e ítems VÁLIDOS en cantidad: sobre dos filas el
# recuento no distingue «miró y está limpio» de «no miró».
clonar "$PLANTILLA" ${B}0 >/dev/null
# Si la plantilla ya trae la 0108, se revierte en la copia (cabecera de la 0108).
if [ "$(piezas ${B}0)" != "0/0" ]; then
  echo "la plantilla $PLANTILLA trae la 0108 ($(piezas ${B}0)): se revierte en la copia ${B}0"
  sup ${B}0 -q -v ON_ERROR_STOP=1 \
    -c "DROP TRIGGER IF EXISTS funding_application_item_documento_valido ON funding_application_item" \
    -c "DROP FUNCTION IF EXISTS vt_funding_application_item_documento_valido()" \
    -c "ALTER TABLE deliverable DROP CONSTRAINT IF EXISTS deliverable_evidencia_misma_organizacion" \
    -c "ALTER TABLE file_asset DROP CONSTRAINT IF EXISTS file_asset_id_org_unica" \
    -c "DELETE FROM schema_migration WHERE nombre LIKE '0108\_%'" >/dev/null || exit 1
fi
[ "$(piezas ${B}0)" = "0/0" ] && [ "$(uno ${B}0 "SELECT count(*) FROM schema_migration WHERE nombre LIKE '0108\_%'")" = "0" ] \
  || { echo "✗ la copia ${B}0 sigue con piezas o recibo de la 0108 tras revertir"; borrar ${B}0; exit 2; }
sup ${B}0 -q -v ON_ERROR_STOP=1 <<'SQL' || exit 1
CREATE TEMP TABLE yo AS SELECT id FROM vt_identity ORDER BY id LIMIT 1;
INSERT INTO project (organization_id, created_by, title)
  SELECT o.id, (SELECT id FROM yo), 'Ensayo 0108 · ' || g FROM organization o, generate_series(1, 3) g WHERE o.kind = 'empresa';
INSERT INTO file_asset (organization_id, need_id, subject_type, subject_id, uploaded_by, file_name, mime_type, size_bytes, content)
  SELECT p.organization_id, NULL, 'project', p.id, (SELECT id FROM yo), 'evidencia.txt', 'text/plain', 3, 'abc'
    FROM project p WHERE p.title LIKE 'Ensayo 0108 · %';
INSERT INTO deliverable (project_id, organization_id, title, status, evidence_file_id, delivered_at)
  SELECT p.id, p.organization_id, 'Entregable ' || g, 'entregado',
         (SELECT f.id FROM file_asset f WHERE f.subject_type = 'project' AND f.subject_id = p.id), now()
    FROM project p, generate_series(1, 2) g WHERE p.title LIKE 'Ensayo 0108 · %';
INSERT INTO funding_source (id, name, kind, official_url, verified_on)
  VALUES ('b3750000-0000-4000-8000-00000000e0f1', 'Fuente ensayo 0108', 'estado', 'https://example.org/0108', CURRENT_DATE);
INSERT INTO funding_instrument (id, source_id, name, official_url, verified_on)
  VALUES ('b3750000-0000-4000-8000-00000000e0f2', 'b3750000-0000-4000-8000-00000000e0f1', 'Instrumento ensayo 0108', 'https://example.org/0108/i', CURRENT_DATE);
INSERT INTO funding_call (id, instrument_id, name, official_url, verified_on)
  VALUES ('b3750000-0000-4000-8000-00000000e0f3', 'b3750000-0000-4000-8000-00000000e0f2', 'Convocatoria ensayo 0108', 'https://example.org/0108/c', CURRENT_DATE);
INSERT INTO funding_application (organization_id, call_id, title)
  SELECT o.id, 'b3750000-0000-4000-8000-00000000e0f3', 'Ensayo 0108 · ' || g FROM organization o, generate_series(1, 2) g WHERE o.kind = 'empresa';
INSERT INTO funding_application_item (application_id, label)
  SELECT a.id, 'Ítem ' || g FROM funding_application a, generate_series(1, 3) g WHERE a.title LIKE 'Ensayo 0108 · %';
INSERT INTO file_asset (organization_id, need_id, subject_type, subject_id, uploaded_by, file_name, mime_type, size_bytes, content)
  SELECT a.organization_id, NULL, 'funding_application_item', i.id, (SELECT id FROM yo), 'carta.txt', 'text/plain', 3, 'abc'
    FROM funding_application_item i JOIN funding_application a ON a.id = i.application_id WHERE a.title LIKE 'Ensayo 0108 · %';
UPDATE funding_application_item i SET file_id = f.id
  FROM file_asset f WHERE f.subject_type = 'funding_application_item' AND f.subject_id = i.id;
SQL
echo "plantilla ${B}0: documentos/entregables con evidencia/ítems con documento/postulaciones = $(filas ${B}0); $(uno ${B}0 'SELECT count(*) FROM schema_migration') recibos"

echo "════ 0108 con un entregable Y un ítem que apuntan a un documento de otra organización (H-1, I-25) ════"
clonar ${B}0 ${B}1 >/dev/null
sup ${B}1 -q -v ON_ERROR_STOP=1 <<SQL || exit 1
-- El entregable más antiguo de una empresa toma la evidencia de un proyecto de la otra.
UPDATE deliverable d SET evidence_file_id = (SELECT f.id FROM file_asset f WHERE f.subject_type = 'project' AND f.organization_id <> d.organization_id ORDER BY f.id LIMIT 1),
                         title = '$NOMBRE_PERSONAL'
 WHERE d.id = (SELECT id FROM deliverable WHERE title LIKE 'Entregable %' ORDER BY id LIMIT 1);
-- El ítem más antiguo apunta a la carta de un ítem de la otra empresa.
UPDATE funding_application_item i SET file_id = (SELECT f.id FROM file_asset f JOIN funding_application a ON a.id = i.application_id
                                                 WHERE f.subject_type = 'funding_application_item' AND f.organization_id <> a.organization_id ORDER BY f.id LIMIT 1),
                                      label = '$NOMBRE_PERSONAL'
 WHERE i.id = (SELECT i2.id FROM funding_application_item i2 JOIN funding_application a2 ON a2.id = i2.application_id
                WHERE a2.title LIKE 'Ensayo 0108 · %' ORDER BY i2.id LIMIT 1);
UPDATE file_asset SET file_name = '$NOMBRE_PERSONAL.txt' WHERE subject_type IN ('project', 'funding_application_item');
SQL
VE=$(uno ${B}1 "SELECT d.id FROM deliverable d JOIN file_asset f ON f.id = d.evidence_file_id WHERE f.organization_id <> d.organization_id")
VI=$(uno ${B}1 "SELECT i.id FROM funding_application_item i JOIN funding_application a ON a.id = i.application_id JOIN file_asset f ON f.id = i.file_id WHERE f.organization_id <> a.organization_id")
espera "la siembra dejó exactamente un entregable y un ítem violadores" "$([ ${#VE} -eq 36 ] && [ ${#VI} -eq 36 ]; echo $?)"
espera "control: vt_migrator sin inquilino ve 0 entregables (la RLS forzada lo ciega)" \
  "$([ "$(como_mig ${B}1 'SELECT count(*) FROM deliverable')" = "0" ]; echo $?)"
h0=$(huella ${B}1); antes=$(filas ${B}1)
salida=$(aplica ${B}1 vt_migrator "$M108"); rc=$?
echo "$salida" | grep -E "ERROR|DETAIL" | sed 's/^/      │ /' | cut -c1-600
espera "0108 aborta (rc ≠ 0)" "$([ $rc -ne 0 ]; echo $?)"
espera "…con el mensaje de la 0108: 1 entregable y 1 ítem" "$(echo "$salida" | grep -q '0108: 1 entregable(s) y 1 ítem(s) de postulación apuntan a un documento de otra organización'; echo $?)"
espera "…y el DETAIL nombra los dos por identificador" \
  "$(echo "$salida" | grep -qE "entregable $VE \(organización [0-9a-f-]+\) → documento [0-9a-f-]+ \(organización [0-9a-f-]+\)" && echo "$salida" | grep -qE "ítem $VI \(postulación [0-9a-f-]+, organización [0-9a-f-]+\) → documento"; echo $?)"
espera "…y NO saca el título, la etiqueta ni el nombre del fichero (pueden llevar datos personales)" "$(echo "$salida" | grep -q 'Juana'; [ $? -ne 0 ]; echo $?)"
espera "el esquema queda idéntico (huella del volcado)" "$([ "$(huella ${B}1)" = "$h0" ]; echo $?)"
espera "las cuatro tablas siguen forzadas" "$([ "$(forzadas ${B}1)" = "4" ]; echo $?)"
espera "las violadoras siguen ahí (no se corrigen ni se borran): $antes" "$([ "$(filas ${B}1)" = "$antes" ] && [ "$(uno ${B}1 "SELECT count(*) FROM deliverable d JOIN file_asset f ON f.id = d.evidence_file_id WHERE f.organization_id <> d.organization_id")" = "1" ]; echo $?)"

echo "════ mutaciones de la migración, sobre la base con las violadoras ════"
clonar ${B}1 ${B}2 >/dev/null
salida=$(mutada ${B}2 '/^ALTER TABLE deliverable +NO FORCE ROW LEVEL SECURITY;/d'); rc=$?
espera "sin el NO FORCE de deliverable: el cable trampa da error (no cero filas)" "$([ $rc -ne 0 ] && echo "$salida" | grep -q 'row-level security'; echo $?)"
clonar ${B}1 ${B}2 >/dev/null
salida=$(mutada ${B}2 '/^ALTER TABLE funding_application +NO FORCE ROW LEVEL SECURITY;/d'); rc=$?
espera "sin el NO FORCE de funding_application: el cable trampa da error (no cero filas)" "$([ $rc -ne 0 ] && echo "$salida" | grep -q 'row-level security'; echo $?)"
# Sin el recuento, con SÓLO el ítem violador: nada más lo ve.
clonar ${B}1 ${B}3 >/dev/null
sup ${B}3 -q -c "UPDATE deliverable SET evidence_file_id = NULL, status = 'pendiente', delivered_at = NULL WHERE id = '$VE'" >/dev/null
salida=$(mutada ${B}3 '/^DO \$datos\$/,/^\$datos\$;/d'); rc=$?
espera "sin el recuento, con sólo el ítem violador: ENTRA con él dentro (el disparador no mira lo ya escrito)" \
  "$([ $rc -eq 0 ] && [ "$(piezas ${B}3)" = "1/2" ] && [ "$(uno ${B}3 "SELECT file_id IS NOT NULL FROM funding_application_item WHERE id = '$VI'")" = "t" ]; echo $?)"
# Sin el recuento, con SÓLO el entregable violador: la validación de la clave lo ve.
clonar ${B}1 ${B}3 >/dev/null
sup ${B}3 -q -c "UPDATE funding_application_item SET file_id = NULL WHERE id = '$VI'" >/dev/null
salida=$(mutada ${B}3 '/^DO \$datos\$/,/^\$datos\$;/d'); rc=$?
espera "sin el recuento, con sólo el entregable violador: la validación de la clave compuesta aborta (23503)" \
  "$([ $rc -ne 0 ] && echo "$salida" | grep -q 'deliverable_evidencia_misma_organizacion' && [ "$(piezas ${B}3)" = "0/0" ]; echo $?)"
clonar ${B}0 ${B}4 >/dev/null
salida=$(mutada ${B}4 '/^ALTER TABLE deliverable +FORCE ROW LEVEL SECURITY;/d'); rc=$?
espera "sin reponer el FORCE de deliverable: la postcondición aborta" "$([ $rc -ne 0 ] && echo "$salida" | grep -q '0108: postcondición: quedaron sin RLS habilitada y forzada: deliverable'; echo $?)"
espera "…y deliverable sigue forzada" "$([ "$(forzadas ${B}4)" = "4" ]; echo $?)"

echo "════ mutaciones de forma: cada una aborta en la postcondición (valores exactos, sin LIKE) ════"
forma_mal() { # nombre, patrón del mensaje, viejo, nuevo
  clonar ${B}0 ${B}5 >/dev/null
  salida=$(mutada_txt ${B}5 "$3" "$4"); rc=$?
  espera "$1: aborta" "$([ $rc -ne 0 ] && echo "$salida" | grep -q "$2" && [ "$(piezas ${B}5)" = "0/0" ]; echo $?)"
}
FK="  FOREIGN KEY (evidence_file_id, organization_id) REFERENCES file_asset (id, organization_id);"
forma_mal "la clave NOT VALID" "0108: postcondición: deliverable_evidencia_misma_organizacion" "$FK" "${FK%;} NOT VALID;"
forma_mal "la clave con ON UPDATE CASCADE" "0108: postcondición: deliverable_evidencia_misma_organizacion" "$FK" "${FK%;} ON UPDATE CASCADE;"
forma_mal "la clave con ON DELETE CASCADE" "0108: postcondición: deliverable_evidencia_misma_organizacion" "$FK" "${FK%;} ON DELETE CASCADE;"
forma_mal "la única sobre (organization_id, id)" "0108: postcondición: la clave única file_asset_id_org_unica" \
  "ADD CONSTRAINT file_asset_id_org_unica UNIQUE (id, organization_id);" "ADD CONSTRAINT file_asset_id_org_unica UNIQUE (organization_id, id);
ALTER TABLE file_asset ADD CONSTRAINT file_asset_id_org_otra UNIQUE (id, organization_id);"
DISP="0108: postcondición: el disparador funding_application_item_documento_valido"
FUN="0108: postcondición: la función vt_funding_application_item_documento_valido no es exactamente la escrita"
forma_mal "WHEN cambiado (file_id IS NOT NULL AND done)" "$DISP" "FOR EACH ROW WHEN (NEW.file_id IS NOT NULL)" "FOR EACH ROW WHEN (NEW.file_id IS NOT NULL AND NEW.done)"
forma_mal "UPDATE OF sin application_id" "$DISP" "BEFORE INSERT OR UPDATE OF file_id, application_id ON funding_application_item" "BEFORE INSERT OR UPDATE OF file_id ON funding_application_item"
forma_mal "sólo INSERT" "$DISP" "BEFORE INSERT OR UPDATE OF file_id, application_id ON funding_application_item" "BEFORE INSERT ON funding_application_item"
forma_mal "la función sin comparar la organización" "$FUN" "     JOIN public.file_asset f ON f.organization_id = a.organization_id" "     JOIN public.file_asset f ON true"
forma_mal "rama de escape por alcance (I-27)" "$FUN" "  IF NOT FOUND THEN
    RAISE EXCEPTION 'El documento" "  IF NOT FOUND AND COALESCE(current_setting('vt.alcance', true), '') = '' THEN
    RAISE EXCEPTION 'El documento"
forma_mal "el texto exigido sólo dentro de un comentario" "$FUN" "     JOIN public.file_asset f ON f.organization_id = a.organization_id" "     JOIN public.file_asset f ON true -- f.organization_id = a.organization_id"
forma_mal "SECURITY DEFINER (saltaría la RLS de quien escribe)" "$FUN" "CREATE OR REPLACE FUNCTION vt_funding_application_item_documento_valido() RETURNS trigger
LANGUAGE plpgsql AS \$\$" "CREATE OR REPLACE FUNCTION vt_funding_application_item_documento_valido() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER AS \$\$"

# Una función con el MISMO cuerpo en otro esquema, delante en el search_path:
# `pg_get_triggerdef` imprime el nombre sin esquema y el md5 de la de public
# sigue intacto: sólo `tgfoid` lo distingue.
OTRA="CREATE SCHEMA IF NOT EXISTS otro;
DO \$o\$ BEGIN
  EXECUTE format('CREATE OR REPLACE FUNCTION otro.vt_funding_application_item_documento_valido() RETURNS trigger LANGUAGE plpgsql AS %L',
                 (SELECT prosrc FROM pg_proc WHERE oid = 'public.vt_funding_application_item_documento_valido()'::regprocedure));
END \$o\$;
SET LOCAL search_path = otro, public;
DROP TRIGGER IF EXISTS funding_application_item_documento_valido ON funding_application_item;
CREATE TRIGGER funding_application_item_documento_valido"
forma_mal "disparador atado a otro.vt_funding_application_item_documento_valido (mismo cuerpo, otro esquema): por tgfoid" "$DISP" \
  "DROP TRIGGER IF EXISTS funding_application_item_documento_valido ON funding_application_item;
CREATE TRIGGER funding_application_item_documento_valido" "$OTRA"
clonar ${B}0 ${B}5 >/dev/null
salida=$(reemplaza "DROP TRIGGER IF EXISTS funding_application_item_documento_valido ON funding_application_item;
CREATE TRIGGER funding_application_item_documento_valido" "$OTRA" \
  | sed "/AND t.tgfoid = 'public.vt_funding_application_item_documento_valido()'::regprocedure/d" \
  | docker exec -i "$CONT" psql -U vt_migrator -d ${B}5 -X -q -v ON_ERROR_STOP=1 -f - 2>&1); rc=$?
espera "control: la misma mutación SIN la condición tgfoid ENTRA (por eso está)" \
  "$([ $rc -eq 0 ] && [ "$(uno ${B}5 "SELECT tgfoid::regprocedure::text FROM pg_trigger WHERE tgname = 'funding_application_item_documento_valido'")" = "otro.vt_funding_application_item_documento_valido()" ]; echo $?)"

echo "════ el paso 0 exige las claves de partida medidas ════"
clonar ${B}0 ${B}5 >/dev/null
sup ${B}5 -q -c "ALTER TABLE funding_application_item DROP CONSTRAINT funding_application_item_file_id_fkey" >/dev/null
salida=$(aplica ${B}5 vt_migrator "$M108"); rc=$?
espera "sin la clave llana del ítem (el recuento supone que el documento existe): aborta antes de tocar nada" \
  "$([ $rc -ne 0 ] && echo "$salida" | grep -q '0108: las claves de partida' && [ "$(piezas ${B}5)" = "0/0" ]; echo $?)"

echo "════ N-2: deliverable de otro propietario ════"
clonar ${B}0 ${B}7 >/dev/null
sup ${B}7 -q -c "ALTER TABLE deliverable OWNER TO postgres" >/dev/null
h0=$(huella ${B}7)
salida=$(aplica ${B}7 vt_migrator "$M108"); rc=$?
espera "0108 aborta diciendo de quién es la tabla" "$([ $rc -ne 0 ] && echo "$salida" | grep -q 'no es propietario de: deliverable (de postgres)'; echo $?)"
espera "…y el esquema queda idéntico" "$([ "$(huella ${B}7)" = "$h0" ]; echo $?)"
salida=$(aplica ${B}7 postgres "$M108"); rc=$?
espera "…y el superusuario, a mano, sí la aplica (runbook §4.2)" "$([ $rc -eq 0 ] && [ "$(forzadas ${B}7)" = "4" ] && [ "$(piezas ${B}7)" = "1/2" ]; echo $?)"

echo "════ datos válidos: aplica, dos veces, sin perder filas ════"
clonar ${B}0 ${B}8 >/dev/null
antes=$(filas ${B}8)
salida=$(aplica ${B}8 vt_migrator "$M108"); r1=$?
espera "…el aviso cuenta entregables con evidencia e ítems con documento, ninguno cruzado" "$(echo "$salida" | grep -qE "0108: [1-9][0-9]* entregable\(s\) con evidencia y [1-9][0-9]* ítem\(s\) con documento, ninguno de otra organización"; echo $?)"
aplica ${B}8 vt_migrator "$M108" >/dev/null || r1=1
espera "0108, y otra vez, como vt_migrator: rc 0" "$r1"
espera "no se pierde ninguna fila ($antes)" "$([ "$(filas ${B}8)" = "$antes" ]; echo $?)"
espera "las cuatro tablas forzadas" "$([ "$(forzadas ${B}8)" = "4" ]; echo $?)"
espera "un disparador y dos claves" "$([ "$(piezas ${B}8)" = "1/2" ]; echo $?)"
espera "control: vt_migrator sin inquilino vuelve a ver 0 entregables" "$([ "$(como_mig ${B}8 'SELECT count(*) FROM deliverable')" = "0" ]; echo $?)"

echo "════ la suite sobre la cadena SIN la 0108 sale en rojo ════"
c=$(cambian ${B}0); echo "   HEAD → cambian: $c"
espera "sin la 0108 dan FALLA 26 casos: E1-E4, X (8), S (5), N.item y P (8)" \
  "$([ "$(echo "$c" | wc -w)" = "26" ] && echo "$c" | grep -q '375-X.item-reapunta' && echo "$c" | grep -q '375-X.entrega ' && echo "$c" | grep -q '375-S.admisibilidad-item'; echo $?)"

echo "════ mutaciones de control de la suite ════"
base_v=$(veredictos ${B}8 | sort)
espera "sin mutar, la suite da todo PASA ($(echo "$base_v" | grep -c '^PASA'))" "$(echo "$base_v" | grep -q '^FALLA'; [ $? -ne 0 ]; echo $?)"
funcion() { reemplaza_fun "$2" | sup "$1" -q -v ON_ERROR_STOP=1 >/dev/null; }
reemplaza_fun() { sed -n '/^CREATE OR REPLACE FUNCTION vt_funding_application_item_documento_valido/,/^\$\$;/p' "$M108" | python3 -c 'import sys; s=sys.stdin.read(); exec(sys.argv[1]); sys.stdout.write(s)' "$1"; }
mutacion() { # nombre, esperado, preparación…
  local nombre="$1" esperado="$2"; shift 2
  clonar ${B}8 ${B}m >/dev/null
  "$@"
  local c; c=$(cambian ${B}m); echo "   $nombre → cambian: ${c:-(ninguno)}"
  espera "$nombre cambia exactamente: $esperado" "$([ "$c" = "$esperado" ]; echo $?)"
}
mutacion mO "375-S.admisibilidad-item 375-P.super-item 375-P.super-item-mueve " \
  funcion ${B}m "s=s.replace('JOIN public.file_asset f ON f.organization_id = a.organization_id','JOIN public.file_asset f ON true')"
mutacion mA "375-S.admisibilidad-item 375-S.matching 375-S.region 375-S.plataforma " \
  funcion ${B}m "s=s.replace('  IF NOT FOUND THEN',\"  IF NOT FOUND AND COALESCE(current_setting('vt.alcance', true), '') = '' THEN\")"
mutacion mI "375-E3 375-X.item-reapunta 375-X.item-on-conflict 375-S.admisibilidad-item 375-S.matching 375-S.region 375-S.plataforma 375-N.item 375-P.mig-item 375-P.super-item 375-P.super-item-mueve " \
  sup ${B}m -q -c "DROP TRIGGER funding_application_item_documento_valido ON funding_application_item" -c "CREATE TRIGGER funding_application_item_documento_valido BEFORE INSERT ON funding_application_item FOR EACH ROW WHEN (NEW.file_id IS NOT NULL) EXECUTE FUNCTION vt_funding_application_item_documento_valido()"
mutacion mU "375-E3 375-P.super-item-mueve " \
  sup ${B}m -q -c "DROP TRIGGER funding_application_item_documento_valido ON funding_application_item" -c "CREATE TRIGGER funding_application_item_documento_valido BEFORE INSERT OR UPDATE OF file_id ON funding_application_item FOR EACH ROW WHEN (NEW.file_id IS NOT NULL) EXECUTE FUNCTION vt_funding_application_item_documento_valido()"
mutacion mD "375-E4 " \
  funcion ${B}m "s=s.replace('LANGUAGE plpgsql AS','LANGUAGE plpgsql SECURITY DEFINER AS')"
mutacion mF "375-E2 375-X.entrega 375-X.entregable-alta 375-X.entregable-on-conflict 375-X.entregable-mixto 375-S.admisibilidad-entrega 375-P.mig-entrega 375-P.super-entrega 375-P.super-entregable-org 375-P.super-documento-org " \
  sup ${B}m -q -c "ALTER TABLE deliverable DROP CONSTRAINT deliverable_evidencia_misma_organizacion"
mutacion mK "375-E2 375-P.super-documento-org " \
  sup ${B}m -q -c "ALTER TABLE deliverable DROP CONSTRAINT deliverable_evidencia_misma_organizacion" \
    -c "ALTER TABLE deliverable ADD CONSTRAINT deliverable_evidencia_misma_organizacion FOREIGN KEY (evidence_file_id, organization_id) REFERENCES file_asset (id, organization_id) ON UPDATE CASCADE"
clonar ${B}8 ${B}m >/dev/null
# mP: el desafío d3 de la suite sin enviar: el operador ya no lee el documento de A.
salida=$(sed "s/'Desafío de a3, enviado', 'Objetivo', 'Alcance', 'submitted')/'Desafío de a3, enviado', 'Objetivo', 'Alcance', 'draft')/" "$SUITE" \
  | docker exec -i "$CONT" psql -U postgres -d ${B}m -X -f - 2>&1); rc=$?
espera "mP (d3 sin enviar): la precondición ABORTA la suite (rc ≠ 0) antes de los casos" \
  "$([ $rc -ne 0 ] && echo "$salida" | grep -q 'precondición' && ! echo "$salida" | grep -q '375-A.entrega'; echo $?)"

for b in 0 1 2 3 4 5 7 8 m; do borrar ${B}$b; done
echo "prueba de la 0108: $fallan fallan | $pasan pasan"
[ "$fallan" -eq 0 ]
