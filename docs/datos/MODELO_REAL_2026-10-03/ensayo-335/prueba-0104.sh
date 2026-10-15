#!/usr/bin/env bash
# Prueba de la migración SELLADA 0104 (#335, etapa 2.2, pieza 2, SB-3) sobre la
# cadena actual (89 migraciones, hasta la 0103) — 15-10-2026.
#
# Lo que una migración «que aplicó sin error» no dice:
#   H-1   con un documento cruzado dentro, el paso ABORTA, lo NOMBRA (sólo
#         identificadores: el nombre del fichero puede llevar datos personales y
#         no sale), y deja el esquema exactamente como estaba (huella del
#         volcado), con las tablas forzadas y la fila en su sitio;
#   I-25  la forma ingenua —ADD CONSTRAINT a secas, o NOT VALID + VALIDATE,
#         como vt_migrator con la RLS forzada— entra con la violadora dentro;
#   N-2   con la tabla a nombre de otro propietario, aborta diciendo de quién;
#   y que sobre datos válidos aplica, dos veces, sin perder filas.
# Mutaciones de control de la MIGRACIÓN (qué pieza sostiene qué):
#   sin el `NO FORCE` de file_asset → el cable trampa (`row_security = off`) da error;
#   sin el recuento → aborta igual por la validación real de la clave (23503), sin nombrar;
#   sin reponer el FORCE → la postcondición aborta.
# Mutaciones de control de la SUITE db/tests/m03-el-documento-es-de-su-necesidad.sql:
#   m9  sin la clave compuesta: qué veredictos cambia;
#   mC  la clave con ON UPDATE CASCADE: el lado referenciado (OBS-1 de la pieza 2);
#   mR  la universidad sin región declarada: la precondición aborta la suite.
#
# uso: prueba-0104.sh <plantilla>
#   <plantilla>: base vt_335_* con las 89 migraciones y las semillas de
#   desarrollo, p. ej. `CREATE DATABASE vt_335_h TEMPLATE vt_ci_modulos`.
#   Sólo escribe en bases vt_335_r*, que crea y borra.
set -uo pipefail
. "${LIB_335:-$(dirname "${BASH_SOURCE[0]}")/lib.sh}"
# lib.sh calcula la raíz con tres «..» (la carpeta vivía fuera del árbol): aquí son cuatro.
REPO="${REPO_335:-$(cd "$F2/../../../.." && pwd)}"
PLANTILLA="${1:?uso: prueba-0104.sh <plantilla vt_335_*>}"; solo335 "$PLANTILLA"
M104=$(ls "$REPO"/db/migrations/0104_*.sql)
SUITE="$REPO/db/tests/m03-el-documento-es-de-su-necesidad.sql"
B=vt_335_r
pasan=0; fallan=0
si()  { pasan=$((pasan+1));  echo "   PASA  $1"; }
no()  { fallan=$((fallan+1)); echo "   FALLA $1"; }
espera() { if [ "$2" = "0" ]; then si "$1"; else no "$1"; fi; }
huella() { docker exec -i "$CONT" pg_dump -U postgres -s -d "$1" | grep -vE '^\\(un)?restrict ' | sha256sum | cut -c1-16; }
aplica() { solo335 "$1"; docker exec -i "$CONT" psql -U "$2" -d "$1" -X -q -v ON_ERROR_STOP=1 -f - < "$3" 2>&1; }
uno() { sup "$1" -tAc "$2" | tr -d '[:space:]'; }
forzadas() { uno "$1" "SELECT count(*) FROM pg_class WHERE oid IN ('public.need'::regclass,'public.file_asset'::regclass) AND relforcerowsecurity"; }
como_mig() { docker exec -i "$CONT" psql -U vt_migrator -d "$1" -X -tAc "$2" | tr -d '[:space:]'; }
veredictos() { sup "$1" -f - < "$SUITE" 2>/dev/null | grep -oE '^ (PASA|FALLA) +336-[^ ]+' | sed 's/^ //; s/  */ /'; }
# Una variante de la 0104 con una línea quitada o cambiada (sed), aplicada como vt_migrator.
mutada() { sed -E "$2" "$M104" | docker exec -i "$CONT" psql -U vt_migrator -d "$1" -X -q -v ON_ERROR_STOP=1 -f - 2>&1; }

VIOL='b3360000-0000-4000-8000-0000000f0001'
NOMBRE_PERSONAL='Informe-de-Juana-Perez-RUT-11111111-1.txt'

# Plantilla con datos VÁLIDOS en cantidad: sobre dos filas el recuento no
# distingue «miró y está limpio» de «no miró». Sólo empresas registran (0085).
clonar "$PLANTILLA" ${B}0 >/dev/null
sup ${B}0 -q -v ON_ERROR_STOP=1 <<'SQL' || exit 1
INSERT INTO need (organization_id, created_by, title, status)
  SELECT o.id, (SELECT id FROM vt_identity ORDER BY id LIMIT 1), 'Ensayo 0104 · ' || g,
         CASE WHEN g % 2 = 0 THEN 'converted' ELSE 'draft' END
    FROM organization o, generate_series(1, 20) g WHERE o.kind = 'empresa';
INSERT INTO file_asset (organization_id, need_id, uploaded_by, file_name, mime_type, size_bytes, content)
  SELECT n.organization_id, n.id, n.created_by, 'doc.txt', 'text/plain', 3, 'abc'
    FROM need n WHERE n.title LIKE 'Ensayo 0104 · %';
INSERT INTO challenge (organization_id, need_id, created_by, title)
  SELECT o.id, NULL, (SELECT id FROM vt_identity ORDER BY id LIMIT 1), 'Directo 0104 · ' || g
    FROM organization o, generate_series(1, 5) g WHERE o.kind = 'empresa';
INSERT INTO file_asset (organization_id, need_id, subject_type, subject_id, uploaded_by, file_name, mime_type, size_bytes, content)
  SELECT c.organization_id, NULL, 'challenge', c.id, c.created_by, 'del-desafio.txt', 'text/plain', 3, 'abc'
    FROM challenge c;
SQL
echo "plantilla ${B}0: $(uno ${B}0 'SELECT count(*) FROM need') necesidades, $(uno ${B}0 'SELECT count(*) FROM file_asset WHERE need_id IS NOT NULL') documentos de necesidad, $(uno ${B}0 'SELECT count(*) FROM file_asset WHERE need_id IS NULL') de otro sujeto; todos válidos; $(uno ${B}0 'SELECT count(*) FROM schema_migration') recibos"

echo "════ 0104 con un documento cruzado (H-1, I-25) ════"
clonar ${B}0 ${B}1 >/dev/null
sup ${B}1 -q -v ON_ERROR_STOP=1 -c "INSERT INTO file_asset (id, organization_id, need_id, uploaded_by, file_name, mime_type, size_bytes, content)
  SELECT '$VIOL', o.id, n.id, n.created_by, '$NOMBRE_PERSONAL', 'text/plain', 3, 'abc'
    FROM need n JOIN organization o ON o.id <> n.organization_id AND o.kind = 'empresa'
   WHERE n.title LIKE 'Ensayo 0104 · %' ORDER BY n.id, o.id LIMIT 1" || exit 1
espera "control: vt_migrator sin inquilino ve 0 documentos (la RLS forzada lo ciega)" \
  "$([ "$(como_mig ${B}1 'SELECT count(*) FROM file_asset')" = "0" ]; echo $?)"
h0=$(huella ${B}1)
salida=$(aplica ${B}1 vt_migrator "$M104"); rc=$?
echo "$salida" | grep -E "ERROR|DETAIL" | sed 's/^/      │ /' | cut -c1-240
espera "0104 aborta (rc ≠ 0)" "$([ $rc -ne 0 ]; echo $?)"
espera "…y nombra el documento violador" "$(echo "$salida" | grep -q "$VIOL"; echo $?)"
espera "…con el mensaje de la 0104" "$(echo "$salida" | grep -q '0104: 1 documento(s) nombran una necesidad'; echo $?)"
espera "…y NO saca el nombre del fichero (puede llevar datos personales)" "$(echo "$salida" | grep -q 'Juana'; [ $? -ne 0 ]; echo $?)"
espera "el esquema queda idéntico (huella del volcado)" "$([ "$(huella ${B}1)" = "$h0" ]; echo $?)"
espera "need y file_asset siguen forzadas" "$([ "$(forzadas ${B}1)" = "2" ]; echo $?)"
espera "la violadora sigue ahí (no se corrige ni se borra)" "$([ "$(uno ${B}1 "SELECT count(*) FROM file_asset WHERE id = '$VIOL'")" = "1" ]; echo $?)"

echo "════ control: la forma ingenua da el falso verde (por eso la 0104 no la usa) ════"
clonar ${B}1 ${B}2 >/dev/null
docker exec -i $CONT psql -U vt_migrator -d ${B}2 -X -q -v ON_ERROR_STOP=1 -c "ALTER TABLE file_asset ADD CONSTRAINT ingenua FOREIGN KEY (need_id, organization_id) REFERENCES need (id, organization_id)" >/dev/null 2>&1; rc=$?
espera "ADD CONSTRAINT a secas, como vt_migrator con la RLS forzada: ENTRA con la violadora dentro" "$([ $rc -eq 0 ]; echo $?)"
espera "…y queda convalidated = t (falso verde H-1, V4)" "$([ "$(uno ${B}2 "SELECT convalidated FROM pg_constraint WHERE conname = 'ingenua'")" = "t" ]; echo $?)"
clonar ${B}1 ${B}3 >/dev/null
docker exec -i $CONT psql -U vt_migrator -d ${B}3 -X -q -v ON_ERROR_STOP=1 -c "ALTER TABLE file_asset ADD CONSTRAINT ingenua FOREIGN KEY (need_id, organization_id) REFERENCES need (id, organization_id) NOT VALID" -c "ALTER TABLE file_asset VALIDATE CONSTRAINT ingenua" >/dev/null 2>&1; rc=$?
espera "NOT VALID + VALIDATE como vt_migrator: ENTRA y valida sin mirar (W1, I-25)" "$([ $rc -eq 0 ] && [ "$(uno ${B}3 "SELECT convalidated FROM pg_constraint WHERE conname = 'ingenua'")" = "t" ]; echo $?)"

echo "════ mutaciones de la migración, sobre la base con la violadora ════"
clonar ${B}1 ${B}4 >/dev/null
salida=$(mutada ${B}4 '/^ALTER TABLE file_asset NO FORCE ROW LEVEL SECURITY;/d'); rc=$?
espera "sin el NO FORCE de file_asset: el cable trampa da error (no cero filas)" "$([ $rc -ne 0 ] && echo "$salida" | grep -q 'row-level security'; echo $?)"
clonar ${B}1 ${B}5 >/dev/null
salida=$(mutada ${B}5 '/^DO \$datos\$/,/^\$datos\$;/d'); rc=$?
espera "sin el recuento: aborta igual, por la validación real de la clave (23503), sin nombrar el documento" \
  "$([ $rc -ne 0 ] && echo "$salida" | grep -q 'violates foreign key constraint "file_asset_need_misma_organizacion"' && ! echo "$salida" | grep -q '0104: 1 documento'; echo $?)"
espera "…y el esquema queda idéntico" "$([ "$(huella ${B}5)" = "$(huella ${B}1)" ]; echo $?)"
clonar ${B}0 ${B}6 >/dev/null
salida=$(mutada ${B}6 '/^ALTER TABLE file_asset FORCE ROW LEVEL SECURITY;/d'); rc=$?
espera "sin reponer el FORCE de file_asset: la postcondición aborta" "$([ $rc -ne 0 ] && echo "$salida" | grep -q '0104: postcondición: quedaron sin RLS habilitada y forzada: file_asset'; echo $?)"
espera "…y file_asset sigue forzada" "$([ "$(forzadas ${B}6)" = "2" ]; echo $?)"

echo "════ N-2: file_asset de otro propietario ════"
clonar ${B}0 ${B}7 >/dev/null
sup ${B}7 -q -c "ALTER TABLE file_asset OWNER TO postgres" >/dev/null
h0=$(huella ${B}7)
salida=$(aplica ${B}7 vt_migrator "$M104"); rc=$?
espera "0104 aborta diciendo de quién es la tabla" "$([ $rc -ne 0 ] && echo "$salida" | grep -q 'no es propietario de: file_asset (de postgres)'; echo $?)"
espera "…y el esquema queda idéntico" "$([ "$(huella ${B}7)" = "$h0" ]; echo $?)"
salida=$(aplica ${B}7 postgres "$M104"); rc=$?
espera "…y el superusuario, a mano, sí la aplica (runbook §4.2)" "$([ $rc -eq 0 ] && [ "$(forzadas ${B}7)" = "2" ]; echo $?)"

echo "════ datos válidos: aplica, dos veces, sin perder filas ════"
clonar ${B}0 ${B}8 >/dev/null
antes="$(uno ${B}8 'SELECT count(*) FROM need')/$(uno ${B}8 'SELECT count(*) FROM file_asset')"
r1=0; for f in "$M104" "$M104"; do aplica ${B}8 vt_migrator "$f" >/dev/null || r1=1; done
espera "0104, y otra vez, como vt_migrator: rc 0" "$r1"
espera "no se pierde ninguna fila ($antes)" "$([ "$(uno ${B}8 'SELECT count(*) FROM need')/$(uno ${B}8 'SELECT count(*) FROM file_asset')" = "$antes" ]; echo $?)"
espera "need y file_asset forzadas" "$([ "$(forzadas ${B}8)" = "2" ]; echo $?)"
espera "una sola clave file_asset_need_misma_organizacion" "$([ "$(uno ${B}8 "SELECT count(*) FROM pg_constraint WHERE conname = 'file_asset_need_misma_organizacion'")" = "1" ]; echo $?)"
espera "control: vt_migrator sin inquilino vuelve a ver 0 documentos" "$([ "$(como_mig ${B}8 'SELECT count(*) FROM file_asset')" = "0" ]; echo $?)"

echo "════ mutaciones de control de la suite ════"
base_v=$(veredictos ${B}8 | sort)
espera "sin mutar, la suite da todo PASA ($(echo "$base_v" | grep -c '^PASA'))" "$(echo "$base_v" | grep -q '^FALLA'; [ $? -ne 0 ]; echo $?)"
clonar ${B}8 ${B}m >/dev/null
sup ${B}m -q -v ON_ERROR_STOP=1 -c "ALTER TABLE file_asset DROP CONSTRAINT file_asset_need_misma_organizacion" >/dev/null
c=$(veredictos ${B}m | grep '^FALLA' | awk '{print $2}' | tr '\n' ' '); echo "   m9 → cambian: ${c:-(ninguno)}"
espera "m9 (sin clave compuesta) cambia exactamente E1, F3.d, F3.d2, F3.e, F3.e2, F3.f, F3.j, F3.k, F3.l, F3.m" \
  "$([ "$c" = "336-E1 336-F3.d 336-F3.d2 336-F3.e 336-F3.e2 336-F3.f 336-F3.j 336-F3.k 336-F3.l 336-F3.m " ]; echo $?)"
clonar ${B}8 ${B}m >/dev/null
# mC (OBS-1, pieza 3): la misma clave con ON UPDATE CASCADE. Mover la necesidad
# arrastraría sus documentos a la otra organización sin que nada lo rechace.
sup ${B}m -q -v ON_ERROR_STOP=1 -c "ALTER TABLE file_asset DROP CONSTRAINT file_asset_need_misma_organizacion" \
  -c "ALTER TABLE file_asset ADD CONSTRAINT file_asset_need_misma_organizacion FOREIGN KEY (need_id, organization_id) REFERENCES need (id, organization_id) ON UPDATE CASCADE" >/dev/null
c=$(veredictos ${B}m | grep '^FALLA' | awk '{print $2}' | tr '\n' ' '); echo "   mC → cambian: ${c:-(ninguno)}"
espera "mC (ON UPDATE CASCADE) cambia exactamente E1 y F3.l (mover la necesidad)" \
  "$([ "$c" = "336-E1 336-F3.l " ]; echo $?)"
clonar ${B}8 ${B}m >/dev/null
# mR: la siembra de la suite declara la región; aquí se la quita a la universidad B.
salida=$(sed "s/(:'ORG_B', 'Universidad B de la suite 336', 'universidad', 'Ñuble')/(:'ORG_B', 'Universidad B de la suite 336', 'universidad', NULL)/" "$SUITE" \
  | docker exec -i "$CONT" psql -U postgres -d ${B}m -X -f - 2>&1); rc=$?
espera "mR (universidad sin región): la precondición ABORTA la suite (rc ≠ 0) antes de los casos F3" \
  "$([ $rc -ne 0 ] && echo "$salida" | grep -q 'precondición' && ! echo "$salida" | grep -q '336-F3.a'; echo $?)"

for b in 0 1 2 3 4 5 6 7 8 m; do borrar ${B}$b; done
echo "prueba de la 0104: $fallan fallan | $pasan pasan"
[ "$fallan" -eq 0 ]
