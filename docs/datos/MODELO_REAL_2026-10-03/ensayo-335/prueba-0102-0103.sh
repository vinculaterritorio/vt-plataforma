#!/usr/bin/env bash
# Prueba de las migraciones SELLADAS 0102 y 0103 (#335, etapa 2.2, pieza 1) sobre
# la cadena actual (87 migraciones, hasta la 0101) — 15-10-2026.
#
# Lo que una migración «que aplicó sin error» no dice:
#   H-1   con una fila violadora dentro, el paso ABORTA, la NOMBRA y deja el
#         esquema exactamente como estaba (huella del volcado), con las tablas
#         forzadas y la fila en su sitio;
#   I-25  la forma ingenua —ADD CONSTRAINT a secas, o NOT VALID + VALIDATE,
#         como vt_migrator con la RLS forzada— entra con la violadora dentro:
#         es el falso verde que la 0102 evita;
#   N-2   con la tabla a nombre de otro propietario, aborta diciendo de quién;
#   y que sobre datos válidos aplican, dos veces, sin perder filas.
# Además, tres mutaciones de control de la suite db/tests/m03-el-desafio-es-de-su-necesidad.sql:
#   m8  sin la clave compuesta; m4 sin need_id inmutable; m5p índice parcial (§4.2)
# y qué veredictos cambia cada una.
#
# uso: prueba-0102-0103.sh <plantilla>
#   <plantilla>: base con las 87 migraciones y las semillas de desarrollo,
#   p. ej. una copia de vt_ci_modulos (`. lib.sh; clonar …` no la crea: vt_ci_*
#   no es vt_335_*; hazla con CREATE DATABASE vt_335_h TEMPLATE vt_ci_modulos).
#   Sólo escribe en bases vt_335_q*, que crea y borra.
set -uo pipefail
. "${LIB_335:-$(dirname "${BASH_SOURCE[0]}")/lib.sh}"
# lib.sh calcula la raíz con tres «..» (la carpeta vivía fuera del árbol): aquí son cuatro.
REPO="${REPO_335:-$(cd "$F2/../../../.." && pwd)}"
PLANTILLA="${1:?uso: prueba-0102-0103.sh <plantilla vt_335_*>}"; solo335 "$PLANTILLA"
M="$REPO/db/migrations"
M102=$(ls "$M"/0102_*.sql); M103=$(ls "$M"/0103_*.sql)
SUITE="$REPO/db/tests/m03-el-desafio-es-de-su-necesidad.sql"
B=vt_335_q
pasan=0; fallan=0
si()  { pasan=$((pasan+1));  echo "   PASA  $1"; }
no()  { fallan=$((fallan+1)); echo "   FALLA $1"; }
espera() { if [ "$2" = "0" ]; then si "$1"; else no "$1"; fi; }
huella() { docker exec -i "$CONT" pg_dump -U postgres -s -d "$1" | grep -vE '^\\(un)?restrict ' | sha256sum | cut -c1-16; }
aplica() { solo335 "$1"; docker exec -i "$CONT" psql -U "$2" -d "$1" -X -q -v ON_ERROR_STOP=1 -f - < "$3" 2>&1; }
uno() { sup "$1" -tAc "$2" | tr -d '[:space:]'; }
forzadas() { uno "$1" "SELECT count(*) FROM pg_class WHERE oid IN ('public.need'::regclass,'public.challenge'::regclass) AND relforcerowsecurity"; }
veredictos() { sup "$1" -f - < "$SUITE" 2>/dev/null | grep -oE '^ (PASA|FALLA) +335-[^ ]+' | sed 's/^ //; s/  */ /'; }

# Plantilla con datos VÁLIDOS en cantidad: sobre dos filas el recuento no
# distingue «miró y está limpio» de «no miró». Sólo empresas registran (0085).
clonar "$PLANTILLA" ${B}0 >/dev/null
sup ${B}0 -q -v ON_ERROR_STOP=1 <<'SQL' || exit 1
INSERT INTO need (organization_id, created_by, title, status)
  SELECT o.id, (SELECT id FROM vt_identity ORDER BY id LIMIT 1), 'Ensayo 0102 · ' || g,
         CASE WHEN g % 2 = 0 THEN 'converted' ELSE 'draft' END
    FROM organization o, generate_series(1, 20) g WHERE o.kind = 'empresa';
INSERT INTO challenge (organization_id, need_id, created_by, title)
  SELECT n.organization_id, n.id, n.created_by, 'Desafío de ' || n.title
    FROM need n WHERE n.title LIKE 'Ensayo 0102 · %' AND n.status = 'converted';
INSERT INTO challenge (organization_id, need_id, created_by, title)
  SELECT o.id, NULL, (SELECT id FROM vt_identity ORDER BY id LIMIT 1), 'Directo 0102'
    FROM organization o WHERE o.kind = 'empresa';
SQL
echo "plantilla ${B}0: $(uno ${B}0 'SELECT count(*) FROM need') necesidades, $(uno ${B}0 'SELECT count(*) FROM challenge WHERE need_id IS NOT NULL') desafíos con necesidad, $(uno ${B}0 'SELECT count(*) FROM challenge WHERE need_id IS NULL') directos; todos válidos; $(uno ${B}0 'SELECT count(*) FROM schema_migration') recibos"

echo "════ 0102 con un desafío cruzado (H-1, I-25) ════"
clonar ${B}0 ${B}1 >/dev/null
sup ${B}1 -q -v ON_ERROR_STOP=1 -c "INSERT INTO challenge (id, organization_id, need_id, created_by, title)
  SELECT 'b3350000-0000-4000-8000-0000000c0001', o.id, n.id, n.created_by, 'VIOLADORA 0102'
    FROM need n JOIN organization o ON o.id <> n.organization_id AND o.kind = 'empresa'
   WHERE n.title LIKE 'Ensayo 0102 · %' AND NOT EXISTS (SELECT 1 FROM challenge c WHERE c.need_id = n.id)
   ORDER BY n.id, o.id LIMIT 1" || exit 1
espera "control: vt_migrator sin inquilino ve 0 desafíos (la RLS forzada lo ciega)" \
  "$([ "$(docker exec -i $CONT psql -U vt_migrator -d ${B}1 -X -tAc 'SELECT count(*) FROM challenge' | tr -d '[:space:]')" = "0" ]; echo $?)"
h0=$(huella ${B}1)
salida=$(aplica ${B}1 vt_migrator "$M102"); rc=$?
echo "$salida" | grep -E "ERROR|DETAIL" | sed 's/^/      │ /' | cut -c1-240
espera "0102 aborta (rc ≠ 0)" "$([ $rc -ne 0 ]; echo $?)"
espera "…y nombra el desafío violador" "$(echo "$salida" | grep -q 'b3350000-0000-4000-8000-0000000c0001'; echo $?)"
espera "…con SQLSTATE de clave foránea y el mensaje de la 0102" "$(echo "$salida" | grep -q '0102: 1 desafío(s) nombran una necesidad'; echo $?)"
espera "el esquema queda idéntico (huella del volcado)" "$([ "$(huella ${B}1)" = "$h0" ]; echo $?)"
espera "need y challenge siguen forzadas" "$([ "$(forzadas ${B}1)" = "2" ]; echo $?)"
espera "la violadora sigue ahí (no se corrige nada)" "$([ "$(uno ${B}1 "SELECT count(*) FROM challenge WHERE id = 'b3350000-0000-4000-8000-0000000c0001'")" = "1" ]; echo $?)"

echo "════ control: la forma ingenua da el falso verde (por eso la 0102 no la usa) ════"
clonar ${B}1 ${B}2 >/dev/null
salida=$(docker exec -i $CONT psql -U vt_migrator -d ${B}2 -X -q -v ON_ERROR_STOP=1 -c "ALTER TABLE challenge ADD CONSTRAINT ingenua FOREIGN KEY (need_id, organization_id) REFERENCES need (id, organization_id)" 2>&1); rc=$?
espera "ADD CONSTRAINT a secas, como vt_migrator con la RLS forzada: ENTRA con la violadora dentro" "$([ $rc -eq 0 ]; echo $?)"
espera "…y queda convalidated = t (falso verde H-1)" "$([ "$(uno ${B}2 "SELECT convalidated FROM pg_constraint WHERE conname = 'ingenua'")" = "t" ]; echo $?)"
clonar ${B}1 ${B}3 >/dev/null
salida=$(docker exec -i $CONT psql -U vt_migrator -d ${B}3 -X -q -v ON_ERROR_STOP=1 -c "ALTER TABLE challenge ADD CONSTRAINT ingenua FOREIGN KEY (need_id, organization_id) REFERENCES need (id, organization_id) NOT VALID" -c "ALTER TABLE challenge VALIDATE CONSTRAINT ingenua" 2>&1); rc=$?
espera "NOT VALID + VALIDATE como vt_migrator: ENTRA y valida sin mirar (W1, I-25)" "$([ $rc -eq 0 ] && [ "$(uno ${B}3 "SELECT convalidated FROM pg_constraint WHERE conname = 'ingenua'")" = "t" ]; echo $?)"

echo "════ 0103 con una necesidad con dos desafíos, uno CERRADO (I-23) ════"
clonar ${B}0 ${B}4 >/dev/null
aplica ${B}4 vt_migrator "$M102" >/dev/null || { no "la 0102 no aplicó sobre datos válidos"; }
dup=$(uno ${B}4 "SELECT n.id FROM need n JOIN challenge c ON c.need_id = n.id WHERE n.title LIKE 'Ensayo 0102 · %' ORDER BY n.id LIMIT 1")
sup ${B}4 -q -v ON_ERROR_STOP=1 -c "INSERT INTO challenge (id, organization_id, need_id, created_by, title, status, closed_at, closed_by, closure_reason)
  SELECT 'b3350000-0000-4000-8000-0000000c0002', n.organization_id, n.id, n.created_by, 'Segundo, cerrado', 'closed', now(), n.created_by, 'Ensayo de la 0103'
    FROM need n WHERE n.id = '$dup'" || exit 1
h0=$(huella ${B}4)
salida=$(aplica ${B}4 vt_migrator "$M103"); rc=$?
echo "$salida" | grep -E "ERROR|DETAIL" | sed 's/^/      │ /' | cut -c1-240
espera "0103 aborta: el incondicional cuenta también el cerrado" "$([ $rc -ne 0 ]; echo $?)"
espera "…y nombra la necesidad y sus dos desafíos" "$(echo "$salida" | grep -q "$dup" && echo "$salida" | grep -q 'b3350000-0000-4000-8000-0000000c0002'; echo $?)"
espera "el esquema queda idéntico" "$([ "$(huella ${B}4)" = "$h0" ]; echo $?)"
espera "challenge sigue forzada" "$([ "$(forzadas ${B}4)" = "2" ]; echo $?)"

echo "════ 0103 sin la 0102 ════"
clonar ${B}0 ${B}5 >/dev/null
salida=$(aplica ${B}5 vt_migrator "$M103"); rc=$?
espera "0103 aborta y dice que falta la 0102" "$([ $rc -ne 0 ] && echo "$salida" | grep -q 'falta la 0102'; echo $?)"

echo "════ N-2: challenge de otro propietario ════"
clonar ${B}0 ${B}6 >/dev/null
sup ${B}6 -q -c "ALTER TABLE challenge OWNER TO postgres" >/dev/null
h0=$(huella ${B}6)
salida=$(aplica ${B}6 vt_migrator "$M102"); rc=$?
espera "0102 aborta diciendo de quién es la tabla" "$([ $rc -ne 0 ] && echo "$salida" | grep -q 'no es propietario de: challenge (de postgres)'; echo $?)"
espera "…y el esquema queda idéntico" "$([ "$(huella ${B}6)" = "$h0" ]; echo $?)"
salida=$(aplica ${B}6 vt_migrator "$M103"); rc=$?
espera "0103 aborta diciendo de quién es la tabla" "$([ $rc -ne 0 ] && echo "$salida" | grep -q 'no es propietario de challenge (de postgres)'; echo $?)"

echo "════ datos válidos: aplican, dos veces, sin perder filas ════"
clonar ${B}0 ${B}7 >/dev/null
antes="$(uno ${B}7 'SELECT count(*) FROM need')/$(uno ${B}7 'SELECT count(*) FROM challenge')"
r1=0; for f in "$M102" "$M103" "$M102" "$M103"; do aplica ${B}7 vt_migrator "$f" >/dev/null || r1=1; done
espera "0102 y 0103, y otra vez las dos, como vt_migrator: rc 0" "$r1"
espera "no se pierde ninguna fila ($antes)" "$([ "$(uno ${B}7 'SELECT count(*) FROM need')/$(uno ${B}7 'SELECT count(*) FROM challenge')" = "$antes" ]; echo $?)"
espera "need y challenge forzadas" "$([ "$(forzadas ${B}7)" = "2" ]; echo $?)"
espera "control: vt_migrator sin inquilino vuelve a ver 0 desafíos" \
  "$([ "$(docker exec -i $CONT psql -U vt_migrator -d ${B}7 -X -tAc 'SELECT count(*) FROM challenge' | tr -d '[:space:]')" = "0" ]; echo $?)"

echo "════ mutaciones de control de la suite ════"
base_v=$(veredictos ${B}7 | sort)
espera "sin mutar, la suite da todo PASA ($(echo "$base_v" | grep -c '^PASA'))" "$(echo "$base_v" | grep -q '^FALLA'; [ $? -ne 0 ]; echo $?)"
mutar() { # mutar <etiqueta> <sql>
  clonar ${B}7 ${B}m >/dev/null
  sup ${B}m -q -v ON_ERROR_STOP=1 -c "$2" >/dev/null || { no "$1: la mutación no se aplicó"; return; }
  local cambia; cambia=$(veredictos ${B}m | grep '^FALLA' | awk '{print $2}' | tr '\n' ' ')
  echo "   $1 → cambian: ${cambia:-(ninguno)}"
  echo "$cambia"
}
c=$(mutar m8 "ALTER TABLE challenge DROP CONSTRAINT challenge_need_misma_organizacion" | tail -1); echo "   → ${c:-(ninguno)}"
espera "m8 (sin clave compuesta) cambia exactamente E1, F1.o, F1.q, F1.q2, F1.o2" "$([ "$c" = "335-E1 335-F1.o 335-F1.q 335-F1.q2 335-F1.o2 " ]; echo $?)"
c=$(mutar m4 "DROP TRIGGER challenge_need_id_inmutable ON challenge" | tail -1); echo "   → ${c:-(ninguno)}"
espera "m4 (need_id mutable) cambia exactamente E2, F1.h, F1.i, F1.k, F1.m, F1.s, F1.t" "$([ "$c" = "335-E2 335-F1.h 335-F1.i 335-F1.k 335-F1.m 335-F1.s 335-F1.t " ]; echo $?)"
c=$(mutar m5p "DROP INDEX challenge_una_conversion_por_necesidad; CREATE UNIQUE INDEX challenge_una_conversion_por_necesidad ON challenge (need_id) WHERE need_id IS NOT NULL AND status <> 'closed'" | tail -1); echo "   → ${c:-(ninguno)}"
espera "m5p (índice parcial de §4.2) cambia exactamente E3 y F2.d" "$([ "$c" = "335-E3 335-F2.d " ]; echo $?)"
c=$(mutar m0 "DROP INDEX challenge_una_conversion_por_necesidad" | tail -1); echo "   → ${c:-(ninguno)}"
espera "m0 (sin índice) cambia E3, F2.i, F2.a, F2.d, F2.e" "$([ "$c" = "335-E3 335-F2.i 335-F2.a 335-F2.d 335-F2.e " ]; echo $?)"

for b in 0 1 2 3 4 5 6 7 m; do borrar ${B}$b; done
echo "prueba de la 0102 y la 0103: $fallan fallan | $pasan pasan"
[ "$fallan" -eq 0 ]
