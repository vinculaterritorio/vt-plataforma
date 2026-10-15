-- m03-el-desafio-es-de-su-necesidad.sql — suite de ATAQUE de las migraciones
-- 0102 y 0103 (#335, etapa 2.2, SB-1 y SB-2), y del REVOKE DELETE sobre
-- challenge de la 0106 (H1 del CONTRA de la pieza 1: caso 335-F2.g).
--
--   0102  `challenge (need_id, organization_id)` → `need (id, organization_id)`
--         y `challenge.need_id` inmutable tras el alta.
--   0103  índice único INCONDICIONAL `challenge_una_conversion_por_necesidad`:
--         una necesidad, un desafío (I-23 del concilio del 15-10-2026).
--
-- Sobre una base sin la 0102 y la 0103 esta suite sale en ROJO: los casos que
-- el diseño cambia de ACEPTA a RECHAZA dan FALLA (medido sobre las 87
-- migraciones hasta la 0101). Los casos son los F1 y F2 del ensayo
-- (`docs/datos/MODELO_REAL_2026-10-03/ensayo-335/casos-335-fase2.sql`), con las
-- condiciones previas del acta (`gobernanza/gates/CONCILIO_2026-10-15_ACTA_335.md` §2):
--   · la siembra declara la MISMA región en la empresa A y en la universidad B,
--     y que la universidad LEA la necesidad convertida en HEAD (F1.p = 1) es una
--     PRECONDICIÓN QUE ABORTA: con la 0093, sin región, la universidad no lee
--     nada y el contraste de F1.q desaparecería sin fallar;
--   · cada RECHAZA esperado comprueba SQLSTATE Y nombre de la restricción: un
--     rechazo de otro disparador (la 0085, el ciclo del desafío) no cuenta.
--
-- Requisitos: VT-M03-RF-002 (convertir conserva la necesidad y el vínculo; volver
-- a convertir → 409), VT-M03-RF-003 (desafío directo), VT-SEC-TEN-001/004.
--
-- Todo ocurre en UNA transacción que termina en ROLLBACK. La partida se siembra
-- como superusuario, con organizaciones, personas e identidades propias; los
-- casos corren como `vt_app_runtime` (sin superusuario ni BYPASSRLS) con el
-- inquilino, la identidad y el alcance fijados como lo hace el API, y uno como
-- `vt_migrator` (propietario de las tablas) con inquilino.
--
-- `pg_temp.intento` ejecuta una o varias sentencias, deshace SIEMPRE lo que
-- hizo, y dice qué hizo el motor: 'aceptado', 'cero' (la RLS dejó la fila
-- fuera), o 'rechazado-<SQLSTATE>-<restricción>' (la restricción vacía si el
-- error no la trae: un P0001 de otro disparador se lee 'rechazado-P0001-').
-- Para el juez de la puerta: una sentencia `… AS resultado;` por veredicto.
-- juez: al menos 37 PASA

\set ON_ERROR_STOP on

-- Personas e identidades: «uno» crea; «dos» revisa (nadie revisa lo suyo).
\set PER1   'b3350000-0000-4000-8000-0000000000f0'
\set IDE1   'b3350000-0000-4000-8000-0000000000f1'
\set PER2   'b3350000-0000-4000-8000-0000000000f2'
\set IDE2   'b3350000-0000-4000-8000-0000000000f3'
-- Organizaciones, todas de la misma región declarada.
\set ORG_A  'b3350000-0000-4000-8000-00000000000a'
\set ORG_B  'b3350000-0000-4000-8000-00000000000b'
\set ORG_C  'b3350000-0000-4000-8000-00000000000c'
\set ORG_E  'b3350000-0000-4000-8000-00000000000e'
-- Necesidades de A (y una de C).
\set N_A1   'b3350000-0000-4000-8000-0000000000a1'
\set N_A2   'b3350000-0000-4000-8000-0000000000a2'
\set N_A3   'b3350000-0000-4000-8000-0000000000a3'
\set N_A5   'b3350000-0000-4000-8000-0000000000a5'
\set N_A6   'b3350000-0000-4000-8000-0000000000a6'
\set N_A7   'b3350000-0000-4000-8000-0000000000a7'
\set N_A8   'b3350000-0000-4000-8000-0000000000a8'
\set N_C1   'b3350000-0000-4000-8000-0000000000c1'
\set N_NO   'b3350000-0000-4000-8000-00000000dead'
-- Desafíos de A.
\set D3     'b3350000-0000-4000-8000-0000000000d3'
\set D5     'b3350000-0000-4000-8000-0000000000d5'
\set D7     'b3350000-0000-4000-8000-0000000000d7'
\set DD     'b3350000-0000-4000-8000-0000000000dd'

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

-- ¿Cuántas filas da la consulta con ese inquilino y alcance?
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

-- F1.i: la dueña reapunta el desafío ENVIADO d3 al borrador a1 y, en la misma
-- subtransacción, el operador cuenta cuántas veces lee a1. Lo deshace todo.
CREATE FUNCTION pg_temp.reapunta_y_lee(p_duena uuid, p_ide_duena uuid, p_revisora uuid, p_ide_revisora uuid,
                                       p_desafio uuid, p_borrador uuid) RETURNS bigint
LANGUAGE plpgsql AS $$
DECLARE n bigint := 0;
BEGIN
  BEGIN
    BEGIN
      PERFORM pg_temp.fijar(p_duena, '', p_ide_duena);
      UPDATE challenge SET need_id = p_borrador WHERE id = p_desafio;
    EXCEPTION WHEN OTHERS THEN NULL;  -- con la 0102 se rechaza: se mide la consecuencia igual
    END;
    PERFORM pg_temp.fijar(p_revisora, 'admisibilidad', p_ide_revisora);
    SELECT count(*) INTO n FROM need WHERE id = p_borrador;
    RAISE EXCEPTION USING ERRCODE = 'VT000', MESSAGE = n::text;
  EXCEPTION WHEN SQLSTATE 'VT000' THEN n := SQLERRM::bigint;
  END;
  PERFORM pg_temp.fijar(NULL, NULL, NULL);
  RETURN n;
END
$$;

CREATE FUNCTION pg_temp.veredicto(p_bien boolean, p_id text, p_si text, p_no text) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN p_bien IS TRUE THEN 'PASA  ' || p_id || ' (' || p_si || ')'
              ELSE 'FALLA ' || p_id || ' (' || p_no || ')' END
$$;

-- Atajo: compara lo que dijo el motor con lo esperado y lo deja escrito.
CREATE FUNCTION pg_temp.espera(p_id text, p_que text, p_dijo text, p_esperado text) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
  SELECT pg_temp.veredicto(p_dijo = p_esperado, p_id, p_que || ': ' || p_esperado,
                           p_que || ': se esperaba «' || p_esperado || '» y el motor dijo «' || p_dijo || '»')
$$;

-- ---------------------------------------------------------------------------
\echo '== Partida: empresa A, universidad B, empresa C y operador E, todas de Ñuble =='
INSERT INTO person (id, full_name) VALUES
  (:'PER1', 'Persona uno de la suite 335'),
  (:'PER2', 'Persona dos de la suite 335');
INSERT INTO vt_identity (id, person_id) VALUES (:'IDE1', :'PER1'), (:'IDE2', :'PER2');

INSERT INTO organization (id, legal_name, kind, region) VALUES
  (:'ORG_A', 'Empresa A de la suite 335',     'empresa',     'Ñuble'),
  (:'ORG_B', 'Universidad B de la suite 335', 'universidad', 'Ñuble'),
  (:'ORG_C', 'Empresa C de la suite 335',     'empresa',     'Ñuble'),
  (:'ORG_E', 'Operador E de la suite 335',    'operador',    'Ñuble');

-- a1 y a2 borradores; a3 convertida con desafío ENVIADO; a5 convertida con
-- desafío en borrador; a6 borrador que se convierte; a7 convertida para el
-- índice; a8 convertida SIN desafío (la lee la universidad de su región).
INSERT INTO need (id, organization_id, created_by, title, status) VALUES
  (:'N_A1', :'ORG_A', :'IDE1', 'A · borrador',                        'draft'),
  (:'N_A2', :'ORG_A', :'IDE1', 'A · otro borrador',                   'draft'),
  (:'N_A3', :'ORG_A', :'IDE1', 'A · convertida, desafío enviado',     'converted'),
  (:'N_A5', :'ORG_A', :'IDE1', 'A · convertida, desafío en borrador', 'converted'),
  (:'N_A6', :'ORG_A', :'IDE1', 'A · borrador que se va a convertir',  'draft'),
  (:'N_A7', :'ORG_A', :'IDE1', 'A · convertida, para el índice',      'converted'),
  (:'N_A8', :'ORG_A', :'IDE1', 'A · convertida sin desafío',          'converted'),
  (:'N_C1', :'ORG_C', :'IDE1', 'C · borrador',                        'draft');

INSERT INTO challenge (id, organization_id, need_id, created_by, title, objective, scope, status) VALUES
  (:'D3', :'ORG_A', :'N_A3', :'IDE1', 'Desafío de a3, enviado',  'Objetivo', 'Alcance', 'submitted'),
  (:'D5', :'ORG_A', :'N_A5', :'IDE1', 'Desafío de a5, borrador', 'Objetivo', 'Alcance', 'draft'),
  (:'D7', :'ORG_A', :'N_A7', :'IDE1', 'Desafío de a7, borrador', 'Objetivo', 'Alcance', 'draft'),
  (:'DD', :'ORG_A', NULL,    :'IDE1', 'Desafío directo',         'Objetivo', 'Alcance', 'draft');

SELECT pg_temp.veredicto(
  (SELECT count(*) FROM organization WHERE id IN (:'ORG_A', :'ORG_B', :'ORG_C', :'ORG_E') AND region = 'Ñuble') = 4
  AND (SELECT count(*) FROM need WHERE organization_id IN (:'ORG_A', :'ORG_C')) = 8
  AND (SELECT count(*) FROM challenge WHERE organization_id = :'ORG_A') = 4
  AND (SELECT submitted_at IS NOT NULL FROM challenge WHERE id = :'D3'),
  '335-00a', 'la partida existe: 4 organizaciones de Ñuble, 8 necesidades, 4 desafíos y d3 con envío sellado',
  'la partida no se sembró como se describe: el resto de la suite sería vacuo') AS resultado;

SET LOCAL ROLE vt_app_runtime;

\echo '335-00b — PRECONDICIÓN: la universidad B lee la convertida a8 de A, de su región (F1.p = 1). Si no, aborta.'
SELECT pg_temp.veredicto(
  pg_temp.cuenta(:'ORG_B', 'region', :'IDE2', format('SELECT count(*) FROM need WHERE id = %L', :'N_A8')) = 1,
  '335-00b', 'F1.p: la universidad de la misma región lee la convertida de la empresa (1 fila)',
  'F1.p: la universidad NO lee la convertida: sin esa lectura F1.q no contrasta nada') AS resultado;
DO $$
BEGIN
  IF pg_temp.cuenta('b3350000-0000-4000-8000-00000000000b', 'region', 'b3350000-0000-4000-8000-0000000000f3',
                    'SELECT count(*) FROM need WHERE id = ''b3350000-0000-4000-8000-0000000000a8''') <> 1 THEN
    RAISE EXCEPTION 'precondición F1.p: la universidad no lee la necesidad convertida de su región; la suite no mide F1.q y se detiene';
  END IF;
END
$$;

RESET ROLE;

-- ===========================================================================
-- Estructura: lo que dejan la 0102 y la 0103 en el catálogo.
-- ===========================================================================
\echo '335-E — las migraciones están en esta base'
SELECT pg_temp.veredicto(
  (SELECT count(*) FROM pg_constraint k
    WHERE k.conrelid = 'public.challenge'::regclass AND k.conname = 'challenge_need_misma_organizacion'
      AND k.contype = 'f' AND k.convalidated AND k.confdeltype = 'a'
      AND pg_get_constraintdef(k.oid) = 'FOREIGN KEY (need_id, organization_id) REFERENCES need(id, organization_id)') = 1,
  '335-E1', '0102: la clave compuesta (need_id, organization_id) → need (id, organization_id), sin acción al borrar',
  '0102: falta la clave compuesta challenge_need_misma_organizacion o no tiene la forma descrita') AS resultado;
SELECT pg_temp.veredicto(
  (SELECT count(*) FROM pg_trigger t
    WHERE t.tgrelid = 'public.challenge'::regclass AND t.tgname = 'challenge_need_id_inmutable'
      AND NOT t.tgisinternal AND t.tgenabled <> 'D' AND t.tgtype = 19) = 1,
  '335-E2', '0102: el disparador challenge_need_id_inmutable, BEFORE UPDATE por fila y encendido',
  '0102: falta el disparador challenge_need_id_inmutable o está apagado') AS resultado;
SELECT pg_temp.veredicto(
  (SELECT count(*) FROM pg_index x
    WHERE x.indexrelid = to_regclass('public.challenge_una_conversion_por_necesidad')
      AND x.indisunique AND x.indisvalid AND x.indpred IS NULL AND NOT x.indnullsnotdistinct
      AND pg_get_indexdef(x.indexrelid) LIKE '%USING btree (need_id)') = 1,
  '335-E3', '0103: índice único INCONDICIONAL sobre challenge (need_id), sin predicado (I-23)',
  '0103: falta el índice challenge_una_conversion_por_necesidad o tiene predicado') AS resultado;
SELECT pg_temp.veredicto(
  (SELECT count(*) FROM pg_class c
    WHERE c.oid IN ('public.need'::regclass, 'public.challenge'::regclass)
      AND c.relrowsecurity AND c.relforcerowsecurity) = 2,
  '335-E4', 'need y challenge siguen con la RLS habilitada y forzada',
  'need o challenge quedaron sin la RLS forzada') AS resultado;

SET LOCAL ROLE vt_app_runtime;

-- ===========================================================================
-- F1 · SB-1 (0102): la clave lleva la organización y need_id es del alta.
-- ===========================================================================
\echo '335-F1 — lo que sigue valiendo: la conversión como la hace el API, el desafío directo, editar'
SELECT pg_temp.espera('335-F1.a', 'la conversión como el API (FOR UPDATE, INSERT del desafío, need a converted)',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[
    format('SELECT * FROM need WHERE id = %L FOR UPDATE', :'N_A6'),
    format('INSERT INTO challenge (organization_id, need_id, created_by, title) VALUES (%L, %L, %L, %L)', :'ORG_A', :'N_A6', :'IDE1', 'Desafío de a6'),
    format('UPDATE need SET status = %L, updated_at = now() WHERE id = %L', 'converted', :'N_A6')]),
  'aceptado') AS resultado;
SELECT pg_temp.espera('335-F1.d', 'desafío directo (need_id nulo)',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[
    format('INSERT INTO challenge (organization_id, need_id, created_by, title) VALUES (%L, NULL, %L, %L)', :'ORG_A', :'IDE1', 'Directo dos')]),
  'aceptado') AS resultado;
SELECT pg_temp.veredicto(
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[
    format('INSERT INTO challenge (organization_id, need_id, created_by, title) VALUES (%L, %L, %L, %L)', :'ORG_A', :'N_NO', :'IDE1', 'Huérfano')])
    IN ('rechazado-23503-challenge_need_id_fkey', 'rechazado-23503-challenge_need_misma_organizacion'),
  '335-F1.e', 'need_id inexistente: 23503 por una de las dos claves hacia need',
  'need_id inexistente no se rechazó con 23503 por una clave hacia need') AS resultado;
SELECT pg_temp.espera('335-F1.f', 'editar el desafío sin tocar need_id',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[
    format('UPDATE challenge SET title = %L WHERE id = %L', 'Retitulado', :'D5')]),
  'aceptado') AS resultado;
SELECT pg_temp.espera('335-F1.g', 'un UPDATE que escribe need_id con el MISMO valor',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[
    format('UPDATE challenge SET need_id = %L WHERE id = %L', :'N_A5', :'D5')]),
  'aceptado') AS resultado;

\echo '335-F1 — need_id es del alta (en HEAD se aceptaba: 23514 challenge_need_id_inmutable)'
SELECT pg_temp.espera('335-F1.h', 'la dueña reapunta el desafío ENVIADO d3 al borrador a1',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[
    format('UPDATE challenge SET need_id = %L WHERE id = %L', :'N_A1', :'D3')]),
  'rechazado-23514-challenge_need_id_inmutable') AS resultado;
SELECT pg_temp.veredicto(
  pg_temp.reapunta_y_lee(:'ORG_A', :'IDE1', :'ORG_E', :'IDE2', :'D3', :'N_A1') = 0,
  '335-F1.i', 'consecuencia: tras intentar reapuntar d3, el operador NO lee el borrador a1 (0 filas)',
  'consecuencia: el operador leyó el BORRADOR a1 porque d3 se reapuntó a él') AS resultado;
SELECT pg_temp.espera('335-F1.k', 'soltar el vínculo de d5 (need_id = NULL)',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[
    format('UPDATE challenge SET need_id = NULL WHERE id = %L', :'D5')]),
  'rechazado-23514-challenge_need_id_inmutable') AS resultado;
SELECT pg_temp.espera('335-F1.m', 'colgar el desafío directo dd de a2 (de nulo a un valor)',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[
    format('UPDATE challenge SET need_id = %L WHERE id = %L', :'N_A2', :'DD')]),
  'rechazado-23514-challenge_need_id_inmutable') AS resultado;

\echo '335-F1 — la clave lleva la organización (en HEAD se aceptaba: 23503 challenge_need_misma_organizacion)'
SELECT pg_temp.espera('335-F1.o', 'la empresa C cuelga un desafío suyo de la necesidad a2 de A, sin alcance',
  pg_temp.intento(:'ORG_C', '', :'IDE1', ARRAY[
    format('INSERT INTO challenge (organization_id, need_id, created_by, title) VALUES (%L, %L, %L, %L)', :'ORG_C', :'N_A2', :'IDE1', 'Cruzado')]),
  'rechazado-23503-challenge_need_misma_organizacion') AS resultado;
SELECT pg_temp.espera('335-F1.q', 'la universidad B, que LEE a8, crea un desafío propio sobre ella',
  pg_temp.intento(:'ORG_B', 'region', :'IDE2', ARRAY[
    format('INSERT INTO challenge (organization_id, need_id, created_by, title) VALUES (%L, %L, %L, %L)', :'ORG_B', :'N_A8', :'IDE2', 'Propio sobre ajena')]),
  'rechazado-23503-challenge_need_misma_organizacion') AS resultado;
SELECT pg_temp.espera('335-F1.q2', '…y con el alcance de admisibilidad, igual',
  pg_temp.intento(:'ORG_B', 'admisibilidad', :'IDE2', ARRAY[
    format('INSERT INTO challenge (organization_id, need_id, created_by, title) VALUES (%L, %L, %L, %L)', :'ORG_B', :'N_A8', :'IDE2', 'Propio sobre ajena')]),
  'rechazado-23503-challenge_need_misma_organizacion') AS resultado;
SELECT pg_temp.espera('335-F1.o2', 'la empresa A cuelga un desafío suyo de la necesidad c1 de C',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[
    format('INSERT INTO challenge (organization_id, need_id, created_by, title) VALUES (%L, %L, %L, %L)', :'ORG_A', :'N_C1', :'IDE1', 'A sobre la de C')]),
  'rechazado-23503-challenge_need_misma_organizacion') AS resultado;

\echo '335-F1 — quien revisa (operador E) sigue leyendo lo enviado, y no reapunta'
SELECT pg_temp.veredicto(
  pg_temp.cuenta(:'ORG_E', 'admisibilidad', :'IDE2', format('SELECT count(*) FROM need WHERE id = %L', :'N_A3')) = 1,
  '335-F1.r', 'el operador lee la necesidad a3 del desafío enviado d3 (1 fila)',
  'el operador ya no lee la necesidad del desafío enviado: la 0102 rompió la lectura de la 0081/0082') AS resultado;
SELECT pg_temp.veredicto(
  pg_temp.cuenta(:'ORG_E', 'admisibilidad', :'IDE2', format('SELECT count(*) FROM challenge WHERE id = %L', :'D3')) = 1,
  '335-F1.r2', 'el operador lee el desafío enviado d3 (1 fila)',
  'el operador ya no lee el desafío enviado d3') AS resultado;
SELECT pg_temp.espera('335-F1.s', 'el operador reapunta d3 al decidir (en HEAD, P0001 del disparador de quien revisa)',
  pg_temp.intento(:'ORG_E', 'admisibilidad', :'IDE2', ARRAY[
    format('UPDATE challenge SET need_id = %L WHERE id = %L', :'N_A1', :'D3')]),
  'rechazado-23514-challenge_need_id_inmutable') AS resultado;

\echo '335-F1.t — el propietario de las tablas, con inquilino, tampoco reapunta'
RESET ROLE;
SET LOCAL ROLE vt_migrator;
SELECT pg_temp.espera('335-F1.t', 'vt_migrator con el inquilino de A reapunta d5 al borrador a1',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[
    format('UPDATE challenge SET need_id = %L WHERE id = %L', :'N_A1', :'D5')]),
  'rechazado-23514-challenge_need_id_inmutable') AS resultado;

-- ===========================================================================
-- F2 · SB-2 (0103): una necesidad, un desafío. Incondicional (I-23).
-- ===========================================================================
\echo '335-F2 — un segundo desafío sobre la misma necesidad (en HEAD se aceptaba: 23505 challenge_una_conversion_por_necesidad)'
SELECT pg_temp.espera('335-F2.i', 'el propietario, con inquilino, tampoco crea un segundo desafío sobre a7',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[
    format('INSERT INTO challenge (organization_id, need_id, created_by, title) VALUES (%L, %L, %L, %L)', :'ORG_A', :'N_A7', :'IDE1', 'Segundo del propietario')]),
  'rechazado-23505-challenge_una_conversion_por_necesidad') AS resultado;
RESET ROLE;
SET LOCAL ROLE vt_app_runtime;

SELECT pg_temp.espera('335-F2.a', 'un segundo desafío VIVO sobre a7',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[
    format('INSERT INTO challenge (organization_id, need_id, created_by, title) VALUES (%L, %L, %L, %L)', :'ORG_A', :'N_A7', :'IDE1', 'Segundo vivo')]),
  'rechazado-23505-challenge_una_conversion_por_necesidad') AS resultado;
SELECT pg_temp.espera('335-F2.c', 'cerrar el desafío d7 (abandono del borrador) sigue valiendo',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[
    format('UPDATE challenge SET status = %L, closed_at = now(), closed_by = %L, closure_reason = %L, updated_at = now() WHERE id = %L',
           'closed', :'IDE1', 'Se abandona el borrador', :'D7')]),
  'aceptado') AS resultado;
SELECT pg_temp.espera('335-F2.d', 'con d7 CERRADO, un desafío nuevo sobre a7: no se reconvierte (I-23)',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[
    format('UPDATE challenge SET status = %L, closed_at = now(), closed_by = %L, closure_reason = %L, updated_at = now() WHERE id = %L',
           'closed', :'IDE1', 'Se abandona el borrador', :'D7'),
    format('INSERT INTO challenge (organization_id, need_id, created_by, title) VALUES (%L, %L, %L, %L)', :'ORG_A', :'N_A7', :'IDE1', 'Nuevo tras el cierre')]),
  'rechazado-23505-challenge_una_conversion_por_necesidad') AS resultado;
SELECT pg_temp.espera('335-F2.e', 'la conversión dos veces seguidas sin el candado del servicio: la segunda no entra',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[
    format('INSERT INTO challenge (organization_id, need_id, created_by, title) VALUES (%L, %L, %L, %L)', :'ORG_A', :'N_A6', :'IDE1', 'Primera conversión'),
    format('INSERT INTO challenge (organization_id, need_id, created_by, title) VALUES (%L, %L, %L, %L)', :'ORG_A', :'N_A6', :'IDE1', 'Segunda conversión')]),
  'rechazado-23505-challenge_una_conversion_por_necesidad') AS resultado;
SELECT pg_temp.espera('335-F2.e2', 'la necesidad convertida SIN desafío (a8) admite su primera conversión',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[
    format('INSERT INTO challenge (organization_id, need_id, created_by, title) VALUES (%L, %L, %L, %L)', :'ORG_A', :'N_A8', :'IDE1', 'El primero de a8')]),
  'aceptado') AS resultado;
SELECT pg_temp.espera('335-F2.f', 'dos desafíos directos más: need_id nulo no compite',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[
    format('INSERT INTO challenge (organization_id, need_id, created_by, title) VALUES (%L, NULL, %L, %L), (%L, NULL, %L, %L)',
           :'ORG_A', :'IDE1', 'Directo tres', :'ORG_A', :'IDE1', 'Directo cuatro')]),
  'aceptado') AS resultado;

-- H1 del CONTRA de la pieza 1 (acta del 15-10, §4): con DELETE sobre challenge,
-- borrar el desafío y crear otro sobre la misma necesidad esquivaba I-23 («una
-- sola vez»). Desde la 0106 la aplicación no borra desafíos: 42501 por
-- privilegio (sin restricción). En HEAD sin la 0106: 'aceptado'.
\echo '335-F2.g — borrar el desafío y volver a crear otro sobre la misma necesidad (0106: sin DELETE)'
SELECT pg_temp.espera('335-F2.g', 'la dueña borra d7 y crea otro desafío sobre a7',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[
    format('DELETE FROM challenge WHERE id = %L', :'D7'),
    format('INSERT INTO challenge (organization_id, need_id, created_by, title) VALUES (%L, %L, %L, %L)', :'ORG_A', :'N_A7', :'IDE1', 'Recreado tras borrar')]),
  'rechazado-42501-') AS resultado;
SELECT pg_temp.espera('335-F2.g2', 'y no basta con borrarlo: el DELETE solo ya se rechaza',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[
    format('DELETE FROM challenge WHERE id = %L', :'D7')]),
  'rechazado-42501-') AS resultado;

-- ===========================================================================
-- Lo que no se rompe: las lecturas de la 0083/0092/0093 y la dueña.
-- ===========================================================================
\echo '335-L — la universidad sigue leyendo; la dueña sigue viendo lo suyo'
SELECT pg_temp.veredicto(
  pg_temp.cuenta(:'ORG_B', 'region', :'IDE2', format('SELECT count(*) FROM need WHERE id IN (%L, %L, %L)', :'N_A3', :'N_A5', :'N_A7')) = 3,
  '335-L1', 'la universidad de la región lee las tres convertidas de A que ya tienen desafío',
  'la universidad dejó de leer una convertida con desafío') AS resultado;
SELECT pg_temp.veredicto(
  pg_temp.cuenta(:'ORG_B', 'region', :'IDE2', format('SELECT count(*) FROM need WHERE id IN (%L, %L)', :'N_A1', :'N_A2')) = 0,
  '335-L2', 'y sigue sin leer los borradores de A',
  'la universidad lee un borrador de A') AS resultado;
SELECT pg_temp.veredicto(
  pg_temp.cuenta(:'ORG_A', '', :'IDE1', format('SELECT count(*) FROM challenge WHERE organization_id = %L', :'ORG_A')) = 4,
  '335-L3', 'la dueña ve sus 4 desafíos (los intentos de arriba se deshicieron)',
  'la dueña no ve sus 4 desafíos: algún intento quedó dentro o la RLS cambió') AS resultado;
SELECT pg_temp.veredicto(
  pg_temp.cuenta(:'ORG_C', '', :'IDE1', format('SELECT count(*) FROM challenge WHERE organization_id = %L', :'ORG_A')) = 0,
  '335-L4', 'la empresa C no ve ningún desafío de A',
  'la empresa C ve desafíos de A') AS resultado;

RESET ROLE;
SELECT pg_temp.veredicto(
  (SELECT count(*) FROM challenge WHERE need_id = :'N_A7') = 1
  AND (SELECT need_id FROM challenge WHERE id = :'D3') = :'N_A3'::uuid
  AND (SELECT need_id FROM challenge WHERE id = :'DD') IS NULL,
  '335-L5', 'al final, a7 tiene un desafío, d3 sigue en a3 y dd sigue directo',
  'quedó algo de un intento: el arnés no deshizo lo que ejecutó') AS resultado;

ROLLBACK;
