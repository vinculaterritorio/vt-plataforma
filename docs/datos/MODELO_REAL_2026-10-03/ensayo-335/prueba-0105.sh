#!/usr/bin/env bash
# Prueba de la migración SELLADA 0105 (#335, etapa 2.2, pieza 3, SB-4) sobre la
# cadena actual (90 migraciones, hasta la 0104) — 15-10-2026.
#
# Lo que una migración «que aplicó sin error» no dice:
#   H-1   con una fila de historia que nombra la necesidad de OTRA organización
#         en CADA una de las cinco tablas (la de audit_event con el tipo escrito
#         'Need'), el paso ABORTA, las NOMBRA a las cinco (sólo identificadores: títulos y detalle
#         pueden llevar datos personales y no salen) y deja el esquema
#         exactamente como estaba (huella del volcado), con las seis tablas
#         forzadas y la fila en su sitio;
#   I-20  una fila HUÉRFANA (la necesidad ya no existe) NO aborta: se cuenta;
#   N-2   con una tabla a nombre de otro propietario, aborta diciendo de quién;
#   y que sobre datos válidos aplica, dos veces, sin perder filas.
# Mutaciones de control de la MIGRACIÓN (qué pieza sostiene qué):
#   sin el `NO FORCE` de audit_event → el cable trampa (`row_security = off`) da error;
#   sin el recuento → ENTRA con la violadora dentro (los disparadores sólo miran
#     lo que se escribe después): el recuento es lo único que la ve;
#   sin reponer el FORCE → la postcondición aborta;
#   con la rama `OR vt.alcance` (la resolución del 06-10) → la postcondición aborta (I-27);
#   de forma (postcondición por valores exactos, CONTRA de la pieza 3): WHEN
#     cambiado, UPDATE OF con otras columnas, sólo INSERT en meeting y en
#     ai_interaction, sin organization_id en el UPDATE OF, rama de escape sin la
#     palabra «alcance», el texto exigido sólo en un comentario → cada una aborta;
#   el recuento sin la rama de audit_event, o sin normalizar la grafía → ENTRA.
# Mutaciones de control de la SUITE db/tests/m03-la-historia-es-de-su-necesidad.sql:
#   m1   la función no compara la organización;
#   m3a  vuelve la rama del alcance de admisibilidad (el borrador del 06-10);
#   m3b  la rama abre con CUALQUIER alcance declarado;
#   m6   field_origin sólo en INSERT;
#   m10  ai_interaction exige el id;
#   m11  audit_event y knowledge_asset sólo en INSERT;
#   mG   audit_event y ai_interaction sin normalizar la grafía del tipo;
#   mR   la universidad sin región declarada: la precondición aborta la suite.
# Y de db/tests/m08-registro-de-emisiones.sql: mP (WITH CHECK (true) en la
# política de audit_event) pone EMI-04 en rojo; mT (disparador que no actúa),
# EMI-04b.
#
# uso: prueba-0105.sh <plantilla>
#   <plantilla>: base vt_335_* con las 90 migraciones (hasta la 0104) y las
#   semillas de desarrollo, p. ej. `CREATE DATABASE vt_335_h0 TEMPLATE vt_ci_modulos`.
#   Sólo escribe en bases vt_335_s*, que crea y borra.
set -uo pipefail
. "${LIB_335:-$(dirname "${BASH_SOURCE[0]}")/lib.sh}"
# lib.sh calcula la raíz con tres «..» (la carpeta vivía fuera del árbol): aquí son cuatro.
REPO="${REPO_335:-$(cd "$F2/../../../.." && pwd)}"
PLANTILLA="${1:?uso: prueba-0105.sh <plantilla vt_335_*>}"; solo335 "$PLANTILLA"
M105=$(ls "$REPO"/db/migrations/0105_*.sql)
SUITE="$REPO/db/tests/m03-la-historia-es-de-su-necesidad.sql"
B=vt_335_s
TABLAS="'need','audit_event','ai_interaction','field_origin','meeting','knowledge_asset'"
pasan=0; fallan=0
si()  { pasan=$((pasan+1));  echo "   PASA  $1"; }
no()  { fallan=$((fallan+1)); echo "   FALLA $1"; }
espera() { if [ "$2" = "0" ]; then si "$1"; else no "$1"; fi; }
huella() { docker exec -i "$CONT" pg_dump -U postgres -s -d "$1" | grep -vE '^\\(un)?restrict ' | sha256sum | cut -c1-16; }
aplica() { solo335 "$1"; docker exec -i "$CONT" psql -U "$2" -d "$1" -X -q -v ON_ERROR_STOP=1 -f - < "$3" 2>&1; }
uno() { sup "$1" -tAc "$2" | tr -d '[:space:]'; }
forzadas() { uno "$1" "SELECT count(*) FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relname IN ($TABLAS) AND relrowsecurity AND relforcerowsecurity"; }
disparadores() { uno "$1" "SELECT count(*) FROM pg_trigger WHERE tgname IN ('audit_event_sujeto_need_valido','ai_interaction_sujeto_need_valido','field_origin_sujeto_need_valido','meeting_sujeto_need_valido','knowledge_asset_procedencia_need_valida')"; }
filas() { uno "$1" "SELECT (SELECT count(*) FROM need)||'/'||(SELECT count(*) FROM audit_event)||'/'||(SELECT count(*) FROM ai_interaction)||'/'||(SELECT count(*) FROM field_origin)||'/'||(SELECT count(*) FROM meeting)||'/'||(SELECT count(*) FROM knowledge_asset)"; }
como_mig() { docker exec -i "$CONT" psql -U vt_migrator -d "$1" -X -tAc "$2" | tr -d '[:space:]'; }
veredictos() { sup "$1" -f - < "$SUITE" 2>/dev/null | grep -oE '^ (PASA|FALLA) +337-[^ ]+' | sed 's/^ //; s/  */ /'; }
cambian() { veredictos "$1" | grep '^FALLA' | awk '{print $2}' | tr '\n' ' '; }
# Una variante de la 0105 con una línea quitada o cambiada (sed), aplicada como vt_migrator.
mutada() { sed -E "$2" "$M105" | docker exec -i "$CONT" psql -U vt_migrator -d "$1" -X -q -v ON_ERROR_STOP=1 -f - 2>&1; }
# Igual, con un reemplazo literal de texto (que tiene que aparecer exactamente una vez).
reemplaza() { python3 -c 'import sys; s=open(sys.argv[1],encoding="utf8").read(); a,b=sys.argv[2],sys.argv[3]; assert s.count(a)==1, ("no aparece una vez", a); sys.stdout.write(s.replace(a,b))' "$M105" "$1" "$2"; }
mutada_txt() { reemplaza "$2" "$3" | docker exec -i "$CONT" psql -U vt_migrator -d "$1" -X -q -v ON_ERROR_STOP=1 -f - 2>&1; }
SUITE_M08="$REPO/db/tests/m08-registro-de-emisiones.sql"
juez_m08() { sup "$1" -f - < "$SUITE_M08" 2>/tmp/m08-$$.err | node "$REPO/scripts/juzgar-suite-sql.mjs" "$SUITE_M08" /tmp/m08-$$.err; }
NORM="lower(regexp_replace(NEW.subject_type, '[[:space:][:cntrl:]\\u00a0\\u200b\\ufeff]', '', 'g')) = 'need'"

VIOL_MEET='b3370000-0000-4000-8000-0000000f0001'
VIOL_IA='b3370000-0000-4000-8000-0000000f0002'
VIOL_KA='b3370000-0000-4000-8000-0000000f0003'
TITULO_PERSONAL='Reunion con Juana Perez RUT 11111111-1'

# Plantilla con historia VÁLIDA en cantidad: sobre dos filas el recuento no
# distingue «miró y está limpio» de «no miró». Sólo empresas registran (0085).
clonar "$PLANTILLA" ${B}0 >/dev/null
sup ${B}0 -q -v ON_ERROR_STOP=1 <<'SQL' || exit 1
INSERT INTO need (organization_id, created_by, title, status)
  SELECT o.id, (SELECT id FROM vt_identity ORDER BY id LIMIT 1), 'Ensayo 0105 · ' || g,
         CASE WHEN g % 2 = 0 THEN 'converted' ELSE 'draft' END
    FROM organization o, generate_series(1, 20) g WHERE o.kind = 'empresa';
INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type, subject_id)
  SELECT n.organization_id, n.created_by, 'NeedCreated', 'need', n.id FROM need n WHERE n.title LIKE 'Ensayo 0105 · %';
INSERT INTO ai_interaction (organization_id, requested_by, purpose, agent_code, subject_type, subject_id, provider, model, outcome)
  SELECT n.organization_id, n.created_by, 'AI-01', 'AI-01', 'need', n.id, 'mock', 'mock', 'ok' FROM need n WHERE n.title LIKE 'Ensayo 0105 · %';
INSERT INTO field_origin (organization_id, subject_type, subject_id, field, origin)
  SELECT n.organization_id, 'need', n.id, 'title', 'manual' FROM need n WHERE n.title LIKE 'Ensayo 0105 · %';
INSERT INTO meeting (organization_id, created_by, title, held_at, modality, subject_type, subject_id)
  SELECT n.organization_id, n.created_by, 'Reunión', now(), 'presencial', 'need', n.id FROM need n WHERE n.title LIKE 'Ensayo 0105 · %';
INSERT INTO knowledge_asset (organization_id, created_by, kind, title, source_type, source_id)
  SELECT n.organization_id, n.created_by, 'informe', 'Activo', 'need', n.id FROM need n WHERE n.title LIKE 'Ensayo 0105 · %';
SQL
echo "plantilla ${B}0: need/audit/ia/origen/reunión/activo = $(filas ${B}0); todas de su organización; $(uno ${B}0 'SELECT count(*) FROM schema_migration') recibos"

echo "════ 0105 con una fila de historia cruzada en CADA una de las cinco tablas (H-1, I-25) ════"
clonar ${B}0 ${B}1 >/dev/null
# La de audit_event lleva el tipo escrito 'Need': el recuento normaliza la grafía.
sup ${B}1 -q -v ON_ERROR_STOP=1 <<SQL || exit 1
CREATE TEMP TABLE cruce AS
  SELECT n.id AS need_id, n.created_by, o.id AS otra
    FROM need n JOIN organization o ON o.id <> n.organization_id AND o.kind = 'empresa'
   WHERE n.title LIKE 'Ensayo 0105 · %' ORDER BY n.id, o.id LIMIT 1;
INSERT INTO audit_event (organization_id, event_type, subject_type, subject_id)
  SELECT otra, 'Ensayo0105Cruzada', 'Need', need_id FROM cruce;
INSERT INTO ai_interaction (id, organization_id, purpose, subject_type, subject_id, provider, model, outcome)
  SELECT '$VIOL_IA', otra, 'AI-01', 'need', need_id, 'mock', 'mock', 'ok' FROM cruce;
INSERT INTO field_origin (organization_id, subject_type, subject_id, field, origin)
  SELECT otra, 'need', need_id, 'description', 'manual' FROM cruce;
INSERT INTO meeting (id, organization_id, created_by, title, held_at, modality, subject_type, subject_id)
  SELECT '$VIOL_MEET', otra, created_by, '$TITULO_PERSONAL', now(), 'presencial', 'need', need_id FROM cruce;
INSERT INTO knowledge_asset (id, organization_id, created_by, kind, title, source_type, source_id)
  SELECT '$VIOL_KA', otra, created_by, 'informe', '$TITULO_PERSONAL', 'need', need_id FROM cruce;
SQL
VIOL_AUDIT=$(uno ${B}1 "SELECT id FROM audit_event WHERE event_type = 'Ensayo0105Cruzada'")
VIOL_NEED=$(uno ${B}1 "SELECT subject_id FROM meeting WHERE id = '$VIOL_MEET'")
espera "control: vt_migrator sin inquilino ve 0 reuniones (la RLS forzada lo ciega)" \
  "$([ "$(como_mig ${B}1 'SELECT count(*) FROM meeting')" = "0" ]; echo $?)"
h0=$(huella ${B}1)
salida=$(aplica ${B}1 vt_migrator "$M105"); rc=$?
echo "$salida" | grep -E "ERROR|DETAIL" | sed 's/^/      │ /' | cut -c1-400
espera "0105 aborta (rc ≠ 0)" "$([ $rc -ne 0 ]; echo $?)"
espera "…con el mensaje de la 0105: 5 filas" "$(echo "$salida" | grep -q '0105: 5 fila(s) de historia nombran una necesidad de otra organización'; echo $?)"
espera "…y el DETAIL nombra las cinco: audit_event (tipo 'Need'), ai_interaction, field_origin, meeting y knowledge_asset" \
  "$(echo "$salida" | grep -q "audit_event $VIOL_AUDIT " && echo "$salida" | grep -q "ai_interaction $VIOL_IA " \
     && echo "$salida" | grep -q "field_origin $VIOL_NEED/description " && echo "$salida" | grep -q "meeting $VIOL_MEET " \
     && echo "$salida" | grep -q "knowledge_asset $VIOL_KA "; echo $?)"
espera "…y NO saca títulos (pueden llevar datos personales)" "$(echo "$salida" | grep -q 'Juana'; [ $? -ne 0 ]; echo $?)"
espera "el esquema queda idéntico (huella del volcado)" "$([ "$(huella ${B}1)" = "$h0" ]; echo $?)"
espera "las seis tablas siguen forzadas" "$([ "$(forzadas ${B}1)" = "6" ]; echo $?)"
espera "las violadoras siguen ahí (no se corrigen ni se borran)" "$([ "$(uno ${B}1 "SELECT count(*) FROM meeting WHERE id = '$VIOL_MEET'")" = "1" ] && [ "$(uno ${B}1 "SELECT count(*) FROM audit_event WHERE id = $VIOL_AUDIT")" = "1" ]; echo $?)"

echo "════ el recuento mira audit_event, con su grafía: una sola violadora, de tipo 'Need' ════"
clonar ${B}0 ${B}9 >/dev/null
sup ${B}9 -q -v ON_ERROR_STOP=1 -c "INSERT INTO audit_event (organization_id, event_type, subject_type, subject_id)
  SELECT o.id, 'Ensayo0105Cruzada', 'Need', n.id
    FROM need n JOIN organization o ON o.id <> n.organization_id AND o.kind = 'empresa'
   WHERE n.title LIKE 'Ensayo 0105 · %' ORDER BY n.id, o.id LIMIT 1" || exit 1
clonar ${B}9 ${B}a >/dev/null
salida=$(aplica ${B}a vt_migrator "$M105"); rc=$?
espera "0105 aborta y la nombra" "$([ $rc -ne 0 ] && echo "$salida" | grep -q '0105: 1 fila(s)' && echo "$salida" | grep -q 'audit_event '; echo $?)"
clonar ${B}9 ${B}a >/dev/null
salida=$(mutada_txt ${B}a "      FROM audit_event e WHERE lower(" "      FROM audit_event e WHERE false AND lower("); rc=$?
espera "mutación: sin la rama de audit_event en el recuento, ENTRA con la violadora dentro" "$([ $rc -eq 0 ] && [ "$(disparadores ${B}a)" = "5" ]; echo $?)"
clonar ${B}9 ${B}a >/dev/null
salida=$(mutada_txt ${B}a "      FROM audit_event e WHERE lower(regexp_replace(e.subject_type, '[[:space:][:cntrl:]\u00a0\u200b\ufeff]', '', 'g')) = 'need' AND e.subject_id IS NOT NULL
    UNION ALL" "      FROM audit_event e WHERE e.subject_type = 'need' AND e.subject_id IS NOT NULL
    UNION ALL"); rc=$?
espera "mutación: el recuento sin normalizar la grafía no ve la de tipo 'Need' y ENTRA" "$([ $rc -eq 0 ]; echo $?)"

echo "════ mutaciones de la migración, sobre la base con la violadora ════"
clonar ${B}1 ${B}2 >/dev/null
salida=$(mutada ${B}2 '/^ALTER TABLE audit_event +NO FORCE ROW LEVEL SECURITY;/d'); rc=$?
espera "sin el NO FORCE de audit_event: el cable trampa da error (no cero filas)" "$([ $rc -ne 0 ] && echo "$salida" | grep -q 'row-level security'; echo $?)"
clonar ${B}1 ${B}3 >/dev/null
salida=$(mutada ${B}3 '/^DO \$datos\$/,/^\$datos\$;/d'); rc=$?
espera "sin el recuento: ENTRA con la violadora dentro (los disparadores no miran lo ya escrito)" \
  "$([ $rc -eq 0 ] && [ "$(disparadores ${B}3)" = "5" ] && [ "$(uno ${B}3 "SELECT count(*) FROM meeting WHERE id = '$VIOL_MEET'")" = "1" ]; echo $?)"
clonar ${B}0 ${B}4 >/dev/null
salida=$(mutada ${B}4 '/^ALTER TABLE meeting +FORCE ROW LEVEL SECURITY;/d'); rc=$?
espera "sin reponer el FORCE de meeting: la postcondición aborta" "$([ $rc -ne 0 ] && echo "$salida" | grep -q '0105: postcondición: quedaron sin RLS habilitada y forzada: meeting'; echo $?)"
espera "…y meeting sigue forzada" "$([ "$(forzadas ${B}4)" = "6" ]; echo $?)"
clonar ${B}0 ${B}5 >/dev/null
salida=$(mutada ${B}5 "s/^( +AND n.organization_id = NEW.organization_id);/\1 OR current_setting('vt.alcance', true) = 'admisibilidad';/"); rc=$?
espera "con la rama OR vt.alcance (resolución del 06-10): la postcondición aborta (I-27)" \
  "$([ $rc -ne 0 ] && echo "$salida" | grep -q '0105: postcondición: funciones cuyo cuerpo o forma no es exactamente el escrito: vt_sujeto_need_valido vt_procedencia_need_valida'; echo $?)"
espera "…y no deja disparadores" "$([ "$(disparadores ${B}5)" = "0" ]; echo $?)"

echo "════ mutaciones de forma: cada una aborta en la postcondición (valores exactos, sin LIKE) ════"
disp_mal() { # nombre, viejo, nuevo, disparador que tiene que nombrar
  clonar ${B}0 ${B}5 >/dev/null
  salida=$(mutada_txt ${B}5 "$2" "$3"); rc=$?
  espera "$1: aborta nombrando $4" "$([ $rc -ne 0 ] && echo "$salida" | grep -q "0105: postcondición: disparadores .*$4" && [ "$(disparadores ${B}5)" = "0" ]; echo $?)"
}
fun_mal() { # nombre, viejo, nuevo
  clonar ${B}0 ${B}5 >/dev/null
  salida=$(mutada_txt ${B}5 "$2" "$3"); rc=$?
  espera "$1: aborta (cuerpo de la función)" "$([ $rc -ne 0 ] && echo "$salida" | grep -q "0105: postcondición: funciones cuyo cuerpo o forma no es exactamente el escrito: vt_sujeto_need_valido" && [ "$(disparadores ${B}5)" = "0" ]; echo $?)"
}
disp_mal "WHEN cambiado (subject_type = 'nada') en meeting" \
  "ON meeting
  FOR EACH ROW WHEN (NEW.subject_type = 'need')" "ON meeting
  FOR EACH ROW WHEN (NEW.subject_type = 'nada')" meeting_sujeto_need_valido
disp_mal "UPDATE OF con otras columnas (title) en meeting" \
  "UPDATE OF subject_type, subject_id, organization_id ON meeting" "UPDATE OF title ON meeting" meeting_sujeto_need_valido
disp_mal "sólo INSERT en meeting" \
  "BEFORE INSERT OR UPDATE OF subject_type, subject_id, organization_id ON meeting" "BEFORE INSERT ON meeting" meeting_sujeto_need_valido
disp_mal "sólo INSERT en ai_interaction" \
  "BEFORE INSERT OR UPDATE OF subject_type, subject_id, organization_id ON ai_interaction" "BEFORE INSERT ON ai_interaction" ai_interaction_sujeto_need_valido
disp_mal "sin organization_id en el UPDATE OF de audit_event" \
  "UPDATE OF subject_type, subject_id, organization_id ON audit_event" "UPDATE OF subject_type, subject_id ON audit_event" audit_event_sujeto_need_valido
fun_mal "rama de escape SIN la palabra «alcance»" \
  "    WHERE n.id = NEW.subject_id
      AND n.organization_id = NEW.organization_id;" "    WHERE n.id = NEW.subject_id
      AND (n.organization_id = NEW.organization_id OR current_setting('vt.atajo', true) = 'si');"
fun_mal "el texto exigido sólo dentro de un comentario" \
  "    WHERE n.id = NEW.subject_id
      AND n.organization_id = NEW.organization_id;" "    WHERE n.id = NEW.subject_id
      -- AND n.organization_id = NEW.organization_id
      ;"

echo "════ I-20: una huérfana no aborta ════"
clonar ${B}0 ${B}6 >/dev/null
sup ${B}6 -q -v ON_ERROR_STOP=1 -c "INSERT INTO audit_event (organization_id, event_type, subject_type, subject_id)
  SELECT id, 'NeedUpdated', 'need', 'b3370000-0000-4000-8000-00000000dead' FROM organization WHERE kind = 'empresa' ORDER BY id LIMIT 1" || exit 1
salida=$(aplica ${B}6 vt_migrator "$M105"); rc=$?
espera "0105 aplica con una huérfana dentro y la cuenta en el aviso" \
  "$([ $rc -eq 0 ] && echo "$salida" | grep -q '1 nombran una necesidad que ya no existe'; echo $?)"

echo "════ N-2: audit_event de otro propietario ════"
clonar ${B}0 ${B}7 >/dev/null
sup ${B}7 -q -c "ALTER TABLE audit_event OWNER TO postgres" >/dev/null
h0=$(huella ${B}7)
salida=$(aplica ${B}7 vt_migrator "$M105"); rc=$?
espera "0105 aborta diciendo de quién es la tabla" "$([ $rc -ne 0 ] && echo "$salida" | grep -q 'no es propietario de: audit_event (de postgres)'; echo $?)"
espera "…y el esquema queda idéntico" "$([ "$(huella ${B}7)" = "$h0" ]; echo $?)"
salida=$(aplica ${B}7 postgres "$M105"); rc=$?
espera "…y el superusuario, a mano, sí la aplica (runbook §4.2)" "$([ $rc -eq 0 ] && [ "$(forzadas ${B}7)" = "6" ] && [ "$(disparadores ${B}7)" = "5" ]; echo $?)"

echo "════ datos válidos: aplica, dos veces, sin perder filas ════"
clonar ${B}0 ${B}8 >/dev/null
antes=$(filas ${B}8)
r1=0; for f in "$M105" "$M105"; do aplica ${B}8 vt_migrator "$f" >/dev/null || r1=1; done
espera "0105, y otra vez, como vt_migrator: rc 0" "$r1"
espera "no se pierde ninguna fila ($antes)" "$([ "$(filas ${B}8)" = "$antes" ]; echo $?)"
espera "las seis tablas forzadas" "$([ "$(forzadas ${B}8)" = "6" ]; echo $?)"
espera "cinco disparadores, uno por tabla" "$([ "$(disparadores ${B}8)" = "5" ]; echo $?)"
espera "control: vt_migrator sin inquilino vuelve a ver 0 eventos" "$([ "$(como_mig ${B}8 'SELECT count(*) FROM audit_event')" = "0" ]; echo $?)"

echo "════ mutaciones de control de la suite ════"
base_v=$(veredictos ${B}8 | sort)
espera "sin mutar, la suite da todo PASA ($(echo "$base_v" | grep -c '^PASA'))" "$(echo "$base_v" | grep -q '^FALLA'; [ $? -ne 0 ]; echo $?)"
# Sobre el clon, la función o el disparador mutados como superusuario.
funcion() { sup "$1" -q -v ON_ERROR_STOP=1 -c "CREATE OR REPLACE FUNCTION vt_sujeto_need_valido() RETURNS trigger LANGUAGE plpgsql AS \$f\$
BEGIN
  PERFORM 1 FROM public.need n WHERE n.id = NEW.subject_id AND ($2);
  IF NOT FOUND THEN
    RAISE EXCEPTION 'mutada' USING ERRCODE = 'foreign_key_violation', TABLE = TG_TABLE_NAME, CONSTRAINT = TG_TABLE_NAME || '_sujeto_need_valido';
  END IF;
  RETURN NEW;
END \$f\$" -c "CREATE OR REPLACE FUNCTION vt_procedencia_need_valida() RETURNS trigger LANGUAGE plpgsql AS \$f\$
BEGIN
  PERFORM 1 FROM public.need n WHERE n.id = NEW.source_id AND ($(echo "$2" | sed 's/NEW.subject_id/NEW.source_id/g'));
  IF NOT FOUND THEN
    RAISE EXCEPTION 'mutada' USING ERRCODE = 'foreign_key_violation', TABLE = TG_TABLE_NAME, CONSTRAINT = TG_TABLE_NAME || '_procedencia_need_valida';
  END IF;
  RETURN NEW;
END \$f\$" >/dev/null; }
mutacion() { # nombre, esperado, preparación…
  local nombre="$1" esperado="$2"; shift 2
  clonar ${B}8 ${B}m >/dev/null
  "$@"
  local c; c=$(cambian ${B}m); echo "   $nombre → cambian: ${c:-(ninguno)}"
  espera "$nombre cambia exactamente: $esperado" "$([ "$c" = "$esperado" ]; echo $?)"
}
mutacion m1 "337-E2 337-F.region.audit 337-F.region.ia 337-F.region.origen 337-F.region.reunion 337-F.region.activo 337-F.adm-u.audit 337-F.adm-u.ia 337-F.adm-u.origen 337-F.adm-u.reunion 337-F.adm-u.activo 337-F.adm-o.audit 337-F.adm-o.ia 337-F.adm-o.origen 337-F.adm-o.reunion 337-F.adm-o.activo 337-S.vacio 337-S.admisibilidad 337-S.region 337-S.invitacion 337-S.matching 337-S.plataforma " \
  funcion ${B}m "true"
mutacion m3a "337-E2 337-F.adm-u.audit 337-F.adm-u.ia 337-F.adm-u.origen 337-F.adm-u.reunion 337-F.adm-u.activo 337-F.adm-o.audit 337-F.adm-o.ia 337-F.adm-o.origen 337-F.adm-o.reunion 337-F.adm-o.activo 337-S.admisibilidad " \
  funcion ${B}m "n.organization_id = NEW.organization_id OR current_setting('vt.alcance', true) = 'admisibilidad'"
mutacion m3b "337-E2 337-F.region.audit 337-F.region.ia 337-F.region.origen 337-F.region.reunion 337-F.region.activo 337-F.adm-u.audit 337-F.adm-u.ia 337-F.adm-u.origen 337-F.adm-u.reunion 337-F.adm-u.activo 337-F.adm-o.audit 337-F.adm-o.ia 337-F.adm-o.origen 337-F.adm-o.reunion 337-F.adm-o.activo 337-S.admisibilidad 337-S.region 337-S.invitacion 337-S.matching 337-S.plataforma " \
  funcion ${B}m "n.organization_id = NEW.organization_id OR COALESCE(current_setting('vt.alcance', true), '') <> ''"
mutacion m6 "337-E1 337-U.origen-cruzado 337-U.origen-huerfano 337-U.origen-tipo " \
  sup ${B}m -q -c "DROP TRIGGER field_origin_sujeto_need_valido ON field_origin" -c "CREATE TRIGGER field_origin_sujeto_need_valido BEFORE INSERT ON field_origin FOR EACH ROW WHEN (NEW.subject_type = 'need') EXECUTE FUNCTION vt_sujeto_need_valido()"
mutacion m10 "337-B.ia-sin-id " \
  sup ${B}m -q -c "DROP TRIGGER ai_interaction_sujeto_need_valido ON ai_interaction" -c "CREATE TRIGGER ai_interaction_sujeto_need_valido BEFORE INSERT OR UPDATE OF subject_type, subject_id, organization_id ON ai_interaction FOR EACH ROW WHEN ($NORM) EXECUTE FUNCTION vt_sujeto_need_valido()"
mutacion m11 "337-E1 337-P.audit-update 337-P.activo-update " \
  sup ${B}m -q -c "DROP TRIGGER audit_event_sujeto_need_valido ON audit_event" -c "CREATE TRIGGER audit_event_sujeto_need_valido BEFORE INSERT ON audit_event FOR EACH ROW WHEN ($NORM) EXECUTE FUNCTION vt_sujeto_need_valido()" \
     -c "DROP TRIGGER knowledge_asset_procedencia_need_valida ON knowledge_asset" -c "CREATE TRIGGER knowledge_asset_procedencia_need_valida BEFORE INSERT ON knowledge_asset FOR EACH ROW WHEN (NEW.source_type = 'need') EXECUTE FUNCTION vt_procedencia_need_valida()"
mutacion mG "337-G.audit-Need 337-G.audit-NEED 337-G.audit-espacio 337-G.audit-retorno 337-G.audit-nbsp 337-G.ia-Need " \
  sup ${B}m -q -c "DROP TRIGGER audit_event_sujeto_need_valido ON audit_event" -c "CREATE TRIGGER audit_event_sujeto_need_valido BEFORE INSERT OR UPDATE OF subject_type, subject_id, organization_id ON audit_event FOR EACH ROW WHEN (NEW.subject_type = 'need') EXECUTE FUNCTION vt_sujeto_need_valido()" \
     -c "DROP TRIGGER ai_interaction_sujeto_need_valido ON ai_interaction" -c "CREATE TRIGGER ai_interaction_sujeto_need_valido BEFORE INSERT OR UPDATE OF subject_type, subject_id, organization_id ON ai_interaction FOR EACH ROW WHEN (NEW.subject_type = 'need' AND NEW.subject_id IS NOT NULL) EXECUTE FUNCTION vt_sujeto_need_valido()"

echo "════ m08-registro-de-emisiones.sql: EMI-04 mide la política y EMI-04b el disparador ════"
clonar ${B}8 ${B}m >/dev/null
v=$(juez_m08 ${B}m); echo "      │ $(echo "$v" | head -1)"
espera "sin mutar: m08 18 de 18" "$(echo "$v" | head -1 | grep -q '18 PASA, 0 FALLA'; echo $?)"
clonar ${B}8 ${B}m >/dev/null
sup ${B}m -q -c "ALTER POLICY audit_tenant_isolation ON audit_event WITH CHECK (true)" >/dev/null
v=$(juez_m08 ${B}m); echo "      │ $(echo "$v" | head -1)"
espera "mP (WITH CHECK (true) en audit_tenant_isolation): EMI-04 en rojo, las dos filas, y nada más" \
  "$(echo "$v" | head -1 | grep -q '16 PASA, 2 FALLA' && [ "$(echo "$v" | grep -c 'FALLA EMI-04 ')" = "2" ]; echo $?)"
clonar ${B}8 ${B}m >/dev/null
sup ${B}m -q -c "DROP TRIGGER audit_event_sujeto_need_valido ON audit_event" -c "CREATE TRIGGER audit_event_sujeto_need_valido BEFORE INSERT ON audit_event FOR EACH ROW WHEN (false) EXECUTE FUNCTION vt_sujeto_need_valido()" >/dev/null
v=$(juez_m08 ${B}m); echo "      │ $(echo "$v" | head -1)"
espera "mT (disparador que nunca actúa): EMI-04b en rojo, las dos filas, y nada más" \
  "$(echo "$v" | head -1 | grep -q '16 PASA, 2 FALLA' && [ "$(echo "$v" | grep -c 'FALLA EMI-04b ')" = "2" ]; echo $?)"
clonar ${B}8 ${B}m >/dev/null
# mR: la siembra de la suite declara la región; aquí se la quita a la universidad B.
salida=$(sed "s/(:'ORG_B', 'Universidad B de la suite 337', 'universidad', 'Ñuble')/(:'ORG_B', 'Universidad B de la suite 337', 'universidad', NULL)/" "$SUITE" \
  | docker exec -i "$CONT" psql -U postgres -d ${B}m -X -f - 2>&1); rc=$?
espera "mR (universidad sin región): la precondición ABORTA la suite (rc ≠ 0) antes de los casos" \
  "$([ $rc -ne 0 ] && echo "$salida" | grep -q 'precondición' && ! echo "$salida" | grep -q '337-A.audit'; echo $?)"

for b in 0 1 2 3 4 5 6 7 8 9 a m; do borrar ${B}$b; done; rm -f /tmp/m08-$$.err
echo "prueba de la 0105: $fallan fallan | $pasan pasan"
[ "$fallan" -eq 0 ]
