#!/usr/bin/env bash
# Prueba de las PROPIAS migraciones del ensayo de #335 (fase 2).
#
# Una suite de db/tests corre sobre una base ya migrada y no puede aplicar un
# fichero; esto sí. Para cada paso comprueba lo que una migración que «aplicó
# sin error» no dice:
#   H-1  con una fila violadora ya dentro, el paso ABORTA, la nombra y deja el
#        esquema exactamente como estaba;
#   N-2  con la tabla a nombre de otro propietario, el paso ABORTA y no cambia
#        nada (un REVOKE de quien no es propietario puede no revocar y salir con 0);
#   y, de control, que la forma ingenua de cada paso da el falso verde, y que
#   cada mutación del borrador sigue abortando por otra vía.
#
# uso: prueba-migraciones.sh
#   Necesita las plantillas vt_335_h0 (migrada hasta la 0083, sin semillas) y
#   vt_335_h_mod (con las semillas de desarrollo). Se crean con construir.sh y preparar.sh.
#   Sólo escribe en bases vt_335_p*, que crea y borra.
set -uo pipefail
. "${LIB_335:-$(dirname "${BASH_SOURCE[0]}")/lib.sh}"
D="${DDL_335:-$F2/ddl}"
SAL="${SALIDAS_335:-$SAL}"; mkdir -p "$SAL"
B=vt_335_p
pasan=0; fallan=0
si()  { pasan=$((pasan+1));  echo "   PASA  $1"; }
no()  { fallan=$((fallan+1)); echo "   FALLA $1"; }
espera() { # espera <descripción> <condición ya evaluada: 0 = se cumple>
  if [ "$2" = "0" ]; then si "$1"; else no "$1"; fi; }

# La huella del esquema: volcado sólo de esquema (tablas, claves, índices,
# disparadores, funciones, políticas, forzado de RLS y privilegios), sin las
# líneas \restrict, que llevan un valor aleatorio en cada volcado.
huella() { docker exec -i "$CONT" pg_dump -U postgres -s -d "$1" | grep -vE '^\\(un)?restrict ' | sha256sum | cut -c1-16; }
# Aplica un fichero (o la entrada estándar si el fichero es «-») como un rol,
# igual que migrar.mjs: psql -q -v ON_ERROR_STOP=1 con el SQL por la entrada.
aplica() { local base="$1" rol="$2" f="$3"; solo335 "$base"
  if [ "$f" = "-" ]; then docker exec -i "$CONT" psql -U "$rol" -d "$base" -X -q -v ON_ERROR_STOP=1 -f - 2>&1
  else docker exec -i "$CONT" psql -U "$rol" -d "$base" -X -q -v ON_ERROR_STOP=1 -f - < "$f" 2>&1; fi; }
uno() { sup "$1" -tAc "$2" | tr -d '[:space:]'; }
forzada() { uno "$1" "SELECT relforcerowsecurity FROM pg_class WHERE relname = '$2' AND relnamespace = 'public'::regnamespace"; }
# Variante de un borrador: quita el bloque DO $etiqueta$ … $etiqueta$; entero.
sin_bloque() { awk -v e="$2" 'BEGIN{d=0} { if (!d && $0 ~ "^DO \\$" e "\\$") {d=1; next} if (d) { if ($0 ~ "^\\$" e "\\$;") d=0; next } print }' "$1"; }
errores() { echo "$1" | grep -E "ERROR|DETAIL|HINT" | sed 's/^/      │ /' | cut -c1-"${2:-240}"; }

# Plantilla con datos VÁLIDOS en cantidad: sobre dos necesidades el recuento no
# distingue «miró y está limpio» de «no miró». Se siembra como superusuario.
clonar vt_335_h_mod ${B}0 >/dev/null
sup ${B}0 -q -v ON_ERROR_STOP=1 -f - < "$F2/siembra-valida.sql" || exit 1
echo "plantilla ${B}0: $(uno ${B}0 'SELECT count(*) FROM organization') organizaciones, $(uno ${B}0 'SELECT count(*) FROM need') necesidades, $(uno ${B}0 'SELECT count(*) FROM challenge WHERE need_id IS NOT NULL') desafíos con necesidad, $(uno ${B}0 'SELECT count(*) FROM challenge WHERE need_id IS NULL') directos y $(uno ${B}0 'SELECT count(*) FROM file_asset WHERE need_id IS NOT NULL') documentos de necesidad; todos válidos"

echo "════ 0084 · clave compuesta de challenge (H-1) ════"
clonar ${B}0 ${B}1 >/dev/null
sup ${B}1 -q -v ON_ERROR_STOP=1 -c "INSERT INTO challenge (id, organization_id, need_id, created_by, title)
  SELECT '00000000-0000-4000-f300-0000000000c1', o.id, n.id, n.created_by, 'VIOLADORA 335'
    FROM need n, organization o WHERE o.id <> n.organization_id ORDER BY n.id, o.id LIMIT 1" || exit 1
cruzadas="SELECT count(*) FROM challenge c JOIN need n ON n.id = c.need_id WHERE c.organization_id <> n.organization_id"
echo "   base ${B}1: $(uno ${B}1 'SELECT count(*) FROM challenge WHERE need_id IS NOT NULL') desafíos con necesidad, $(uno ${B}1 "$cruzadas") de ellos cruzado (sembrado como superusuario)"
espera "control: vt_migrator, sin inquilino, ve 0 desafíos (la RLS forzada lo ciega)" "$([ "$(docker exec -i $CONT psql -U vt_migrator -d ${B}1 -X -tAc 'SELECT count(*) FROM challenge' | tr -d '[:space:]')" = "0" ]; echo $?)"
h0=$(huella ${B}1)
salida=$(aplica ${B}1 vt_migrator "$D"/0084_*.sql); rc=$?
errores "$salida" 260
espera "0084 ABORTA con la fila violadora dentro (psql=$rc)" "$([ $rc -ne 0 ]; echo $?)"
espera "…y NOMBRA la fila (el id del desafío sembrado)" "$(echo "$salida" | grep -q '00000000-0000-4000-f300-0000000000c1'; echo $?)"
espera "…el esquema queda como estaba (huella $h0 = $(huella ${B}1))" "$([ "$h0" = "$(huella ${B}1)" ]; echo $?)"
espera "…need y challenge siguen con la RLS forzada" "$([ "$(forzada ${B}1 need)$(forzada ${B}1 challenge)" = "tt" ]; echo $?)"
espera "…y la fila violadora sigue ahí: la migración no corrige datos" "$([ "$(uno ${B}1 "$cruzadas")" = "1" ]; echo $?)"

echo "   ── control: la forma INGENUA (ADD CONSTRAINT a secas, como vt_migrator)"
clonar ${B}1 ${B}2 >/dev/null
salida=$(echo "ALTER TABLE challenge ADD CONSTRAINT challenge_need_misma_organizacion FOREIGN KEY (need_id, organization_id) REFERENCES need (id, organization_id);" | aplica ${B}2 vt_migrator -); rc=$?
espera "la ingenua ENTRA sin error (psql=$rc) con la fila violadora dentro: el falso verde de H-1" "$([ $rc -eq 0 ] && [ "$(uno ${B}2 "$cruzadas")" = "1" ]; echo $?)"
espera "…y queda convalidated = t (por eso convalidated no es evidencia)" "$([ "$(uno ${B}2 "SELECT convalidated FROM pg_constraint WHERE conname='challenge_need_misma_organizacion'")" = "t" ]; echo $?)"

echo "   ── mutaciones del propio borrador (cada una tiene que seguir abortando, por otra vía)"
clonar ${B}1 ${B}2 >/dev/null
salida=$(sin_bloque "$D"/0084_*.sql datos | aplica ${B}2 vt_migrator -); rc=$?
espera "sin el recuento previo: aborta igual, por la validación REAL de la clave (23503)" "$([ $rc -ne 0 ] && echo "$salida" | grep -q 'violates foreign key constraint "challenge_need_misma_organizacion"'; echo $?)"
espera "…y deja el esquema como estaba" "$([ "$h0" = "$(huella ${B}2)" ]; echo $?)"
salida=$(grep -v 'ALTER TABLE need      NO FORCE ROW LEVEL SECURITY' "$D"/0084_*.sql | aplica ${B}2 vt_migrator -); rc=$?
espera "olvidando el NO FORCE de need: ERROR del cable trampa, no cero filas" "$([ $rc -ne 0 ] && echo "$salida" | grep -q 'would be affected by row-level security policy for table "need"'; echo $?)"
salida=$(sin_bloque "$D"/0084_*.sql datos | grep -v 'ALTER TABLE need      NO FORCE ROW LEVEL SECURITY' | aplica ${B}2 vt_migrator -); rc=$?
espera "olvidando el NO FORCE de need y sin recuento: la VALIDACIÓN de la clave da el mismo error" "$([ $rc -ne 0 ] && echo "$salida" | grep -q 'would be affected by row-level security policy'; echo $?)"
espera "…y deja el esquema como estaba" "$([ "$h0" = "$(huella ${B}2)" ]; echo $?)"
salida=$(sin_bloque "$D"/0084_*.sql datos | grep -v 'NO FORCE ROW LEVEL SECURITY' | grep -v 'SET LOCAL row_security = off' | aplica ${B}2 vt_migrator -); rc=$?
espera "sin NO FORCE, sin cable trampa y sin recuento: ENTRA con la fila dentro (por eso hacen falta los tres)" "$([ $rc -eq 0 ] && [ "$(uno ${B}2 "$cruzadas")" = "1" ]; echo $?)"
echo "   ── con el dato limpio"
sup ${B}1 -q -c "DELETE FROM challenge WHERE id = '00000000-0000-4000-f300-0000000000c1'"
clonar ${B}1 ${B}2 >/dev/null
salida=$(grep -v 'ALTER TABLE challenge FORCE ROW LEVEL SECURITY' "$D"/0084_*.sql | aplica ${B}2 vt_migrator -); rc=$?
espera "olvidando reponer el FORCE de challenge: la postcondición ABORTA (psql=$rc)" "$([ $rc -ne 0 ] && echo "$salida" | grep -q 'quedaron sin RLS habilitada y forzada: challenge'; echo $?)"
espera "…y challenge sigue forzada tras el ROLLBACK" "$([ "$(forzada ${B}2 challenge)" = "t" ]; echo $?)"
salida=$(aplica ${B}1 vt_migrator "$D"/0084_*.sql); rc=$?
espera "retirada la fila (como superusuario), la 0084 aplica (psql=$rc) sobre $(uno ${B}1 'SELECT count(*) FROM challenge WHERE need_id IS NOT NULL') desafíos con necesidad" "$([ $rc -eq 0 ]; echo $?)"

echo "════ 0086 · clave compuesta de file_asset (H-1) ════"
clonar ${B}0 ${B}1 >/dev/null
sup ${B}1 -q -v ON_ERROR_STOP=1 -c "INSERT INTO file_asset (id, organization_id, need_id, uploaded_by, file_name, mime_type, size_bytes, content)
  SELECT '00000000-0000-4000-f300-0000000000f1', o.id, n.id, n.created_by, 'violador.txt', 'text/plain', 1, decode('00', 'hex')
    FROM need n, organization o WHERE o.id <> n.organization_id ORDER BY n.id, o.id LIMIT 1" || exit 1
docs="SELECT count(*) FROM file_asset f JOIN need n ON n.id = f.need_id WHERE f.organization_id <> n.organization_id"
h0=$(huella ${B}1)
salida=$(aplica ${B}1 vt_migrator "$D"/0086_*.sql); rc=$?
errores "$salida" 260
espera "0086 ABORTA con el documento cruzado dentro (psql=$rc) y lo nombra" "$([ $rc -ne 0 ] && echo "$salida" | grep -q '00000000-0000-4000-f300-0000000000f1'; echo $?)"
espera "…el esquema queda como estaba y el documento no se toca (evidencia de sólo alta)" "$([ "$h0" = "$(huella ${B}1)" ] && [ "$(uno ${B}1 "$docs")" = "1" ]; echo $?)"
clonar ${B}1 ${B}2 >/dev/null
salida=$(echo "ALTER TABLE file_asset ADD CONSTRAINT file_asset_need_misma_organizacion FOREIGN KEY (need_id, organization_id) REFERENCES need (id, organization_id);" | aplica ${B}2 vt_migrator -); rc=$?
espera "control: la ingenua ENTRA (psql=$rc) con el documento cruzado dentro" "$([ $rc -eq 0 ] && [ "$(uno ${B}2 "$docs")" = "1" ]; echo $?)"

echo "════ 0085 · un desafío vivo por necesidad ════"
clonar ${B}0 ${B}1 >/dev/null
victima=$(uno ${B}1 "SELECT id FROM need WHERE title LIKE 'Ensayo 335 · %' AND status = 'draft' ORDER BY id LIMIT 1")
sup ${B}1 -q -v ON_ERROR_STOP=1 -c "INSERT INTO challenge (organization_id, need_id, created_by, title)
  SELECT n.organization_id, n.id, n.created_by, 'DUPLICADO 335 ' || g FROM need n, generate_series(1, 2) g WHERE n.id = '$victima'" || exit 1
h0=$(huella ${B}1)
salida=$(aplica ${B}1 vt_migrator "$D"/0085_*.sql); rc=$?
errores "$salida" 230
espera "0085 ABORTA con dos desafíos vivos de una necesidad (psql=$rc) y NOMBRA la necesidad" "$([ $rc -ne 0 ] && echo "$salida" | grep -q "necesidad $victima"; echo $?)"
espera "…y el esquema queda como estaba, con challenge forzada" "$([ "$h0" = "$(huella ${B}1)" ] && [ "$(forzada ${B}1 challenge)" = "t" ]; echo $?)"
salida=$(echo "CREATE UNIQUE INDEX challenge_un_desafio_vivo_por_necesidad ON challenge (need_id) WHERE need_id IS NOT NULL AND status <> 'closed';" | aplica ${B}1 vt_migrator -); rc=$?
errores "$salida" 200
espera "control: el CREATE UNIQUE INDEX a secas TAMBIÉN falla (psql=$rc): con un índice no hay falso verde" "$([ $rc -ne 0 ] && echo "$salida" | grep -q 'could not create unique index'; echo $?)"
espera "…pero bajo RLS forzada el motor NO dice cuál es la clave («Duplicate keys exist»): por eso el recuento" "$(echo "$salida" | grep -q 'Duplicate keys exist' && ! echo "$salida" | grep -q 'Key (need_id)'; echo $?)"
salida=$(sin_bloque "$D"/0085_*.sql datos | aplica ${B}1 vt_migrator -); rc=$?
espera "mutación, sin el recuento: aborta igual por el índice (psql=$rc), y sin el forzado el motor sí nombra la clave" "$([ $rc -ne 0 ] && echo "$salida" | grep -q "Key (need_id)=($victima) is duplicated"; echo $?)"
espera "…y el esquema queda como estaba" "$([ "$h0" = "$(huella ${B}1)" ]; echo $?)"
sup ${B}1 -q -c "UPDATE challenge SET status = 'closed', closed_at = now(), closed_by = created_by, closure_reason = 'Duplicado del ensayo' WHERE title = 'DUPLICADO 335 1'"
salida=$(aplica ${B}1 vt_migrator "$D"/0085_*.sql); rc=$?
espera "cerrado uno de los dos (queda uno vivo y uno cerrado), la 0085 aplica (psql=$rc) [forma provisional]" "$([ $rc -eq 0 ]; echo $?)"

echo "════ N-2 · la tabla es de OTRO propietario ════"
for caso in "0084 need" "0085 challenge" "0086 file_asset" "0087 audit_event" "0088 need"; do
  set -- $caso; paso="$1"; tabla="$2"
  clonar vt_335_h0 ${B}1 >/dev/null
  sup ${B}1 -q -c "ALTER TABLE $tabla OWNER TO postgres; GRANT ALL ON $tabla TO vt_migrator"
  h0=$(huella ${B}1)
  salida=$(aplica ${B}1 vt_migrator "$D"/${paso}_*.sql); rc=$?
  echo "$salida" | grep -E "ERROR" | sed 's/^/      │ /' | cut -c1-200
  espera "$paso con $tabla a nombre de postgres: ABORTA (psql=$rc) diciendo de quién es" "$([ $rc -ne 0 ] && echo "$salida" | grep -q "no es propietario de"; echo $?)"
  espera "…y no cambia nada (huella igual)" "$([ "$h0" = "$(huella ${B}1)" ]; echo $?)"
done

echo "   ── 0088: el REVOKE de quien no es propietario, sin las defensas"
priv="SELECT has_table_privilege('vt_app_runtime','need','DELETE')::text || has_column_privilege('vt_app_runtime','need','original_text','UPDATE')::text || has_column_privilege('vt_app_runtime','need','visibility','INSERT')::text"
ingenua() { printf '%s\n' "REVOKE INSERT, UPDATE, DELETE ON need FROM vt_app_runtime;" "GRANT INSERT (id, organization_id, created_by, title, description, original_text, territory, commune_cut) ON need TO vt_app_runtime;" "GRANT UPDATE (title, description, territory, commune_cut, status, version, updated_at) ON need TO vt_app_runtime;"; }
# (i) ajena, y el migrador sin ningún privilegio sobre ella
clonar vt_335_h0 ${B}1 >/dev/null
sup ${B}1 -q -c "ALTER TABLE need OWNER TO postgres"
salida=$(ingenua | aplica ${B}1 vt_migrator -); rc=$?
espera "(i) tabla ajena y el migrador SIN privilegios en ella: el REVOKE a secas da ERROR (psql=$rc), ruidoso" "$([ $rc -ne 0 ] && echo "$salida" | grep -q 'permission denied for table need'; echo $?)"
# (ii) ajena, y el migrador con privilegios pero sin opción de concesión
sup ${B}1 -q -c "GRANT ALL ON need TO vt_migrator"
salida=$(ingenua | aplica ${B}1 vt_migrator -); rc=$?
espera "(ii) ajena, migrador con privilegios SIN opción de concesión: REVOKE y GRANT a secas SALEN CON 0 (psql=$rc), con $(echo "$salida" | grep -c WARNING) avisos" "$([ $rc -eq 0 ] && echo "$salida" | grep -q 'no privileges could be revoked'; echo $?)"
espera "…y el rol conserva DELETE, UPDATE(original_text) e INSERT(visibility): el falso verde de N-2 ($(uno ${B}1 "$priv"))" "$([ "$(uno ${B}1 "$priv")" = "truetruetrue" ]; echo $?)"
h0=$(huella ${B}1)
salida=$(aplica ${B}1 vt_migrator "$D"/0088_*.sql); rc=$?
espera "(ii) la 0088 entera ABORTA por la comprobación de propietario (psql=$rc), sin cambiar nada" "$([ $rc -ne 0 ] && echo "$salida" | grep -q 'no es propietario de need' && [ "$h0" = "$(huella ${B}1)" ]; echo $?)"
salida=$(sin_bloque "$D"/0088_*.sql propietario | aplica ${B}1 vt_migrator -); rc=$?
echo "$salida" | grep -E "ERROR" | sed 's/^/      │ /' | cut -c1-200
espera "(ii) mutación, la 0088 SIN su comprobación de propietario: la POSTCONDICIÓN aborta igual (psql=$rc), sin cambiar nada" "$([ $rc -ne 0 ] && echo "$salida" | grep -q 'los privilegios de need no son los declarados' && [ "$h0" = "$(huella ${B}1)" ]; echo $?)"
# (iii) ajena, y el migrador con privilegios CON opción de concesión
sup ${B}1 -q -c "GRANT ALL ON need TO vt_migrator WITH GRANT OPTION"
salida=$(ingenua | aplica ${B}1 vt_migrator -); rc=$?
espera "(iii) ajena, migrador CON opción de concesión: REVOKE y GRANT a secas salen con 0 (psql=$rc) y $(echo "$salida" | grep -c WARNING) avisos" "$([ $rc -eq 0 ]; echo $?)"
espera "…y el rol conserva DELETE y UPDATE(original_text): sólo se revoca lo que uno mismo concedió ($(uno ${B}1 "$priv"))" "$(uno ${B}1 "$priv" | grep -q '^truetrue'; echo $?)"
h0=$(huella ${B}1)
salida=$(sin_bloque "$D"/0088_*.sql propietario | aplica ${B}1 vt_migrator -); rc=$?
echo "$salida" | grep -E "ERROR" | sed 's/^/      │ /' | cut -c1-200
espera "(iii) mutación, la 0088 SIN su comprobación de propietario: la POSTCONDICIÓN aborta (psql=$rc), sin cambiar nada" "$([ $rc -ne 0 ] && echo "$salida" | grep -q 'los privilegios de need no son los declarados' && [ "$h0" = "$(huella ${B}1)" ]; echo $?)"
salida=$(aplica ${B}1 postgres "$D"/0088_*.sql); rc=$?
espera "la 0088 aplicada por el SUPERUSUARIO sobre esa tabla ajena: entra (psql=$rc) y revoca de verdad ($(uno ${B}1 "$priv"))" "$([ $rc -eq 0 ] && [ "$(uno ${B}1 "$priv")" = "falsefalsefalse" ]; echo $?)"

echo "   ── 0088: privilegios que llegan por otro camino"
for caso in "GRANT DELETE ON need TO vt_app|vt_app conserva DELETE|un GRANT directo a un rol miembro (vt_app)" \
            "GRANT UPDATE ON need TO PUBLIC|conserva UPDATE sobre la tabla entera|un GRANT a PUBLIC" \
            "ALTER TABLE need ADD COLUMN columna_nueva text|columnas de need sin clasificar: columna_nueva|una columna que la migración no conoce"; do
  IFS='|' read -r sentencia firma que <<< "$caso"
  clonar vt_335_h0 ${B}1 >/dev/null
  mig ${B}1 -q -c "$sentencia" || exit 1
  h0=$(huella ${B}1)
  salida=$(aplica ${B}1 vt_migrator "$D"/0088_*.sql); rc=$?
  echo "$salida" | grep -E "ERROR" | sed 's/^/      │ /' | cut -c1-200
  espera "con $que: la 0088 ABORTA (psql=$rc) y lo dice" "$([ $rc -ne 0 ] && echo "$salida" | grep -q "$firma"; echo $?)"
  espera "…y no cambia nada (huella igual)" "$([ "$h0" = "$(huella ${B}1)" ]; echo $?)"
done

echo "════ Camino completo sobre una base CON datos ════"
clonar ${B}0 ${B}1 >/dev/null
todo=0
for f in "$D"/0084_*.sql "$D"/0085_*.sql "$D"/0086_*.sql "$D"/0087_*.sql "$D"/0088_*.sql; do
  salida=$(aplica ${B}1 vt_migrator "$f"); rc=$?; [ $rc -eq 0 ] || { todo=1; echo "$salida" | tail -3; }
done
espera "las cinco aplican como vt_migrator sobre una base con datos válidos ya dentro" "$todo"
espera "…y las ocho tablas quedan con la RLS forzada" "$([ "$(uno ${B}1 "SELECT count(*) FROM pg_class WHERE relnamespace='public'::regnamespace AND relname IN ('need','challenge','file_asset','audit_event','ai_interaction','field_origin','meeting','knowledge_asset') AND relrowsecurity AND relforcerowsecurity")" = "8" ]; echo $?)"
espera "…sin perder ni una fila (necesidades, desafíos y documentos, igual que la plantilla)" "$([ "$(uno ${B}1 'SELECT (SELECT count(*) FROM need)::text || (SELECT count(*) FROM challenge)::text || (SELECT count(*) FROM file_asset)::text')" = "$(uno ${B}0 'SELECT (SELECT count(*) FROM need)::text || (SELECT count(*) FROM challenge)::text || (SELECT count(*) FROM file_asset)::text')" ]; echo $?)"

echo "════ La ventana sin forzar no la ve nadie ════"
clonar ${B}0 ${B}1 >/dev/null
( printf '%s\n' "BEGIN;" "SET LOCAL row_security = off;" "LOCK TABLE need, challenge IN ACCESS EXCLUSIVE MODE;" \
    "ALTER TABLE need NO FORCE ROW LEVEL SECURITY;" "ALTER TABLE challenge NO FORCE ROW LEVEL SECURITY;" \
    "SELECT 'dentro=' || count(*) FROM need;" "SELECT pg_sleep(6);" "ROLLBACK;" \
  | docker exec -i "$CONT" psql -U vt_migrator -d ${B}1 -X -q -tA -v ON_ERROR_STOP=1 -f - > "$SAL/ventana.s1.txt" 2>&1 ) &
sleep 2
catalogo=$(docker exec -i "$CONT" psql -U vt_migrator -d ${B}1 -X -tAc "SELECT relforcerowsecurity FROM pg_class WHERE relname='need' AND relnamespace='public'::regnamespace" | tr -d '[:space:]')
otra=$(printf '%s\n' "SET lock_timeout = '1500ms';" "SELECT count(*) FROM need;" | docker exec -i "$CONT" psql -U vt_migrator -d ${B}1 -X -q -tA -f - 2>&1)
wait
dentro=$(grep -o 'dentro=[0-9]*' "$SAL/ventana.s1.txt")
despues=$(docker exec -i "$CONT" psql -U vt_migrator -d ${B}1 -X -tAc "SELECT count(*) FROM need" | tr -d '[:space:]')
espera "dentro de la transacción el propietario SÍ ve la tabla ($dentro): la validación es real" "$([ -n "$dentro" ] && [ "$dentro" != "dentro=0" ]; echo $?)"
espera "otra sesión, mientras tanto, ve el catálogo con need FORZADA ($catalogo)" "$([ "$catalogo" = "t" ]; echo $?)"
espera "…y su SELECT queda ESPERANDO el bloqueo: no lee ni una fila ($(echo "$otra" | grep -o 'lock timeout' | head -1))" "$(echo "$otra" | grep -q 'canceling statement due to lock timeout'; echo $?)"
espera "al terminar, vt_migrator sin inquilino vuelve a ver 0 filas ($despues)" "$([ "$despues" = "0" ]; echo $?)"

borrar ${B}0; borrar ${B}1; borrar ${B}2
echo "════ prueba de las migraciones: $fallan fallan | $pasan pasan ════"
[ "$fallan" -eq 0 ]
