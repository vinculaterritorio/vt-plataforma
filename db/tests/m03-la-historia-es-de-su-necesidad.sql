-- m03-la-historia-es-de-su-necesidad.sql — suite de ATAQUE de la migración
-- 0105 (#335, etapa 2.2, SB-4).
--
--   0105  En `audit_event`, `ai_interaction`, `field_origin`, `meeting` (por
--         `subject_*`) y `knowledge_asset` (por `source_*`), un disparador
--         comprueba AL ESCRIBIR que la necesidad nombrada existe, es visible
--         para quien escribe y es de la MISMA organización que la fila. Sin
--         rama de alcance (I-27): ningún alcance de lectura abre la escritura de
--         historia sobre una necesidad ajena.
--
-- Sobre una base sin la 0105 esta suite sale en ROJO: los casos que el diseño
-- cambia de ACEPTA a RECHAZA dan FALLA (medido sobre las 90 migraciones hasta la
-- 0104). Los casos son los F4 del ensayo
-- (`docs/datos/MODELO_REAL_2026-10-03/ensayo-335/casos-335-fase2.sql`; diseño
-- `DISENO_335_SEGUNDA_BARRERA.md` §4.4) con I-27 en vez de la resolución del
-- 06-10 (el «caso 3», cruzada con alcance sobre una necesidad legible, pasa de
-- «sigue aceptándose» a RECHAZA) y ampliados con las condiciones previas del
-- acta (`gobernanza/gates/CONCILIO_2026-10-15_ACTA_335.md` §2):
--   · la siembra declara la MISMA región en la empresa A, la universidad B y el
--     operador E; que la universidad LEA la necesidad convertida (alcance
--     `region`, 0092; `admisibilidad`, 0083/0093) y que el operador lea la
--     necesidad del desafío enviado son PRECONDICIONES QUE ABORTAN: sin esas
--     lecturas los casos «cruzada con alcance legible» se rechazarían por la RLS
--     de `need` y no medirían la comparación de organización;
--   · todos los alcances que existen se prueban: vacío, `admisibilidad`,
--     `region`, `invitacion`, `matching` y `plataforma`; como `vt_app_runtime` y
--     como superusuario (sin RLS: ahí sólo la comparación de organización
--     sostiene el rechazo);
--   · cada RECHAZA esperado comprueba SQLSTATE Y nombre de la restricción.
--
-- Requisitos: VT-SEC-TEN-001/004 (aislamiento entre organizaciones).
--
-- Todo ocurre en UNA transacción que termina en ROLLBACK. La partida se siembra
-- como superusuario; los casos corren como `vt_app_runtime` (sin superusuario ni
-- BYPASSRLS) con el inquilino, la identidad y el alcance fijados como lo hace el
-- API, algunos como `vt_migrator` (propietario de las tablas) y otros como el
-- superusuario de la sesión.
--
-- `pg_temp.intento` ejecuta una o varias sentencias, deshace SIEMPRE lo que
-- hizo, y dice qué hizo el motor: 'aceptado', 'cero' (ninguna fila),
-- 'rechazado-rls', o 'rechazado-<SQLSTATE>-<restricción>'.
-- Para el juez de la puerta: una sentencia `… AS resultado;` por veredicto.
-- juez: al menos 76 PASA

\set ON_ERROR_STOP on

\set PER1   'b3370000-0000-4000-8000-0000000000f0'
\set IDE1   'b3370000-0000-4000-8000-0000000000f1'
\set PER2   'b3370000-0000-4000-8000-0000000000f2'
\set IDE2   'b3370000-0000-4000-8000-0000000000f3'
-- Organizaciones, todas de la misma región declarada.
\set ORG_A  'b3370000-0000-4000-8000-00000000000a'
\set ORG_B  'b3370000-0000-4000-8000-00000000000b'
\set ORG_C  'b3370000-0000-4000-8000-00000000000c'
\set ORG_E  'b3370000-0000-4000-8000-00000000000e'
-- Necesidades.
\set N_A1   'b3370000-0000-4000-8000-0000000000a1'
\set N_A3   'b3370000-0000-4000-8000-0000000000a3'
\set N_A8   'b3370000-0000-4000-8000-0000000000a8'
\set N_C1   'b3370000-0000-4000-8000-0000000000c1'
\set N_NO   'b3370000-0000-4000-8000-00000000dead'
-- Desafío de A, enviado (de a3).
\set D3     'b3370000-0000-4000-8000-0000000000d3'
-- Historia ya escrita de a1: una reunión y un activo.
\set M_A1   'b3370000-0000-4000-8000-0000000002a1'
\set K_A1   'b3370000-0000-4000-8000-0000000003a1'

BEGIN;

CREATE FUNCTION pg_temp.fijar(p_org uuid, p_alcance text, p_identidad uuid) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('vt.organization_id', COALESCE(p_org::text, ''), true);
  PERFORM set_config('vt.alcance', COALESCE(p_alcance, ''), true);
  PERFORM set_config('vt.identity_id', COALESCE(p_identidad::text, ''), true);
END
$$;

-- Ejecuta las sentencias en orden, como ese inquilino, y lo deshace todo.
-- Lo que se informa es lo que hizo la ÚLTIMA (o el primer error).
CREATE FUNCTION pg_temp.intento(p_org uuid, p_alcance text, p_identidad uuid, p_sql text[]) RETURNS text
LANGUAGE plpgsql AS $$
DECLARE
  n bigint;
  s text;
  restriccion text;
BEGIN
  PERFORM pg_temp.fijar(p_org, p_alcance, p_identidad);
  BEGIN
    FOREACH s IN ARRAY p_sql LOOP
      EXECUTE s;
      GET DIAGNOSTICS n = ROW_COUNT;
    END LOOP;
    RAISE EXCEPTION USING ERRCODE = 'VT000', MESSAGE = n::text;
  EXCEPTION
    WHEN SQLSTATE 'VT000' THEN n := SQLERRM::bigint;
    WHEN OTHERS THEN
      GET STACKED DIAGNOSTICS restriccion = CONSTRAINT_NAME;
      PERFORM pg_temp.fijar(NULL, NULL, NULL);
      IF SQLERRM LIKE '%row-level security%' THEN RETURN 'rechazado-rls'; END IF;
      RETURN 'rechazado-' || SQLSTATE || '-' || COALESCE(restriccion, '');
  END;
  PERFORM pg_temp.fijar(NULL, NULL, NULL);
  IF n = 0 THEN RETURN 'cero'; END IF;
  RETURN 'aceptado';
END
$$;

CREATE FUNCTION pg_temp.cuenta(p_org uuid, p_alcance text, p_identidad uuid, p_sql text) RETURNS bigint
LANGUAGE plpgsql AS $$
DECLARE n bigint;
BEGIN
  PERFORM pg_temp.fijar(p_org, p_alcance, p_identidad);
  EXECUTE p_sql INTO n;
  PERFORM pg_temp.fijar(NULL, NULL, NULL);
  RETURN n;
END
$$;

CREATE FUNCTION pg_temp.veredicto(p_bien boolean, p_id text, p_si text, p_no text) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN p_bien IS TRUE THEN 'PASA  ' || p_id || ' (' || p_si || ')'
              ELSE 'FALLA ' || p_id || ' (' || p_no || ')' END
$$;

CREATE FUNCTION pg_temp.espera(p_id text, p_que text, p_dijo text, p_esperado text) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
  SELECT pg_temp.veredicto(p_dijo = p_esperado, p_id, p_que || ': ' || p_esperado,
                           p_que || ': se esperaba «' || p_esperado || '» y el motor dijo «' || p_dijo || '»')
$$;

-- La fila de historia que nombra la necesidad p_need, a nombre de p_org, como
-- la escribe el API en cada tabla (audit.service.ts, usage.service.ts,
-- origen-del-dato.ts —con su ON CONFLICT—, meeting.service.ts, knowledge.service.ts).
CREATE FUNCTION pg_temp.escribe(p_tabla text, p_org uuid, p_need uuid, p_ide uuid) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE p_tabla
    WHEN 'audit_event' THEN format(
      'INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type, subject_id) '
      'VALUES (%L, %L, %L, %L, %L)', p_org, p_ide, 'NeedUpdated', 'need', p_need)
    WHEN 'ai_interaction' THEN format(
      'INSERT INTO ai_interaction (organization_id, requested_by, purpose, agent_code, subject_type, subject_id, provider, model, outcome) '
      'VALUES (%L, %L, %L, %L, %L, %L, %L, %L, %L)', p_org, p_ide, 'AI-01', 'AI-01', 'need', p_need, 'mock', 'mock', 'ok')
    WHEN 'field_origin' THEN format(
      'INSERT INTO field_origin (organization_id, subject_type, subject_id, field, origin, decided_by) '
      'VALUES (%L, %L, %L, %L, %L, %L) ON CONFLICT ON CONSTRAINT field_origin_pk '
      'DO UPDATE SET origin = EXCLUDED.origin, decided_by = EXCLUDED.decided_by, decided_at = now()',
      p_org, 'need', p_need, 'description', 'ia', p_ide)
    WHEN 'meeting' THEN format(
      'INSERT INTO meeting (organization_id, created_by, title, held_at, modality, subject_type, subject_id) '
      'VALUES (%L, %L, %L, now(), %L, %L, %L)', p_org, p_ide, 'Reunión de la suite 337', 'presencial', 'need', p_need)
    WHEN 'knowledge_asset' THEN format(
      'INSERT INTO knowledge_asset (organization_id, created_by, kind, title, source_type, source_id) '
      'VALUES (%L, %L, %L, %L, %L, %L)', p_org, p_ide, 'informe', 'Activo de la suite 337', 'need', p_need)
  END
$$;

-- Lo que dice el motor cuando la 0105 rechaza en esa tabla.
CREATE FUNCTION pg_temp.rechazo(p_tabla text) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
  SELECT 'rechazado-23503-' || CASE p_tabla WHEN 'knowledge_asset' THEN 'knowledge_asset_procedencia_need_valida'
                                            ELSE p_tabla || '_sujeto_need_valido' END
$$;

-- ---------------------------------------------------------------------------
\echo '== Partida: empresa A, universidad B, empresa C y operador E, todas de Ñuble =='
INSERT INTO person (id, full_name) VALUES
  (:'PER1', 'Persona uno de la suite 337'),
  (:'PER2', 'Persona dos de la suite 337');
INSERT INTO vt_identity (id, person_id) VALUES (:'IDE1', :'PER1'), (:'IDE2', :'PER2');

INSERT INTO organization (id, legal_name, kind, region) VALUES
  (:'ORG_A', 'Empresa A de la suite 337',     'empresa',     'Ñuble'),
  (:'ORG_B', 'Universidad B de la suite 337', 'universidad', 'Ñuble'),
  (:'ORG_C', 'Empresa C de la suite 337',     'empresa',     'Ñuble'),
  (:'ORG_E', 'Operador E de la suite 337',    'operador',    'Ñuble');

-- a1 borrador; a3 convertida con desafío ENVIADO (la lee el operador); a8
-- convertida (la lee la universidad de su región); c1 borrador de C.
INSERT INTO need (id, organization_id, created_by, title, status) VALUES
  (:'N_A1', :'ORG_A', :'IDE1', 'A · borrador',                    'draft'),
  (:'N_A3', :'ORG_A', :'IDE1', 'A · convertida, desafío enviado', 'converted'),
  (:'N_A8', :'ORG_A', :'IDE1', 'A · convertida',                  'converted'),
  (:'N_C1', :'ORG_C', :'IDE1', 'C · borrador',                    'draft');

INSERT INTO challenge (id, organization_id, need_id, created_by, title, objective, scope, status) VALUES
  (:'D3', :'ORG_A', :'N_A3', :'IDE1', 'Desafío de a3, enviado', 'Objetivo', 'Alcance', 'submitted');

-- Historia de a1, escrita por su dueña (como superusuario, antes de medir).
INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type, subject_id) VALUES
  (:'ORG_A', :'IDE1', 'NeedCreated', 'need', :'N_A1');
INSERT INTO field_origin (organization_id, subject_type, subject_id, field, origin, decided_by) VALUES
  (:'ORG_A', 'need', :'N_A1', 'title', 'manual', :'IDE1');
INSERT INTO meeting (id, organization_id, created_by, title, held_at, modality, subject_type, subject_id) VALUES
  (:'M_A1', :'ORG_A', :'IDE1', 'Reunión de a1', now(), 'presencial', 'need', :'N_A1');
INSERT INTO knowledge_asset (id, organization_id, created_by, kind, title, source_type, source_id) VALUES
  (:'K_A1', :'ORG_A', :'IDE1', 'informe', 'Activo de a1', 'need', :'N_A1');

SELECT pg_temp.veredicto(
  (SELECT count(*) FROM organization WHERE id IN (:'ORG_A', :'ORG_B', :'ORG_C', :'ORG_E') AND region = 'Ñuble') = 4
  AND (SELECT count(*) FROM need WHERE organization_id IN (:'ORG_A', :'ORG_C')) = 4
  AND (SELECT submitted_at IS NOT NULL FROM challenge WHERE id = :'D3')
  AND (SELECT count(*) FROM audit_event WHERE subject_id = :'N_A1') = 1
  AND (SELECT count(*) FROM field_origin WHERE subject_id = :'N_A1') = 1
  AND (SELECT count(*) FROM meeting WHERE id = :'M_A1') = 1
  AND (SELECT count(*) FROM knowledge_asset WHERE id = :'K_A1') = 1,
  '337-00a', 'la partida existe: 4 organizaciones de Ñuble, 4 necesidades, d3 enviado y una fila de historia de a1 en cuatro tablas',
  'la partida no se sembró como se describe: el resto de la suite sería vacuo') AS resultado;

SET LOCAL ROLE vt_app_runtime;

\echo '337-00b — PRECONDICIONES: la universidad B lee a8 (region y admisibilidad); el operador E lee a3. Si no, aborta.'
SELECT pg_temp.veredicto(
  pg_temp.cuenta(:'ORG_B', 'region', :'IDE2', format('SELECT count(*) FROM need WHERE id = %L', :'N_A8')) = 1
  AND pg_temp.cuenta(:'ORG_B', 'admisibilidad', :'IDE2', format('SELECT count(*) FROM need WHERE id = %L', :'N_A8')) = 1,
  '337-00b', 'F1.p: la universidad de la misma región lee la convertida a8 con alcance region (0092) y admisibilidad (0083/0093)',
  'F1.p: la universidad NO lee la convertida: los casos de alcance legible no medirían la comparación') AS resultado;
SELECT pg_temp.veredicto(
  pg_temp.cuenta(:'ORG_E', 'admisibilidad', :'IDE2', format('SELECT count(*) FROM need WHERE id = %L', :'N_A3')) = 1,
  '337-00c', 'el operador lee la necesidad a3 del desafío enviado (1 fila)',
  'el operador NO lee a3: los casos del operador no medirían la comparación') AS resultado;
DO $$
BEGIN
  IF pg_temp.cuenta('b3370000-0000-4000-8000-00000000000b', 'region', 'b3370000-0000-4000-8000-0000000000f3',
                    'SELECT count(*) FROM need WHERE id = ''b3370000-0000-4000-8000-0000000000a8''') <> 1
     OR pg_temp.cuenta('b3370000-0000-4000-8000-00000000000b', 'admisibilidad', 'b3370000-0000-4000-8000-0000000000f3',
                    'SELECT count(*) FROM need WHERE id = ''b3370000-0000-4000-8000-0000000000a8''') <> 1
     OR pg_temp.cuenta('b3370000-0000-4000-8000-00000000000e', 'admisibilidad', 'b3370000-0000-4000-8000-0000000000f3',
                    'SELECT count(*) FROM need WHERE id = ''b3370000-0000-4000-8000-0000000000a3''') <> 1 THEN
    RAISE EXCEPTION 'precondición: la universidad no lee la convertida de su región o el operador no lee lo enviado; la suite no mide la comparación de organización y se detiene';
  END IF;
END
$$;

RESET ROLE;

-- ===========================================================================
-- Estructura: lo que deja la 0105 en el catálogo.
-- ===========================================================================
\echo '337-E — la migración está en esta base'
SELECT pg_temp.veredicto(
  (SELECT count(*) FROM pg_trigger t JOIN pg_proc p ON p.oid = t.tgfoid
    WHERE NOT t.tgisinternal AND t.tgenabled = 'O' AND t.tgtype = 23 AND cardinality(t.tgattr::int2[]) = 3
      AND NOT p.prosecdef
      AND (t.tgrelid, t.tgname, p.proname) IN (
        ('public.audit_event'::regclass,     'audit_event_sujeto_need_valido',          'vt_sujeto_need_valido'),
        ('public.ai_interaction'::regclass,  'ai_interaction_sujeto_need_valido',       'vt_sujeto_need_valido'),
        ('public.field_origin'::regclass,    'field_origin_sujeto_need_valido',         'vt_sujeto_need_valido'),
        ('public.meeting'::regclass,         'meeting_sujeto_need_valido',              'vt_sujeto_need_valido'),
        ('public.knowledge_asset'::regclass, 'knowledge_asset_procedencia_need_valida', 'vt_procedencia_need_valida'))) = 5,
  '337-E1', '0105: los cinco disparadores, BEFORE por fila, en INSERT y UPDATE de tres columnas, de invocador',
  '0105: faltan disparadores o no tienen la forma descrita') AS resultado;
SELECT pg_temp.veredicto(
  (SELECT count(*) FROM pg_proc p
    WHERE p.proname IN ('vt_sujeto_need_valido', 'vt_procedencia_need_valida')
      AND p.pronamespace = 'public'::regnamespace
      AND p.prosrc LIKE '%n.organization_id = NEW.organization_id%'
      AND p.prosrc NOT LIKE '%alcance%') = 2,
  '337-E2', 'I-27: las dos funciones comparan la organización y no tienen rama de alcance',
  'I-27: una función no compara la organización o tiene rama de alcance') AS resultado;

SET LOCAL ROLE vt_app_runtime;

-- ===========================================================================
-- 337-A · La dueña escribe la historia de su necesidad (no cambia).
-- ===========================================================================
\echo '337-A — la dueña escribe su historia, como el API'
SELECT pg_temp.espera('337-A.audit', 'A escribe un evento sobre su a1',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[pg_temp.escribe('audit_event', :'ORG_A', :'N_A1', :'IDE1')]),
  'aceptado') AS resultado;
SELECT pg_temp.espera('337-A.ia', 'A registra el consumo de IA sobre su a1',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[pg_temp.escribe('ai_interaction', :'ORG_A', :'N_A1', :'IDE1')]),
  'aceptado') AS resultado;
SELECT pg_temp.espera('337-A.origen', 'A marca el origen de un campo de su a1 (alta)',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[pg_temp.escribe('field_origin', :'ORG_A', :'N_A1', :'IDE1')]),
  'aceptado') AS resultado;
SELECT pg_temp.espera('337-A.origen2', 'A reemplaza el origen de un campo ya marcado (ON CONFLICT DO UPDATE)',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[
    format('INSERT INTO field_origin (organization_id, subject_type, subject_id, field, origin, decided_by) VALUES (%L, %L, %L, %L, %L, %L) '
           'ON CONFLICT ON CONSTRAINT field_origin_pk DO UPDATE SET origin = EXCLUDED.origin, decided_by = EXCLUDED.decided_by, decided_at = now()',
           :'ORG_A', 'need', :'N_A1', 'title', 'ia', :'IDE1')]),
  'aceptado') AS resultado;
SELECT pg_temp.espera('337-A.reunion', 'A registra una reunión sobre su a1',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[pg_temp.escribe('meeting', :'ORG_A', :'N_A1', :'IDE1')]),
  'aceptado') AS resultado;
SELECT pg_temp.espera('337-A.activo', 'A registra un activo con procedencia su a1',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[pg_temp.escribe('knowledge_asset', :'ORG_A', :'N_A1', :'IDE1')]),
  'aceptado') AS resultado;
SELECT pg_temp.espera('337-A.alcance', 'A, con un alcance declarado, escribe un evento sobre su a3',
  pg_temp.intento(:'ORG_A', 'admisibilidad', :'IDE1', ARRAY[pg_temp.escribe('audit_event', :'ORG_A', :'N_A3', :'IDE1')]),
  'aceptado') AS resultado;

\echo '337-B — fuera del tipo need: no cambia'
SELECT pg_temp.espera('337-B.sin-sujeto', 'evento sin sujeto',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[
    format('INSERT INTO audit_event (organization_id, actor_identity, event_type) VALUES (%L, %L, %L)', :'ORG_A', :'IDE1', 'ContextSwitched')]),
  'aceptado') AS resultado;
SELECT pg_temp.espera('337-B.challenge', 'evento de tipo challenge con id inexistente (fuera de SB-4)',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[
    format('INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type, subject_id) VALUES (%L, %L, %L, %L, %L)',
           :'ORG_A', :'IDE1', 'ChallengeUpdated', 'challenge', :'N_NO')]),
  'aceptado') AS resultado;
SELECT pg_temp.espera('337-B.ia-sin-id', 'consumo de IA de tipo need SIN id (nulable por diseño)',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[
    format('INSERT INTO ai_interaction (organization_id, requested_by, purpose, subject_type, subject_id, provider, model, outcome) VALUES (%L, %L, %L, %L, NULL, %L, %L, %L)',
           :'ORG_A', :'IDE1', 'AI-01', 'need', 'mock', 'mock', 'ok')]),
  'aceptado') AS resultado;
SELECT pg_temp.espera('337-B.externo', 'activo con procedencia externo',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[
    format('INSERT INTO knowledge_asset (organization_id, created_by, kind, title, source_type, source_id) VALUES (%L, %L, %L, %L, %L, %L)',
           :'ORG_A', :'IDE1', 'informe', 'Externo 337', 'externo', :'N_NO')]),
  'aceptado') AS resultado;
SELECT pg_temp.espera('337-B.audit-sin-id', 'evento de tipo need SIN id: con tipo need, el id es obligatorio',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[
    format('INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type, subject_id) VALUES (%L, %L, %L, %L, NULL)',
           :'ORG_A', :'IDE1', 'NeedUpdated', 'need')]),
  pg_temp.rechazo('audit_event')) AS resultado;

-- ===========================================================================
-- 337-C · La necesidad nombrada no existe (en HEAD se aceptaba).
-- ===========================================================================
\echo '337-C — huérfana al escribir: 23503 <tabla>_sujeto_need_valido'
SELECT pg_temp.espera('337-C.audit', 'A escribe un evento sobre una necesidad que no existe',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[pg_temp.escribe('audit_event', :'ORG_A', :'N_NO', :'IDE1')]),
  pg_temp.rechazo('audit_event')) AS resultado;
SELECT pg_temp.espera('337-C.ia', 'consumo de IA sobre una necesidad que no existe',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[pg_temp.escribe('ai_interaction', :'ORG_A', :'N_NO', :'IDE1')]),
  pg_temp.rechazo('ai_interaction')) AS resultado;
SELECT pg_temp.espera('337-C.origen', 'origen de campo de una necesidad que no existe',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[pg_temp.escribe('field_origin', :'ORG_A', :'N_NO', :'IDE1')]),
  pg_temp.rechazo('field_origin')) AS resultado;
SELECT pg_temp.espera('337-C.reunion', 'reunión sobre una necesidad que no existe',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[pg_temp.escribe('meeting', :'ORG_A', :'N_NO', :'IDE1')]),
  pg_temp.rechazo('meeting')) AS resultado;
SELECT pg_temp.espera('337-C.activo', 'activo con procedencia una necesidad que no existe',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[pg_temp.escribe('knowledge_asset', :'ORG_A', :'N_NO', :'IDE1')]),
  pg_temp.rechazo('knowledge_asset')) AS resultado;

-- ===========================================================================
-- 337-D · Cruzada SIN alcance: la empresa C escribe filas SUYAS sobre a1 de A.
-- ===========================================================================
\echo '337-D — cruzada sin alcance (en HEAD se aceptaba)'
SELECT pg_temp.espera('337-D.audit', 'C escribe un evento suyo sobre a1 de A',
  pg_temp.intento(:'ORG_C', '', :'IDE1', ARRAY[pg_temp.escribe('audit_event', :'ORG_C', :'N_A1', :'IDE1')]),
  pg_temp.rechazo('audit_event')) AS resultado;
SELECT pg_temp.espera('337-D.ia', 'C registra consumo de IA sobre a1 de A',
  pg_temp.intento(:'ORG_C', '', :'IDE1', ARRAY[pg_temp.escribe('ai_interaction', :'ORG_C', :'N_A1', :'IDE1')]),
  pg_temp.rechazo('ai_interaction')) AS resultado;
SELECT pg_temp.espera('337-D.origen', 'C marca el origen de un campo de a1 de A',
  pg_temp.intento(:'ORG_C', '', :'IDE1', ARRAY[pg_temp.escribe('field_origin', :'ORG_C', :'N_A1', :'IDE1')]),
  pg_temp.rechazo('field_origin')) AS resultado;
SELECT pg_temp.espera('337-D.reunion', 'C cuelga una reunión suya de a1 de A',
  pg_temp.intento(:'ORG_C', '', :'IDE1', ARRAY[pg_temp.escribe('meeting', :'ORG_C', :'N_A1', :'IDE1')]),
  pg_temp.rechazo('meeting')) AS resultado;
SELECT pg_temp.espera('337-D.activo', 'C registra un activo con procedencia a1 de A',
  pg_temp.intento(:'ORG_C', '', :'IDE1', ARRAY[pg_temp.escribe('knowledge_asset', :'ORG_C', :'N_A1', :'IDE1')]),
  pg_temp.rechazo('knowledge_asset')) AS resultado;

\echo '337-G — grafías del tipo: audit_event y ai_interaction no tienen CHECK; no esquivan el disparador'
SELECT pg_temp.espera('337-G.audit-Need', 'C escribe un evento suyo sobre a1 de A con el tipo escrito Need',
  pg_temp.intento(:'ORG_C', '', :'IDE1', ARRAY[
    format('INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type, subject_id) VALUES (%L, %L, %L, %s, %L)',
           :'ORG_C', :'IDE1', 'NeedUpdated', $g$'Need'$g$, :'N_A1')]),
  pg_temp.rechazo('audit_event')) AS resultado;
SELECT pg_temp.espera('337-G.audit-NEED', 'C escribe un evento suyo sobre a1 de A con el tipo escrito NEED',
  pg_temp.intento(:'ORG_C', '', :'IDE1', ARRAY[
    format('INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type, subject_id) VALUES (%L, %L, %L, %s, %L)',
           :'ORG_C', :'IDE1', 'NeedUpdated', $g$'NEED'$g$, :'N_A1')]),
  pg_temp.rechazo('audit_event')) AS resultado;
SELECT pg_temp.espera('337-G.audit-espacio', 'C escribe un evento suyo sobre a1 de A con el tipo escrito espacio',
  pg_temp.intento(:'ORG_C', '', :'IDE1', ARRAY[
    format('INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type, subject_id) VALUES (%L, %L, %L, %s, %L)',
           :'ORG_C', :'IDE1', 'NeedUpdated', $g$'need '$g$, :'N_A1')]),
  pg_temp.rechazo('audit_event')) AS resultado;
SELECT pg_temp.espera('337-G.audit-retorno', 'C escribe un evento suyo sobre a1 de A con el tipo escrito retorno',
  pg_temp.intento(:'ORG_C', '', :'IDE1', ARRAY[
    format('INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type, subject_id) VALUES (%L, %L, %L, %s, %L)',
           :'ORG_C', :'IDE1', 'NeedUpdated', $g$E'need\r'$g$, :'N_A1')]),
  pg_temp.rechazo('audit_event')) AS resultado;
SELECT pg_temp.espera('337-G.audit-nbsp', 'C escribe un evento suyo sobre a1 de A con el tipo escrito nbsp',
  pg_temp.intento(:'ORG_C', '', :'IDE1', ARRAY[
    format('INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type, subject_id) VALUES (%L, %L, %L, %s, %L)',
           :'ORG_C', :'IDE1', 'NeedUpdated', $g$'need' || chr(160)$g$, :'N_A1')]),
  pg_temp.rechazo('audit_event')) AS resultado;
SELECT pg_temp.espera('337-G.ia-Need', 'C registra consumo de IA sobre a1 de A con el tipo escrito Need',
  pg_temp.intento(:'ORG_C', '', :'IDE1', ARRAY[
    format('INSERT INTO ai_interaction (organization_id, requested_by, purpose, subject_type, subject_id, provider, model, outcome) VALUES (%L, %L, %L, %L, %L, %L, %L, %L)',
           :'ORG_C', :'IDE1', 'AI-01', 'Need', :'N_A1', 'mock', 'mock', 'ok')]),
  pg_temp.rechazo('ai_interaction')) AS resultado;
SELECT pg_temp.espera('337-G.ia-NEED-propia', 'control: A registra consumo de IA sobre su a1 con el tipo escrito NEED',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[
    format('INSERT INTO ai_interaction (organization_id, requested_by, purpose, subject_type, subject_id, provider, model, outcome) VALUES (%L, %L, %L, %L, %L, %L, %L, %L)',
           :'ORG_A', :'IDE1', 'AI-01', 'NEED', :'N_A1', 'mock', 'mock', 'ok')]),
  'aceptado') AS resultado;
SELECT pg_temp.espera('337-G.needs', 'un tipo que sólo se parece (needs) no es need: fuera de SB-4',
  pg_temp.intento(:'ORG_C', '', :'IDE1', ARRAY[
    format('INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type, subject_id) VALUES (%L, %L, %L, %L, %L)',
           :'ORG_C', :'IDE1', 'NeedUpdated', 'needs', :'N_A1')]),
  'aceptado') AS resultado;

-- ===========================================================================
-- 337-F · Cruzada CON alcance sobre una necesidad LEGIBLE. I-27: se rechaza
-- (el 06-10 «seguía aceptándose»; en HEAD se acepta).
-- ===========================================================================
\echo '337-F — la universidad B, alcance region, sobre a8 que LEE'
SELECT pg_temp.espera('337-F.region.audit', 'B (region) escribe un evento suyo sobre a8',
  pg_temp.intento(:'ORG_B', 'region', :'IDE2', ARRAY[pg_temp.escribe('audit_event', :'ORG_B', :'N_A8', :'IDE2')]),
  pg_temp.rechazo('audit_event')) AS resultado;
SELECT pg_temp.espera('337-F.region.ia', 'B (region) registra consumo de IA sobre a8',
  pg_temp.intento(:'ORG_B', 'region', :'IDE2', ARRAY[pg_temp.escribe('ai_interaction', :'ORG_B', :'N_A8', :'IDE2')]),
  pg_temp.rechazo('ai_interaction')) AS resultado;
SELECT pg_temp.espera('337-F.region.origen', 'B (region) marca el origen de un campo de a8',
  pg_temp.intento(:'ORG_B', 'region', :'IDE2', ARRAY[pg_temp.escribe('field_origin', :'ORG_B', :'N_A8', :'IDE2')]),
  pg_temp.rechazo('field_origin')) AS resultado;
SELECT pg_temp.espera('337-F.region.reunion', 'B (region) cuelga una reunión suya de a8',
  pg_temp.intento(:'ORG_B', 'region', :'IDE2', ARRAY[pg_temp.escribe('meeting', :'ORG_B', :'N_A8', :'IDE2')]),
  pg_temp.rechazo('meeting')) AS resultado;
SELECT pg_temp.espera('337-F.region.activo', 'B (region) registra un activo con procedencia a8',
  pg_temp.intento(:'ORG_B', 'region', :'IDE2', ARRAY[pg_temp.escribe('knowledge_asset', :'ORG_B', :'N_A8', :'IDE2')]),
  pg_temp.rechazo('knowledge_asset')) AS resultado;

\echo '337-F — la universidad B, alcance admisibilidad, sobre a8 que LEE'
SELECT pg_temp.espera('337-F.adm-u.audit', 'B (admisibilidad) escribe un evento suyo sobre a8',
  pg_temp.intento(:'ORG_B', 'admisibilidad', :'IDE2', ARRAY[pg_temp.escribe('audit_event', :'ORG_B', :'N_A8', :'IDE2')]),
  pg_temp.rechazo('audit_event')) AS resultado;
SELECT pg_temp.espera('337-F.adm-u.ia', 'B (admisibilidad) registra consumo de IA sobre a8',
  pg_temp.intento(:'ORG_B', 'admisibilidad', :'IDE2', ARRAY[pg_temp.escribe('ai_interaction', :'ORG_B', :'N_A8', :'IDE2')]),
  pg_temp.rechazo('ai_interaction')) AS resultado;
SELECT pg_temp.espera('337-F.adm-u.origen', 'B (admisibilidad) marca el origen de un campo de a8',
  pg_temp.intento(:'ORG_B', 'admisibilidad', :'IDE2', ARRAY[pg_temp.escribe('field_origin', :'ORG_B', :'N_A8', :'IDE2')]),
  pg_temp.rechazo('field_origin')) AS resultado;
SELECT pg_temp.espera('337-F.adm-u.reunion', 'B (admisibilidad) cuelga una reunión suya de a8',
  pg_temp.intento(:'ORG_B', 'admisibilidad', :'IDE2', ARRAY[pg_temp.escribe('meeting', :'ORG_B', :'N_A8', :'IDE2')]),
  pg_temp.rechazo('meeting')) AS resultado;
SELECT pg_temp.espera('337-F.adm-u.activo', 'B (admisibilidad) registra un activo con procedencia a8',
  pg_temp.intento(:'ORG_B', 'admisibilidad', :'IDE2', ARRAY[pg_temp.escribe('knowledge_asset', :'ORG_B', :'N_A8', :'IDE2')]),
  pg_temp.rechazo('knowledge_asset')) AS resultado;

\echo '337-F — el operador E, alcance admisibilidad, sobre a3 que LEE al revisar'
SELECT pg_temp.espera('337-F.adm-o.audit', 'E (admisibilidad) escribe un evento suyo sobre a3',
  pg_temp.intento(:'ORG_E', 'admisibilidad', :'IDE2', ARRAY[pg_temp.escribe('audit_event', :'ORG_E', :'N_A3', :'IDE2')]),
  pg_temp.rechazo('audit_event')) AS resultado;
SELECT pg_temp.espera('337-F.adm-o.ia', 'E (admisibilidad) registra consumo de IA sobre a3',
  pg_temp.intento(:'ORG_E', 'admisibilidad', :'IDE2', ARRAY[pg_temp.escribe('ai_interaction', :'ORG_E', :'N_A3', :'IDE2')]),
  pg_temp.rechazo('ai_interaction')) AS resultado;
SELECT pg_temp.espera('337-F.adm-o.origen', 'E (admisibilidad) marca el origen de un campo de a3',
  pg_temp.intento(:'ORG_E', 'admisibilidad', :'IDE2', ARRAY[pg_temp.escribe('field_origin', :'ORG_E', :'N_A3', :'IDE2')]),
  pg_temp.rechazo('field_origin')) AS resultado;
SELECT pg_temp.espera('337-F.adm-o.reunion', 'E (admisibilidad) cuelga una reunión suya de a3',
  pg_temp.intento(:'ORG_E', 'admisibilidad', :'IDE2', ARRAY[pg_temp.escribe('meeting', :'ORG_E', :'N_A3', :'IDE2')]),
  pg_temp.rechazo('meeting')) AS resultado;
SELECT pg_temp.espera('337-F.adm-o.activo', 'E (admisibilidad) registra un activo con procedencia a3',
  pg_temp.intento(:'ORG_E', 'admisibilidad', :'IDE2', ARRAY[pg_temp.escribe('knowledge_asset', :'ORG_E', :'N_A3', :'IDE2')]),
  pg_temp.rechazo('knowledge_asset')) AS resultado;

\echo '337-F — los alcances que no abren la necesidad: invitacion, matching y plataforma'
SELECT pg_temp.espera('337-F.invitacion', 'B (invitacion) escribe un evento suyo sobre a8',
  pg_temp.intento(:'ORG_B', 'invitacion', :'IDE2', ARRAY[pg_temp.escribe('audit_event', :'ORG_B', :'N_A8', :'IDE2')]),
  pg_temp.rechazo('audit_event')) AS resultado;
SELECT pg_temp.espera('337-F.matching', 'E (matching) escribe un evento suyo sobre a3',
  pg_temp.intento(:'ORG_E', 'matching', :'IDE2', ARRAY[pg_temp.escribe('audit_event', :'ORG_E', :'N_A3', :'IDE2')]),
  pg_temp.rechazo('audit_event')) AS resultado;
SELECT pg_temp.espera('337-F.plataforma', 'E (plataforma) escribe un evento suyo sobre a3',
  pg_temp.intento(:'ORG_E', 'plataforma', :'IDE2', ARRAY[pg_temp.escribe('audit_event', :'ORG_E', :'N_A3', :'IDE2')]),
  pg_temp.rechazo('audit_event')) AS resultado;

\echo '337-F — lo que ya se rechazaba: una fila a nombre de la DUEÑA escrita por quien lee'
SELECT pg_temp.espera('337-F.a-nombre-de-la-duena', 'B (region) escribe un evento a nombre de A sobre a8: la RLS de audit_event',
  pg_temp.intento(:'ORG_B', 'region', :'IDE2', ARRAY[pg_temp.escribe('audit_event', :'ORG_A', :'N_A8', :'IDE2')]),
  'rechazado-rls') AS resultado;

-- ===========================================================================
-- 337-U · Cambiar el sujeto por UPDATE (el rol de la aplicación puede en
-- field_origin y meeting).
-- ===========================================================================
\echo '337-U — UPDATE del sujeto, como la dueña'
SELECT pg_temp.espera('337-U.origen-cruzado', 'A reapunta el origen de a1 hacia c1 de C',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[
    format('UPDATE field_origin SET subject_id = %L WHERE subject_type = %L AND subject_id = %L', :'N_C1', 'need', :'N_A1')]),
  pg_temp.rechazo('field_origin')) AS resultado;
SELECT pg_temp.espera('337-U.origen-huerfano', 'A reapunta el origen de a1 hacia una necesidad que no existe',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[
    format('UPDATE field_origin SET subject_id = %L WHERE subject_type = %L AND subject_id = %L', :'N_NO', 'need', :'N_A1')]),
  pg_temp.rechazo('field_origin')) AS resultado;
SELECT pg_temp.espera('337-U.origen-tipo', 'A da de alta un origen de tipo challenge con id inventado y lo vuelve de tipo need',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[
    format('INSERT INTO field_origin (organization_id, subject_type, subject_id, field, origin) VALUES (%L, %L, %L, %L, %L)',
           :'ORG_A', 'challenge', :'N_NO', 'title', 'manual'),
    format('UPDATE field_origin SET subject_type = %L WHERE subject_type = %L AND subject_id = %L', 'need', 'challenge', :'N_NO')]),
  pg_temp.rechazo('field_origin')) AS resultado;
SELECT pg_temp.espera('337-U.origen-otra-columna', 'A cambia el origen sin tocar el sujeto',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[
    format('UPDATE field_origin SET origin = %L WHERE subject_type = %L AND subject_id = %L', 'ia_editado', 'need', :'N_A1')]),
  'aceptado') AS resultado;
SELECT pg_temp.espera('337-U.reunion-cruzada', 'A reapunta su reunión de a1 hacia c1 de C',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[
    format('UPDATE meeting SET subject_id = %L WHERE id = %L', :'N_C1', :'M_A1')]),
  pg_temp.rechazo('meeting')) AS resultado;
SELECT pg_temp.espera('337-U.reunion-otra-columna', 'A retitula su reunión sin tocar el sujeto',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[
    format('UPDATE meeting SET title = %L WHERE id = %L', 'Reunión de a1, retitulada', :'M_A1')]),
  'aceptado') AS resultado;

-- ===========================================================================
-- 337-P · El propietario de las tablas (sujeto a la RLS forzada).
-- ===========================================================================
\echo '337-P — vt_migrator: la barrera también lo ata'
RESET ROLE;
SET LOCAL ROLE vt_migrator;
SELECT pg_temp.espera('337-P.audit-update', 'vt_migrator con el inquilino de A mueve el evento de a1 hacia c1 de C',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[
    format('UPDATE audit_event SET subject_id = %L WHERE subject_type = %L AND subject_id = %L', :'N_C1', 'need', :'N_A1')]),
  pg_temp.rechazo('audit_event')) AS resultado;
SELECT pg_temp.espera('337-P.activo-update', 'vt_migrator con el inquilino de A mueve la procedencia del activo de a1 hacia c1',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[
    format('UPDATE knowledge_asset SET source_id = %L WHERE id = %L', :'N_C1', :'K_A1')]),
  pg_temp.rechazo('knowledge_asset')) AS resultado;
SELECT pg_temp.espera('337-P.ia-update', 'vt_migrator con el inquilino de A da de alta un consumo de IA de a1 y lo reapunta hacia c1',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[
    pg_temp.escribe('ai_interaction', :'ORG_A', :'N_A1', :'IDE1'),
    format('UPDATE ai_interaction SET subject_id = %L WHERE subject_type = %L AND subject_id = %L', :'N_C1', 'need', :'N_A1')]),
  pg_temp.rechazo('ai_interaction')) AS resultado;
SELECT pg_temp.espera('337-P.sin-inquilino', 'coste aceptado: vt_migrator SIN inquilino escribe un evento sobre a1 (no ve ninguna necesidad)',
  pg_temp.intento(NULL, '', NULL, ARRAY[pg_temp.escribe('audit_event', :'ORG_A', :'N_A1', :'IDE1')]),
  pg_temp.rechazo('audit_event')) AS resultado;
SELECT pg_temp.espera('337-P.con-inquilino', 'vt_migrator con el inquilino de A escribe un evento sobre a1',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[pg_temp.escribe('audit_event', :'ORG_A', :'N_A1', :'IDE1')]),
  'aceptado') AS resultado;
RESET ROLE;

-- ===========================================================================
-- 337-S · El superusuario: sin RLS ve todas las necesidades, así que sólo la
-- comparación de organización sostiene el rechazo. Un caso por alcance.
-- ===========================================================================
\echo '337-S — superusuario, fila de E sobre a3 de A, con cada alcance'
SELECT pg_temp.espera('337-S.vacio', 'superusuario sin alcance',
  pg_temp.intento(:'ORG_E', '', :'IDE2', ARRAY[pg_temp.escribe('audit_event', :'ORG_E', :'N_A3', :'IDE2')]),
  pg_temp.rechazo('audit_event')) AS resultado;
SELECT pg_temp.espera('337-S.admisibilidad', 'superusuario con alcance admisibilidad',
  pg_temp.intento(:'ORG_E', 'admisibilidad', :'IDE2', ARRAY[pg_temp.escribe('audit_event', :'ORG_E', :'N_A3', :'IDE2')]),
  pg_temp.rechazo('audit_event')) AS resultado;
SELECT pg_temp.espera('337-S.region', 'superusuario con alcance region',
  pg_temp.intento(:'ORG_E', 'region', :'IDE2', ARRAY[pg_temp.escribe('audit_event', :'ORG_E', :'N_A3', :'IDE2')]),
  pg_temp.rechazo('audit_event')) AS resultado;
SELECT pg_temp.espera('337-S.invitacion', 'superusuario con alcance invitacion',
  pg_temp.intento(:'ORG_E', 'invitacion', :'IDE2', ARRAY[pg_temp.escribe('audit_event', :'ORG_E', :'N_A3', :'IDE2')]),
  pg_temp.rechazo('audit_event')) AS resultado;
SELECT pg_temp.espera('337-S.matching', 'superusuario con alcance matching',
  pg_temp.intento(:'ORG_E', 'matching', :'IDE2', ARRAY[pg_temp.escribe('audit_event', :'ORG_E', :'N_A3', :'IDE2')]),
  pg_temp.rechazo('audit_event')) AS resultado;
SELECT pg_temp.espera('337-S.plataforma', 'superusuario con alcance plataforma',
  pg_temp.intento(:'ORG_E', 'plataforma', :'IDE2', ARRAY[pg_temp.escribe('audit_event', :'ORG_E', :'N_A3', :'IDE2')]),
  pg_temp.rechazo('audit_event')) AS resultado;
SELECT pg_temp.espera('337-S.propia', 'control: superusuario, fila de A sobre a3 de A',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[pg_temp.escribe('audit_event', :'ORG_A', :'N_A3', :'IDE1')]),
  'aceptado') AS resultado;

-- ===========================================================================
-- 337-H · No es integridad referencial (I-20): la historia sobrevive al borrado.
-- ===========================================================================
\echo '337-H — el superusuario borra a1, que tiene historia: la historia se queda'
SELECT pg_temp.veredicto(
  pg_temp.intento(NULL, '', NULL, ARRAY[
    format('DELETE FROM need WHERE id = %L', :'N_A1'),
    format('SELECT 1 FROM audit_event WHERE subject_id = %L UNION ALL SELECT 1 FROM field_origin WHERE subject_id = %L '
           'UNION ALL SELECT 1 FROM meeting WHERE subject_id = %L UNION ALL SELECT 1 FROM knowledge_asset WHERE source_id = %L',
           :'N_A1', :'N_A1', :'N_A1', :'N_A1')]) = 'aceptado',
  '337-H1', 'borrar la necesidad no lo impide la 0105 y deja sus filas de historia nombrándola (sin cascada)',
  'borrar la necesidad falló o se llevó la historia: la 0105 no debe crear dependencia') AS resultado;

-- ===========================================================================
-- Lo que no se rompe: las lecturas y la partida.
-- ===========================================================================
\echo '337-L — las lecturas siguen como estaban y los intentos se deshicieron'
SET LOCAL ROLE vt_app_runtime;
SELECT pg_temp.veredicto(
  pg_temp.cuenta(:'ORG_B', 'region', :'IDE2', format('SELECT count(*) FROM need WHERE id = %L', :'N_A8')) = 1
  AND pg_temp.cuenta(:'ORG_E', 'admisibilidad', :'IDE2', format('SELECT count(*) FROM need WHERE id = %L', :'N_A3')) = 1,
  '337-L1', 'la universidad sigue leyendo a8 y el operador a3',
  'una lectura de la 0081/0092 cambió') AS resultado;
SELECT pg_temp.veredicto(
  pg_temp.cuenta(:'ORG_A', '', :'IDE1', format('SELECT count(*) FROM audit_event WHERE subject_id = %L', :'N_A1')) = 1
  AND pg_temp.cuenta(:'ORG_A', '', :'IDE1', format('SELECT count(*) FROM field_origin WHERE subject_id = %L', :'N_A1')) = 1,
  '337-L2', 'la dueña ve su evento y su origen de a1 (los intentos se deshicieron)',
  'la dueña no ve su historia de a1 como se sembró') AS resultado;
RESET ROLE;
SELECT pg_temp.veredicto(
  (SELECT count(*) FROM audit_event WHERE organization_id IN (:'ORG_A', :'ORG_B', :'ORG_C', :'ORG_E')) = 1
  AND (SELECT count(*) FROM ai_interaction WHERE organization_id IN (:'ORG_A', :'ORG_B', :'ORG_C', :'ORG_E')) = 0
  AND (SELECT count(*) FROM field_origin WHERE organization_id IN (:'ORG_A', :'ORG_B', :'ORG_C', :'ORG_E')) = 1
  AND (SELECT count(*) FROM meeting WHERE organization_id IN (:'ORG_A', :'ORG_B', :'ORG_C', :'ORG_E')) = 1
  AND (SELECT count(*) FROM knowledge_asset WHERE organization_id IN (:'ORG_A', :'ORG_B', :'ORG_C', :'ORG_E')) = 1
  AND (SELECT subject_id FROM meeting WHERE id = :'M_A1') = :'N_A1'::uuid,
  '337-L3', 'al final la partida tiene la historia sembrada y nada más',
  'quedó algo de un intento: el arnés no deshizo lo que ejecutó') AS resultado;

ROLLBACK;
