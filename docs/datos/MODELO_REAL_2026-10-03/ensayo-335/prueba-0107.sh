#!/usr/bin/env bash
# Prueba de la migración SELLADA 0107 (#374; H-X del CONTRA de la pieza 2 de
# #335) sobre la cadena actual (92 migraciones, hasta la 0106) — 15-10-2026.
# Vive junto a las de #335 porque usa su `lib.sh` y su patrón.
#
# Lo que una migración «que aplicó sin error» no dice:
#   H-1   con un documento colgado del sujeto de OTRA organización en CADA uno
#         de los cinco tipos (desafío, reunión, proyecto, convenio, ítem de
#         postulación), el paso ABORTA, los NOMBRA a los cinco (sólo
#         identificadores: el nombre del fichero puede llevar datos personales y
#         no sale) y deja el esquema exactamente como estaba (huella del
#         volcado), con las siete tablas forzadas y las filas en su sitio;
#   I-20  un documento HUÉRFANO (el sujeto ya no existe) NO aborta: se cuenta;
#   N-2   con una tabla a nombre de otro propietario, aborta diciendo de quién;
#   y que sobre datos válidos aplica, dos veces, sin perder filas.
# Mutaciones de control de la MIGRACIÓN (qué pieza sostiene qué):
#   sin el `NO FORCE` de file_asset o de meeting → el cable trampa da error;
#   sin el recuento → ENTRA con las violadoras dentro (el disparador sólo mira
#     lo que se escribe después): el recuento es lo único que las ve;
#   sin reponer el FORCE de agreement → la postcondición aborta;
#   de forma (valores exactos, sin LIKE): WHEN cambiado, sin la condición de
#     need_id, UPDATE OF sin organization_id, sólo INSERT, rama de escape por
#     alcance, rama de escape sin esa palabra, el texto exigido sólo en un
#     comentario, función SECURITY DEFINER → cada una aborta;
#   el disparador atado a una función con el mismo cuerpo en OTRO esquema,
#     delante en el search_path → aborta por `tgfoid` (O2 del CONTRA); y el
#     control: sin la condición `tgfoid` esa misma mutación ENTRA;
#   el CHECK del tipo ampliado, o el CHECK un_solo_dueno retirado, antes de
#     aplicar → el paso 0 aborta.
# Mutaciones de control de la SUITE db/tests/m03-el-documento-es-de-su-sujeto.sql:
#   mO   la función no compara la organización;
#   mA   rama del alcance (cualquier alcance declarado abre);
#   mI   sólo INSERT;
#   mW   sin la condición de need_id en el WHEN;
#   mT   la función olvida un tipo (project);
#   mD   la función es SECURITY DEFINER;
#   mP   el desafío d3 sin enviar: la precondición aborta la suite.
#
# uso: prueba-0107.sh <plantilla>
#   <plantilla>: base vt_335_* con las 92 migraciones (hasta la 0106) y las
#   semillas de desarrollo, p. ej. `CREATE DATABASE vt_335_h0 TEMPLATE vt_ci_modulos`.
#   Si `vt_ci_modulos` ya trae la 0107 (la puerta la construye con todas), se
#   revierte en la copia como dice su cabecera (DROP TRIGGER, DROP FUNCTION) y
#   se borra su recibo: así se corrió el 15-10 tras el CONTRA.
#   Sólo escribe en bases vt_335_t*, que crea y borra.
set -uo pipefail
. "${LIB_335:-$(dirname "${BASH_SOURCE[0]}")/lib.sh}"
# lib.sh calcula la raíz con tres «..» (la carpeta vivía fuera del árbol): aquí son cuatro.
REPO="${REPO_335:-$(cd "$F2/../../../.." && pwd)}"
PLANTILLA="${1:?uso: prueba-0107.sh <plantilla vt_335_*>}"; solo335 "$PLANTILLA"
M107=$(ls "$REPO"/db/migrations/0107_*.sql)
SUITE="$REPO/db/tests/m03-el-documento-es-de-su-sujeto.sql"
B=vt_335_t
TABLAS="'file_asset','challenge','meeting','project','agreement','funding_application','funding_application_item'"
pasan=0; fallan=0
si()  { pasan=$((pasan+1));  echo "   PASA  $1"; }
no()  { fallan=$((fallan+1)); echo "   FALLA $1"; }
espera() { if [ "$2" = "0" ]; then si "$1"; else no "$1"; fi; }
huella() { docker exec -i "$CONT" pg_dump -U postgres -s -d "$1" | grep -vE '^\\(un)?restrict ' | sha256sum | cut -c1-16; }
aplica() { solo335 "$1"; docker exec -i "$CONT" psql -U "$2" -d "$1" -X -q -v ON_ERROR_STOP=1 -f - < "$3" 2>&1; }
uno() { sup "$1" -tAc "$2" | tr -d '[:space:]'; }
forzadas() { uno "$1" "SELECT count(*) FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relname IN ($TABLAS) AND relrowsecurity AND relforcerowsecurity"; }
disparador() { uno "$1" "SELECT count(*) FROM pg_trigger WHERE tgname = 'file_asset_sujeto_valido'"; }
filas() { uno "$1" "SELECT (SELECT count(*) FROM file_asset)||'/'||(SELECT count(*) FROM challenge)||'/'||(SELECT count(*) FROM meeting)||'/'||(SELECT count(*) FROM project)||'/'||(SELECT count(*) FROM agreement)||'/'||(SELECT count(*) FROM funding_application_item)"; }
como_mig() { docker exec -i "$CONT" psql -U vt_migrator -d "$1" -X -tAc "$2" | tr -d '[:space:]'; }
veredictos() { sup "$1" -f - < "$SUITE" 2>/dev/null | grep -oE '^ (PASA|FALLA) +374-[^ ]+' | sed 's/^ //; s/  */ /'; }
# Una suite que aborta no imprime FALLA: si salen menos veredictos de los
# declarados, se dice «ABORTA(n)» en vez de una lista vacía (falso verde).
cambian() { local v; v=$(veredictos "$1"); if [ "$(echo "$v" | grep -c .)" -lt "$TOTAL" ]; then echo "ABORTA($(echo "$v" | grep -c .)) "; else echo "$v" | grep '^FALLA' | awk '{print $2}' | tr '\n' ' '; fi; }
TOTAL=$(grep -oE '^-- juez: al menos [0-9]+ PASA' "$SUITE" | grep -oE '[0-9]+')
mutada() { sed -E "$2" "$M107" | docker exec -i "$CONT" psql -U vt_migrator -d "$1" -X -q -v ON_ERROR_STOP=1 -f - 2>&1; }
reemplaza() { python3 -c 'import sys; s=open(sys.argv[1],encoding="utf8").read(); a,b=sys.argv[2],sys.argv[3]; assert s.count(a)==1, ("no aparece una vez", a); sys.stdout.write(s.replace(a,b))' "$M107" "$1" "$2"; }
mutada_txt() { reemplaza "$2" "$3" | docker exec -i "$CONT" psql -U vt_migrator -d "$1" -X -q -v ON_ERROR_STOP=1 -f - 2>&1; }

NOMBRE_PERSONAL='Informe-de-Juana-Perez-RUT-11111111-1.txt'

# Plantilla con documentos VÁLIDOS en cantidad, de los cinco tipos: sobre dos
# filas el recuento no distingue «miró y está limpio» de «no miró».
clonar "$PLANTILLA" ${B}0 >/dev/null
sup ${B}0 -q -v ON_ERROR_STOP=1 <<'SQL' || exit 1
CREATE TEMP TABLE yo AS SELECT id FROM vt_identity ORDER BY id LIMIT 1;
INSERT INTO challenge (organization_id, need_id, created_by, title)
  SELECT o.id, NULL, (SELECT id FROM yo), 'Ensayo 0107 · ' || g FROM organization o, generate_series(1, 4) g WHERE o.kind = 'empresa';
INSERT INTO meeting (organization_id, title, held_at, created_by)
  SELECT o.id, 'Ensayo 0107 · ' || g, now(), (SELECT id FROM yo) FROM organization o, generate_series(1, 4) g WHERE o.kind = 'empresa';
INSERT INTO project (organization_id, created_by, title)
  SELECT o.id, (SELECT id FROM yo), 'Ensayo 0107 · ' || g FROM organization o, generate_series(1, 4) g WHERE o.kind = 'empresa';
INSERT INTO agreement (organization_id, created_by, title)
  SELECT o.id, (SELECT id FROM yo), 'Ensayo 0107 · ' || g FROM organization o, generate_series(1, 4) g WHERE o.kind = 'empresa';
INSERT INTO funding_source (id, name, kind, official_url, verified_on)
  VALUES ('b3740000-0000-4000-8000-00000000e0f1', 'Fuente ensayo 0107', 'estado', 'https://example.org/0107', CURRENT_DATE);
INSERT INTO funding_instrument (id, source_id, name, official_url, verified_on)
  VALUES ('b3740000-0000-4000-8000-00000000e0f2', 'b3740000-0000-4000-8000-00000000e0f1', 'Instrumento ensayo 0107', 'https://example.org/0107/i', CURRENT_DATE);
INSERT INTO funding_call (id, instrument_id, name, official_url, verified_on)
  VALUES ('b3740000-0000-4000-8000-00000000e0f3', 'b3740000-0000-4000-8000-00000000e0f2', 'Convocatoria ensayo 0107', 'https://example.org/0107/c', CURRENT_DATE);
INSERT INTO funding_application (organization_id, call_id, title)
  SELECT o.id, 'b3740000-0000-4000-8000-00000000e0f3', 'Ensayo 0107 · ' || g FROM organization o, generate_series(1, 2) g WHERE o.kind = 'empresa';
INSERT INTO funding_application_item (application_id, label)
  SELECT a.id, 'Ítem ' || g FROM funding_application a, generate_series(1, 2) g WHERE a.title LIKE 'Ensayo 0107 · %';
INSERT INTO file_asset (organization_id, need_id, subject_type, subject_id, uploaded_by, file_name, mime_type, size_bytes, content)
  SELECT s.org, NULL, s.tipo, s.id, (SELECT id FROM yo), 'doc.txt', 'text/plain', 3, 'abc'
    FROM (SELECT organization_id AS org, 'challenge' AS tipo, id FROM challenge WHERE title LIKE 'Ensayo 0107 · %'
          UNION ALL SELECT organization_id, 'meeting', id FROM meeting WHERE title LIKE 'Ensayo 0107 · %'
          UNION ALL SELECT organization_id, 'project', id FROM project WHERE title LIKE 'Ensayo 0107 · %'
          UNION ALL SELECT organization_id, 'agreement', id FROM agreement WHERE title LIKE 'Ensayo 0107 · %'
          UNION ALL SELECT a.organization_id, 'funding_application_item', i.id
                      FROM funding_application_item i JOIN funding_application a ON a.id = i.application_id
                     WHERE a.title LIKE 'Ensayo 0107 · %') s;
SQL
echo "plantilla ${B}0: documentos/desafíos/reuniones/proyectos/convenios/ítems = $(filas ${B}0); $(uno ${B}0 'SELECT count(*) FROM file_asset WHERE subject_type IS NOT NULL') documentos con sujeto, todos de su organización; $(uno ${B}0 'SELECT count(*) FROM schema_migration') recibos"

echo "════ 0107 con un documento de un sujeto ajeno en CADA uno de los cinco tipos (H-1, I-25) ════"
clonar ${B}0 ${B}1 >/dev/null
sup ${B}1 -q -v ON_ERROR_STOP=1 <<SQL || exit 1
CREATE TEMP TABLE ajeno AS
  SELECT DISTINCT ON (f.subject_type) f.subject_type AS tipo, f.subject_id, f.uploaded_by,
         (SELECT o.id FROM organization o WHERE o.kind = 'empresa' AND o.id <> f.organization_id ORDER BY o.id LIMIT 1) AS otra
    FROM file_asset f WHERE f.subject_type IS NOT NULL ORDER BY f.subject_type, f.id;
INSERT INTO file_asset (id, organization_id, need_id, subject_type, subject_id, uploaded_by, file_name, mime_type, size_bytes, content)
  SELECT ('b3740000-0000-4000-8000-0000000f000' || row_number() OVER (ORDER BY tipo))::uuid, otra, NULL, tipo, subject_id,
         uploaded_by, '$NOMBRE_PERSONAL', 'text/plain', 3, 'abc'
    FROM ajeno;
SQL
espera "control: vt_migrator sin inquilino ve 0 documentos (la RLS forzada lo ciega)" \
  "$([ "$(como_mig ${B}1 'SELECT count(*) FROM file_asset')" = "0" ]; echo $?)"
h0=$(huella ${B}1); antes=$(filas ${B}1)
salida=$(aplica ${B}1 vt_migrator "$M107"); rc=$?
echo "$salida" | grep -E "ERROR|DETAIL" | sed 's/^/      │ /' | cut -c1-600
espera "0107 aborta (rc ≠ 0)" "$([ $rc -ne 0 ]; echo $?)"
espera "…con el mensaje de la 0107: 5 documentos" "$(echo "$salida" | grep -q '0107: 5 documento(s) cuelgan de un sujeto de otra organización'; echo $?)"
espera "…y el DETAIL nombra los cinco, uno por tipo" \
  "$(for t in agreement challenge funding_application_item meeting project; do echo "$salida" | grep -qE "documento b3740000-0000-4000-8000-0000000f000[1-5] \(organización [0-9a-f-]+\) → $t " || exit 1; done; echo 0)"
espera "…y NO saca el nombre del fichero (puede llevar datos personales)" "$(echo "$salida" | grep -q 'Juana'; [ $? -ne 0 ]; echo $?)"
espera "el esquema queda idéntico (huella del volcado)" "$([ "$(huella ${B}1)" = "$h0" ]; echo $?)"
espera "las siete tablas siguen forzadas" "$([ "$(forzadas ${B}1)" = "7" ]; echo $?)"
espera "las violadoras siguen ahí (no se corrigen ni se borran): $antes" "$([ "$(filas ${B}1)" = "$antes" ]; echo $?)"

echo "════ mutaciones de la migración, sobre la base con las violadoras ════"
clonar ${B}1 ${B}2 >/dev/null
salida=$(mutada ${B}2 '/^ALTER TABLE file_asset +NO FORCE ROW LEVEL SECURITY;/d'); rc=$?
espera "sin el NO FORCE de file_asset: el cable trampa da error (no cero filas)" "$([ $rc -ne 0 ] && echo "$salida" | grep -q 'row-level security'; echo $?)"
clonar ${B}1 ${B}2 >/dev/null
salida=$(mutada ${B}2 '/^ALTER TABLE meeting +NO FORCE ROW LEVEL SECURITY;/d'); rc=$?
espera "sin el NO FORCE de meeting: el cable trampa da error (no cero filas)" "$([ $rc -ne 0 ] && echo "$salida" | grep -q 'row-level security'; echo $?)"
clonar ${B}1 ${B}3 >/dev/null
salida=$(mutada ${B}3 '/^DO \$datos\$/,/^\$datos\$;/d'); rc=$?
espera "sin el recuento: ENTRA con las violadoras dentro (el disparador no mira lo ya escrito)" \
  "$([ $rc -eq 0 ] && [ "$(disparador ${B}3)" = "1" ] && [ "$(uno ${B}3 "SELECT count(*) FROM file_asset WHERE id::text LIKE 'b3740000-0000-4000-8000-0000000f000%'")" = "5" ]; echo $?)"
clonar ${B}0 ${B}4 >/dev/null
salida=$(mutada ${B}4 '/^ALTER TABLE agreement +FORCE ROW LEVEL SECURITY;/d'); rc=$?
espera "sin reponer el FORCE de agreement: la postcondición aborta" "$([ $rc -ne 0 ] && echo "$salida" | grep -q '0107: postcondición: quedaron sin RLS habilitada y forzada: agreement'; echo $?)"
espera "…y agreement sigue forzada" "$([ "$(forzadas ${B}4)" = "7" ]; echo $?)"

echo "════ mutaciones de forma: cada una aborta en la postcondición (valores exactos, sin LIKE) ════"
disp_mal() { # nombre, viejo, nuevo
  clonar ${B}0 ${B}5 >/dev/null
  salida=$(mutada_txt ${B}5 "$2" "$3"); rc=$?
  espera "$1: aborta (disparador)" "$([ $rc -ne 0 ] && echo "$salida" | grep -q '0107: postcondición: el disparador file_asset_sujeto_valido' && [ "$(disparador ${B}5)" = "0" ]; echo $?)"
}
fun_mal() { # nombre, viejo, nuevo
  clonar ${B}0 ${B}5 >/dev/null
  salida=$(mutada_txt ${B}5 "$2" "$3"); rc=$?
  espera "$1: aborta (función)" "$([ $rc -ne 0 ] && echo "$salida" | grep -q '0107: postcondición: la función vt_file_asset_sujeto_valido no es exactamente la escrita' && [ "$(disparador ${B}5)" = "0" ]; echo $?)"
}
disp_mal "WHEN cambiado (subject_type = 'meeting')" \
  "FOR EACH ROW WHEN (NEW.subject_type IS NOT NULL AND NEW.need_id IS NULL)" "FOR EACH ROW WHEN (NEW.subject_type = 'meeting' AND NEW.need_id IS NULL)"
disp_mal "WHEN sin la condición de need_id" \
  "FOR EACH ROW WHEN (NEW.subject_type IS NOT NULL AND NEW.need_id IS NULL)" "FOR EACH ROW WHEN (NEW.subject_type IS NOT NULL)"
disp_mal "UPDATE OF sin organization_id" \
  "BEFORE INSERT OR UPDATE OF subject_type, subject_id, organization_id ON file_asset" "BEFORE INSERT OR UPDATE OF subject_type, subject_id ON file_asset"
disp_mal "sólo INSERT" \
  "BEFORE INSERT OR UPDATE OF subject_type, subject_id, organization_id ON file_asset" "BEFORE INSERT ON file_asset"
fun_mal "rama de escape por alcance (I-27)" \
  "     WHERE s.id = NEW.subject_id AND s.organization_id = NEW.organization_id;
  ELSIF NEW.subject_type = 'meeting' THEN" "     WHERE s.id = NEW.subject_id AND (s.organization_id = NEW.organization_id OR current_setting('vt.alcance', true) <> '');
  ELSIF NEW.subject_type = 'meeting' THEN"
fun_mal "rama de escape SIN la palabra «alcance»" \
  "  ELSE
    RETURN NEW;
  END IF;
  IF NOT FOUND THEN" "  ELSE
    RETURN NEW;
  END IF;
  IF current_setting('vt.atajo', true) = 'si' THEN RETURN NEW; END IF;
  IF NOT FOUND THEN"
fun_mal "el texto exigido sólo dentro de un comentario" \
  "    PERFORM 1 FROM public.project s
     WHERE s.id = NEW.subject_id AND s.organization_id = NEW.organization_id;" "    PERFORM 1 FROM public.project s
     WHERE s.id = NEW.subject_id -- AND s.organization_id = NEW.organization_id
     ;"
fun_mal "SECURITY DEFINER (saltaría la RLS de quien escribe)" \
  "CREATE OR REPLACE FUNCTION vt_file_asset_sujeto_valido() RETURNS trigger
LANGUAGE plpgsql AS \$\$" "CREATE OR REPLACE FUNCTION vt_file_asset_sujeto_valido() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER AS \$\$"

# O2 del CONTRA: una función con el MISMO cuerpo en otro esquema, delante en el
# search_path. `pg_get_triggerdef` imprime el nombre sin esquema y el md5 de la
# de public sigue intacto: sólo `tgfoid` lo distingue.
clonar ${B}0 ${B}5 >/dev/null
salida=$(mutada_txt ${B}5 "DROP TRIGGER IF EXISTS file_asset_sujeto_valido ON file_asset;
CREATE TRIGGER file_asset_sujeto_valido" "CREATE SCHEMA IF NOT EXISTS otro;
DO \$o\$ BEGIN
  EXECUTE format('CREATE OR REPLACE FUNCTION otro.vt_file_asset_sujeto_valido() RETURNS trigger LANGUAGE plpgsql AS %L',
                 (SELECT prosrc FROM pg_proc WHERE oid = 'public.vt_file_asset_sujeto_valido()'::regprocedure));
END \$o\$;
SET LOCAL search_path = otro, public;
DROP TRIGGER IF EXISTS file_asset_sujeto_valido ON file_asset;
CREATE TRIGGER file_asset_sujeto_valido"); rc=$?
espera "disparador atado a otro.vt_file_asset_sujeto_valido (mismo cuerpo, otro esquema): aborta (tgfoid)" \
  "$([ $rc -ne 0 ] && echo "$salida" | grep -q '0107: postcondición: el disparador file_asset_sujeto_valido' && [ "$(disparador ${B}5)" = "0" ]; echo $?)"
clonar ${B}0 ${B}5 >/dev/null
salida=$(reemplaza "DROP TRIGGER IF EXISTS file_asset_sujeto_valido ON file_asset;
CREATE TRIGGER file_asset_sujeto_valido" "CREATE SCHEMA IF NOT EXISTS otro;
DO \$o\$ BEGIN
  EXECUTE format('CREATE OR REPLACE FUNCTION otro.vt_file_asset_sujeto_valido() RETURNS trigger LANGUAGE plpgsql AS %L',
                 (SELECT prosrc FROM pg_proc WHERE oid = 'public.vt_file_asset_sujeto_valido()'::regprocedure));
END \$o\$;
SET LOCAL search_path = otro, public;
DROP TRIGGER IF EXISTS file_asset_sujeto_valido ON file_asset;
CREATE TRIGGER file_asset_sujeto_valido" | sed "/AND t.tgfoid = 'public.vt_file_asset_sujeto_valido()'::regprocedure/d" \
  | docker exec -i "$CONT" psql -U vt_migrator -d ${B}5 -X -q -v ON_ERROR_STOP=1 -f - 2>&1); rc=$?
espera "control: la misma mutación SIN la condición tgfoid ENTRA (por eso está)" \
  "$([ $rc -eq 0 ] && [ "$(uno ${B}5 "SELECT tgfoid::regprocedure::text FROM pg_trigger WHERE tgname = 'file_asset_sujeto_valido'")" = "otro.vt_file_asset_sujeto_valido()" ]; echo $?)"

echo "════ el paso 0 exige los CHECK medidos ════"
clonar ${B}0 ${B}5 >/dev/null
sup ${B}5 -q -c "ALTER TABLE file_asset DROP CONSTRAINT file_asset_subject_type_check" \
  -c "ALTER TABLE file_asset ADD CONSTRAINT file_asset_subject_type_check CHECK (subject_type IS NULL OR subject_type = ANY (ARRAY['meeting','project','challenge','agreement','funding_application_item','deliverable']))" >/dev/null
salida=$(aplica ${B}5 vt_migrator "$M107"); rc=$?
espera "CHECK del tipo ampliado (deliverable) sin ampliar la función: aborta antes de tocar nada" \
  "$([ $rc -ne 0 ] && echo "$salida" | grep -q '0107: los CHECK file_asset_subject_type_check o file_asset_un_solo_dueno no son los medidos' && [ "$(disparador ${B}5)" = "0" ]; echo $?)"
clonar ${B}0 ${B}5 >/dev/null
sup ${B}5 -q -c "ALTER TABLE file_asset DROP CONSTRAINT file_asset_un_solo_dueno" >/dev/null
salida=$(aplica ${B}5 vt_migrator "$M107"); rc=$?
espera "sin el CHECK un_solo_dueno (del que depende la condición de need_id): aborta" \
  "$([ $rc -ne 0 ] && echo "$salida" | grep -q '0107: los CHECK' && [ "$(disparador ${B}5)" = "0" ]; echo $?)"

echo "════ I-20: un huérfano no aborta ════"
clonar ${B}0 ${B}6 >/dev/null
sup ${B}6 -q -v ON_ERROR_STOP=1 -c "DELETE FROM meeting WHERE id = (SELECT subject_id FROM file_asset WHERE subject_type = 'meeting' ORDER BY id LIMIT 1)" >/dev/null || exit 1
salida=$(aplica ${B}6 vt_migrator "$M107"); rc=$?
espera "0107 aplica con un huérfano dentro y lo cuenta en el aviso" \
  "$([ $rc -eq 0 ] && echo "$salida" | grep -q '; 1 cuelgan de un sujeto que ya no existe'; echo $?)"

echo "════ N-2: meeting de otro propietario ════"
clonar ${B}0 ${B}7 >/dev/null
sup ${B}7 -q -c "ALTER TABLE meeting OWNER TO postgres" >/dev/null
h0=$(huella ${B}7)
salida=$(aplica ${B}7 vt_migrator "$M107"); rc=$?
espera "0107 aborta diciendo de quién es la tabla" "$([ $rc -ne 0 ] && echo "$salida" | grep -q 'no es propietario de: meeting (de postgres)'; echo $?)"
espera "…y el esquema queda idéntico" "$([ "$(huella ${B}7)" = "$h0" ]; echo $?)"
salida=$(aplica ${B}7 postgres "$M107"); rc=$?
espera "…y el superusuario, a mano, sí la aplica (runbook §4.2)" "$([ $rc -eq 0 ] && [ "$(forzadas ${B}7)" = "7" ] && [ "$(disparador ${B}7)" = "1" ]; echo $?)"

echo "════ datos válidos: aplica, dos veces, sin perder filas ════"
clonar ${B}0 ${B}8 >/dev/null
antes=$(filas ${B}8)
salida=$(aplica ${B}8 vt_migrator "$M107"); r1=$?
espera "…el aviso cuenta los documentos con sujeto y ningún huérfano" "$(echo "$salida" | grep -qE "0107: [1-9][0-9]* documento\(s\) con sujeto, ninguno de un sujeto de otra organización; 0 cuelgan"; echo $?)"
aplica ${B}8 vt_migrator "$M107" >/dev/null || r1=1
espera "0107, y otra vez, como vt_migrator: rc 0" "$r1"
espera "no se pierde ninguna fila ($antes)" "$([ "$(filas ${B}8)" = "$antes" ]; echo $?)"
espera "las siete tablas forzadas" "$([ "$(forzadas ${B}8)" = "7" ]; echo $?)"
espera "un solo disparador" "$([ "$(disparador ${B}8)" = "1" ]; echo $?)"
espera "control: vt_migrator sin inquilino vuelve a ver 0 documentos" "$([ "$(como_mig ${B}8 'SELECT count(*) FROM file_asset')" = "0" ]; echo $?)"

echo "════ la suite sobre la cadena SIN la 0107 (HEAD de #335) sale en rojo ════"
c=$(cambian ${B}0); echo "   HEAD → cambian: $c"
espera "sin la 0107 dan FALLA 30 casos: E1-E3, X (7), N (6), S (5), R.rls-disparador y P (8)" \
  "$([ "$(echo "$c" | wc -w)" = "30" ] && echo "$c" | grep -q '374-X.convenio' && echo "$c" | grep -q '374-N.item' && echo "$c" | grep -q '374-S.admisibilidad'; echo $?)"

echo "════ mutaciones de control de la suite ════"
base_v=$(veredictos ${B}8 | sort)
espera "sin mutar, la suite da todo PASA ($(echo "$base_v" | grep -c '^PASA'))" "$(echo "$base_v" | grep -q '^FALLA'; [ $? -ne 0 ]; echo $?)"
# La función mutada como superusuario, sobre un clon: $2 sustituye cada
# «AND s.organization_id = NEW.organization_id» (y la del ítem).
funcion() { reemplaza_fun "$2" | sup "$1" -q -v ON_ERROR_STOP=1 >/dev/null; }
reemplaza_fun() { sed -n '/^CREATE OR REPLACE FUNCTION vt_file_asset_sujeto_valido/,/^\$\$;/p' "$M107" | python3 -c 'import sys; s=sys.stdin.read(); exec(sys.argv[1]); sys.stdout.write(s)' "$1"; }
mutacion() { # nombre, esperado, preparación…
  local nombre="$1" esperado="$2"; shift 2
  clonar ${B}8 ${B}m >/dev/null
  "$@"
  local c; c=$(cambian ${B}m); echo "   $nombre → cambian: ${c:-(ninguno)}"
  espera "$nombre cambia exactamente: $esperado" "$([ "$c" = "$esperado" ]; echo $?)"
}
mutacion mO "374-S.admisibilidad 374-P.super-alta 374-P.super-organizacion 374-P.dos-pasos 374-P.on-conflict " \
  funcion ${B}m "s=s.replace('AND s.organization_id = NEW.organization_id','').replace('AND a.organization_id = NEW.organization_id','')"
mutacion mA "374-S.admisibilidad " \
  funcion ${B}m "s=s.replace('AND s.organization_id = NEW.organization_id',\"AND (s.organization_id = NEW.organization_id OR COALESCE(current_setting('vt.alcance', true), '') <> '')\")"
mutacion mI "374-E1 374-P.reapunta 374-P.super-organizacion 374-P.super-inexistente 374-P.dos-pasos 374-P.on-conflict " \
  sup ${B}m -q -c "DROP TRIGGER file_asset_sujeto_valido ON file_asset" -c "CREATE TRIGGER file_asset_sujeto_valido BEFORE INSERT ON file_asset FOR EACH ROW WHEN (NEW.subject_type IS NOT NULL AND NEW.need_id IS NULL) EXECUTE FUNCTION vt_file_asset_sujeto_valido()"
mutacion mW "374-E1 374-R.dos-duenos-cruzado " \
  sup ${B}m -q -c "DROP TRIGGER file_asset_sujeto_valido ON file_asset" -c "CREATE TRIGGER file_asset_sujeto_valido BEFORE INSERT OR UPDATE OF subject_type, subject_id, organization_id ON file_asset FOR EACH ROW WHEN (NEW.subject_type IS NOT NULL) EXECUTE FUNCTION vt_file_asset_sujeto_valido()"
mutacion mT "374-E3 374-X.proyecto 374-N.proyecto 374-P.alta-cruzada " \
  funcion ${B}m "s=s.replace(\"  ELSIF NEW.subject_type = 'project' THEN\n    PERFORM 1 FROM public.project s\n     WHERE s.id = NEW.subject_id AND s.organization_id = NEW.organization_id;\n\",'')"
mutacion mD "374-E2 " \
  funcion ${B}m "s=s.replace('LANGUAGE plpgsql AS','LANGUAGE plpgsql SECURITY DEFINER AS')"
clonar ${B}8 ${B}m >/dev/null
# mP: el desafío d3 de la suite sin enviar: el operador ya no lo lee.
salida=$(sed "s/'Desafío de a3, enviado', 'Objetivo', 'Alcance', 'submitted')/'Desafío de a3, enviado', 'Objetivo', 'Alcance', 'draft')/" "$SUITE" \
  | docker exec -i "$CONT" psql -U postgres -d ${B}m -X -f - 2>&1); rc=$?
espera "mP (d3 sin enviar): la precondición ABORTA la suite (rc ≠ 0) antes de los casos" \
  "$([ $rc -ne 0 ] && echo "$salida" | grep -q 'precondición' && ! echo "$salida" | grep -q '374-A.desafio'; echo $?)"

for b in 0 1 2 3 4 5 6 7 8 m; do borrar ${B}$b; done
echo "prueba de la 0107: $fallan fallan | $pasan pasan"
[ "$fallan" -eq 0 ]
