-- m03-el-documento-es-de-su-necesidad.sql — suite de ATAQUE de la migración
-- 0104 (#335, etapa 2.2, SB-3).
--
--   0104  `file_asset (need_id, organization_id)` → `need (id, organization_id)`:
--         el documento de una necesidad es de la organización de esa necesidad.
--
-- Sobre una base sin la 0104 esta suite sale en ROJO: los casos que el diseño
-- cambia de ACEPTA a RECHAZA dan FALLA (medido sobre las 89 migraciones hasta la
-- 0103). Los casos son los F3 del ensayo
-- (`docs/datos/MODELO_REAL_2026-10-03/ensayo-335/casos-335-fase2.sql`;
-- diseño `DISENO_335_SEGUNDA_BARRERA.md` §4.3), ampliados con las condiciones
-- previas del acta (`gobernanza/gates/CONCILIO_2026-10-15_ACTA_335.md` §2):
--   · la siembra declara la MISMA región en la empresa A, la universidad B y el
--     operador E; que la universidad LEA la necesidad convertida (alcance
--     `region`, 0092) y su documento (alcance `admisibilidad`, 0083) (F1.p = 1)
--     y que el operador lea la necesidad del desafío enviado son
--     PRECONDICIONES QUE ABORTAN: sin esas lecturas los contrastes F3.e y F3.f
--     desaparecerían sin fallar;
--   · cada RECHAZA esperado comprueba SQLSTATE Y nombre de la restricción: un
--     rechazo de la RLS o del CHECK `file_asset_un_solo_dueno` no cuenta.
--
-- Requisitos: VT-SEC-TEN-001/004 (aislamiento entre organizaciones); GD-1a,
-- orden del dueño del 01-09 (`0007_file_asset.sql`: los documentos del proyecto
-- se adjuntan a la necesidad).
--
-- Todo ocurre en UNA transacción que termina en ROLLBACK. La partida se siembra
-- como superusuario, con organizaciones, personas e identidades propias; los
-- casos corren como `vt_app_runtime` (sin superusuario ni BYPASSRLS) con el
-- inquilino, la identidad y el alcance fijados como lo hace el API, y dos como
-- `vt_migrator` (propietario de las tablas) con inquilino.
--
-- `pg_temp.intento` ejecuta una o varias sentencias, deshace SIEMPRE lo que
-- hizo, y dice qué hizo el motor: 'aceptado', 'cero' (la RLS dejó la fila
-- fuera), 'rechazado-rls', o 'rechazado-<SQLSTATE>-<restricción>'.
-- Para el juez de la puerta: una sentencia `… AS resultado;` por veredicto.
-- juez: al menos 27 PASA

\set ON_ERROR_STOP on

\set PER1   'b3360000-0000-4000-8000-0000000000f0'
\set IDE1   'b3360000-0000-4000-8000-0000000000f1'
\set PER2   'b3360000-0000-4000-8000-0000000000f2'
\set IDE2   'b3360000-0000-4000-8000-0000000000f3'
-- Organizaciones, todas de la misma región declarada.
\set ORG_A  'b3360000-0000-4000-8000-00000000000a'
\set ORG_B  'b3360000-0000-4000-8000-00000000000b'
\set ORG_C  'b3360000-0000-4000-8000-00000000000c'
\set ORG_E  'b3360000-0000-4000-8000-00000000000e'
-- Necesidades.
\set N_A1   'b3360000-0000-4000-8000-0000000000a1'
\set N_A3   'b3360000-0000-4000-8000-0000000000a3'
\set N_A8   'b3360000-0000-4000-8000-0000000000a8'
\set N_C1   'b3360000-0000-4000-8000-0000000000c1'
\set N_NO   'b3360000-0000-4000-8000-00000000dead'
-- Desafíos de A: d3 enviado (de a3), dd directo.
\set D3     'b3360000-0000-4000-8000-0000000000d3'
\set DD     'b3360000-0000-4000-8000-0000000000dd'
-- Documentos ya escritos: de a1, de a8 y del desafío directo.
\set F_A1   'b3360000-0000-4000-8000-0000000001a1'
\set F_A8   'b3360000-0000-4000-8000-0000000001a8'
\set F_DD   'b3360000-0000-4000-8000-0000000001dd'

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

-- El INSERT del documento de una necesidad, como lo escribe el API
-- (`apps/api/src/db/file-asset.repository.ts`, insertFileAsset).
CREATE FUNCTION pg_temp.sube(p_org uuid, p_need uuid, p_identidad uuid, p_nombre text) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
  SELECT format('INSERT INTO file_asset (organization_id, need_id, uploaded_by, file_name, mime_type, size_bytes, content) '
                'VALUES (%L, %L, %L, %L, %L, 3, %L)', p_org, p_need, p_identidad, p_nombre, 'text/plain', 'abc')
$$;

-- ---------------------------------------------------------------------------
\echo '== Partida: empresa A, universidad B, empresa C y operador E, todas de Ñuble =='
INSERT INTO person (id, full_name) VALUES
  (:'PER1', 'Persona uno de la suite 336'),
  (:'PER2', 'Persona dos de la suite 336');
INSERT INTO vt_identity (id, person_id) VALUES (:'IDE1', :'PER1'), (:'IDE2', :'PER2');

INSERT INTO organization (id, legal_name, kind, region) VALUES
  (:'ORG_A', 'Empresa A de la suite 336',     'empresa',     'Ñuble'),
  (:'ORG_B', 'Universidad B de la suite 336', 'universidad', 'Ñuble'),
  (:'ORG_C', 'Empresa C de la suite 336',     'empresa',     'Ñuble'),
  (:'ORG_E', 'Operador E de la suite 336',    'operador',    'Ñuble');

-- a1 borrador; a3 convertida con desafío ENVIADO (la lee el operador); a8
-- convertida (la lee la universidad de su región); c1 borrador de C.
INSERT INTO need (id, organization_id, created_by, title, status) VALUES
  (:'N_A1', :'ORG_A', :'IDE1', 'A · borrador',                    'draft'),
  (:'N_A3', :'ORG_A', :'IDE1', 'A · convertida, desafío enviado', 'converted'),
  (:'N_A8', :'ORG_A', :'IDE1', 'A · convertida',                  'converted'),
  (:'N_C1', :'ORG_C', :'IDE1', 'C · borrador',                    'draft');

INSERT INTO challenge (id, organization_id, need_id, created_by, title, objective, scope, status) VALUES
  (:'D3', :'ORG_A', :'N_A3', :'IDE1', 'Desafío de a3, enviado', 'Objetivo', 'Alcance', 'submitted'),
  (:'DD', :'ORG_A', NULL,    :'IDE1', 'Desafío directo',        'Objetivo', 'Alcance', 'draft');

INSERT INTO file_asset (id, organization_id, need_id, subject_type, subject_id, uploaded_by, file_name, mime_type, size_bytes, content) VALUES
  (:'F_A1', :'ORG_A', :'N_A1', NULL,        NULL,   :'IDE1', 'a1.txt', 'text/plain', 3, 'abc'),
  (:'F_A8', :'ORG_A', :'N_A8', NULL,        NULL,   :'IDE1', 'a8.txt', 'text/plain', 3, 'abc'),
  (:'F_DD', :'ORG_A', NULL,    'challenge', :'DD',  :'IDE1', 'dd.txt', 'text/plain', 3, 'abc');

SELECT pg_temp.veredicto(
  (SELECT count(*) FROM organization WHERE id IN (:'ORG_A', :'ORG_B', :'ORG_C', :'ORG_E') AND region = 'Ñuble') = 4
  AND (SELECT count(*) FROM need WHERE organization_id IN (:'ORG_A', :'ORG_C')) = 4
  AND (SELECT count(*) FROM file_asset WHERE organization_id = :'ORG_A') = 3
  AND (SELECT submitted_at IS NOT NULL FROM challenge WHERE id = :'D3'),
  '336-00a', 'la partida existe: 4 organizaciones de Ñuble, 4 necesidades, 3 documentos de A y d3 con envío sellado',
  'la partida no se sembró como se describe: el resto de la suite sería vacuo') AS resultado;

SET LOCAL ROLE vt_app_runtime;

\echo '336-00b — PRECONDICIONES: la universidad B lee a8 y su documento; el operador E lee a3. Si no, aborta.'
SELECT pg_temp.veredicto(
  pg_temp.cuenta(:'ORG_B', 'region', :'IDE2', format('SELECT count(*) FROM need WHERE id = %L', :'N_A8')) = 1
  AND pg_temp.cuenta(:'ORG_B', 'admisibilidad', :'IDE2', format('SELECT count(*) FROM file_asset WHERE id = %L', :'F_A8')) = 1,
  '336-00b', 'F1.p: la universidad de la misma región lee la convertida a8 (alcance region, 0092) y su documento (alcance admisibilidad, 0083): 1 y 1',
  'F1.p: la universidad NO lee la convertida o su documento: sin esa lectura F3.e no contrasta nada') AS resultado;
SELECT pg_temp.veredicto(
  pg_temp.cuenta(:'ORG_E', 'admisibilidad', :'IDE2', format('SELECT count(*) FROM need WHERE id = %L', :'N_A3')) = 1,
  '336-00c', 'el operador lee la necesidad a3 del desafío enviado (1 fila)',
  'el operador NO lee a3: sin esa lectura F3.f no contrasta nada') AS resultado;
DO $$
BEGIN
  IF pg_temp.cuenta('b3360000-0000-4000-8000-00000000000b', 'region', 'b3360000-0000-4000-8000-0000000000f3',
                    'SELECT count(*) FROM need WHERE id = ''b3360000-0000-4000-8000-0000000000a8''') <> 1
     OR pg_temp.cuenta('b3360000-0000-4000-8000-00000000000b', 'admisibilidad', 'b3360000-0000-4000-8000-0000000000f3',
                    'SELECT count(*) FROM file_asset WHERE id = ''b3360000-0000-4000-8000-0000000001a8''') <> 1
     OR pg_temp.cuenta('b3360000-0000-4000-8000-00000000000e', 'admisibilidad', 'b3360000-0000-4000-8000-0000000000f3',
                    'SELECT count(*) FROM need WHERE id = ''b3360000-0000-4000-8000-0000000000a3''') <> 1 THEN
    RAISE EXCEPTION 'precondición: la universidad no lee la convertida de su región o el operador no lee lo enviado; la suite no mide F3.e ni F3.f y se detiene';
  END IF;
END
$$;

RESET ROLE;

-- ===========================================================================
-- Estructura: lo que deja la 0104 en el catálogo.
-- ===========================================================================
\echo '336-E — la migración está en esta base'
SELECT pg_temp.veredicto(
  (SELECT count(*) FROM pg_constraint k
    WHERE k.conrelid = 'public.file_asset'::regclass AND k.conname = 'file_asset_need_misma_organizacion'
      AND k.contype = 'f' AND k.convalidated AND k.confdeltype = 'a'
      AND pg_get_constraintdef(k.oid) = 'FOREIGN KEY (need_id, organization_id) REFERENCES need(id, organization_id)') = 1,
  '336-E1', '0104: la clave compuesta (need_id, organization_id) → need (id, organization_id), sin acción al borrar',
  '0104: falta la clave compuesta file_asset_need_misma_organizacion o no tiene la forma descrita') AS resultado;
SELECT pg_temp.veredicto(
  (SELECT count(*) FROM pg_class c
    WHERE c.oid IN ('public.need'::regclass, 'public.file_asset'::regclass)
      AND c.relrowsecurity AND c.relforcerowsecurity) = 2,
  '336-E2', 'need y file_asset siguen con la RLS habilitada y forzada',
  'need o file_asset quedaron sin la RLS forzada') AS resultado;
SELECT pg_temp.veredicto(
  (SELECT pg_get_constraintdef(k.oid) FROM pg_constraint k
    WHERE k.conrelid = 'public.file_asset'::regclass AND k.conname = 'file_asset_un_solo_dueno')
  = 'CHECK ((((need_id IS NOT NULL) AND (subject_type IS NULL) AND (subject_id IS NULL)) OR ((need_id IS NULL) AND (subject_type IS NOT NULL) AND (subject_id IS NOT NULL))))',
  '336-E3', 'el CHECK file_asset_un_solo_dueno no cambia',
  'el CHECK file_asset_un_solo_dueno cambió o falta') AS resultado;

SET LOCAL ROLE vt_app_runtime;

-- ===========================================================================
-- F3 · SB-3 (0104): el documento de una necesidad es de la organización de ella.
-- ===========================================================================
\echo '336-F3 — lo que sigue valiendo'
SELECT pg_temp.espera('336-F3.a', 'la dueña sube un documento a su borrador a1, como el API',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[pg_temp.sube(:'ORG_A', :'N_A1', :'IDE1', 'nuevo.txt')]),
  'aceptado') AS resultado;
SELECT pg_temp.espera('336-F3.a2', 'la dueña sube un documento a su convertida a8',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[pg_temp.sube(:'ORG_A', :'N_A8', :'IDE1', 'nuevo.txt')]),
  'aceptado') AS resultado;
SELECT pg_temp.espera('336-F3.b', 'documento de un desafío (need_id nulo): la clave no se evalúa',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[
    format('INSERT INTO file_asset (organization_id, need_id, subject_type, subject_id, uploaded_by, file_name, mime_type, size_bytes, content) VALUES (%L, NULL, %L, %L, %L, %L, %L, 3, %L)',
           :'ORG_A', 'challenge', :'DD', :'IDE1', 'del-desafio.txt', 'text/plain', 'abc')]),
  'aceptado') AS resultado;
SELECT pg_temp.veredicto(
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[pg_temp.sube(:'ORG_A', :'N_NO', :'IDE1', 'huerfano.txt')])
    IN ('rechazado-23503-file_asset_need_id_fkey', 'rechazado-23503-file_asset_need_misma_organizacion'),
  '336-F3.c', 'need_id inexistente: 23503 por una de las dos claves hacia need',
  'need_id inexistente no se rechazó con 23503 por una clave hacia need') AS resultado;

\echo '336-F3 — la clave lleva la organización (en HEAD se aceptaba: 23503 file_asset_need_misma_organizacion)'
SELECT pg_temp.espera('336-F3.d', 'la empresa C sube un documento suyo a la necesidad a1 de A, sin alcance',
  pg_temp.intento(:'ORG_C', '', :'IDE1', ARRAY[pg_temp.sube(:'ORG_C', :'N_A1', :'IDE1', 'cruzado.txt')]),
  'rechazado-23503-file_asset_need_misma_organizacion') AS resultado;
SELECT pg_temp.espera('336-F3.d2', 'la empresa A sube un documento suyo a la necesidad c1 de C',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[pg_temp.sube(:'ORG_A', :'N_C1', :'IDE1', 'cruzado.txt')]),
  'rechazado-23503-file_asset_need_misma_organizacion') AS resultado;
SELECT pg_temp.espera('336-F3.e', 'la universidad B, que LEE a8, sube un documento propio a ella',
  pg_temp.intento(:'ORG_B', 'region', :'IDE2', ARRAY[pg_temp.sube(:'ORG_B', :'N_A8', :'IDE2', 'propio.txt')]),
  'rechazado-23503-file_asset_need_misma_organizacion') AS resultado;
SELECT pg_temp.espera('336-F3.e2', '…y con el alcance de admisibilidad, igual',
  pg_temp.intento(:'ORG_B', 'admisibilidad', :'IDE2', ARRAY[pg_temp.sube(:'ORG_B', :'N_A8', :'IDE2', 'propio.txt')]),
  'rechazado-23503-file_asset_need_misma_organizacion') AS resultado;
SELECT pg_temp.espera('336-F3.f', 'el operador E, que LEE a3 al revisar, sube un documento propio a ella',
  pg_temp.intento(:'ORG_E', 'admisibilidad', :'IDE2', ARRAY[pg_temp.sube(:'ORG_E', :'N_A3', :'IDE2', 'del-operador.txt')]),
  'rechazado-23503-file_asset_need_misma_organizacion') AS resultado;

\echo '336-F3 — lo que ya se rechazaba se sigue rechazando por lo mismo'
SELECT pg_temp.espera('336-F3.g', 'la universidad sube a a8 a nombre de la dueña: lo rechaza la RLS',
  pg_temp.intento(:'ORG_B', 'region', :'IDE2', ARRAY[pg_temp.sube(:'ORG_A', :'N_A8', :'IDE2', 'colado.txt')]),
  'rechazado-rls') AS resultado;
SELECT pg_temp.espera('336-F3.h', 'necesidad ajena Y sujeto a la vez: lo rechaza el CHECK, que va antes',
  pg_temp.intento(:'ORG_C', '', :'IDE1', ARRAY[
    format('INSERT INTO file_asset (organization_id, need_id, subject_type, subject_id, uploaded_by, file_name, mime_type, size_bytes, content) VALUES (%L, %L, %L, %L, %L, %L, %L, 3, %L)',
           :'ORG_C', :'N_A1', 'challenge', :'DD', :'IDE1', 'dos.txt', 'text/plain', 'abc')]),
  'rechazado-23514-file_asset_un_solo_dueno') AS resultado;
SELECT pg_temp.espera('336-F3.i', 'la aplicación no reescribe un documento (sin UPDATE: 42501)',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[
    format('UPDATE file_asset SET need_id = %L WHERE id = %L', :'N_C1', :'F_A1')]),
  'rechazado-42501-') AS resultado;

\echo '336-F3 — el propietario de las tablas, con inquilino, tampoco cruza (la clave ata a todos)'
RESET ROLE;
SET LOCAL ROLE vt_migrator;
SELECT pg_temp.espera('336-F3.j', 'vt_migrator con el inquilino de C sube un documento de C a a1 de A',
  pg_temp.intento(:'ORG_C', '', :'IDE1', ARRAY[pg_temp.sube(:'ORG_C', :'N_A1', :'IDE1', 'del-propietario.txt')]),
  'rechazado-23503-file_asset_need_misma_organizacion') AS resultado;
SELECT pg_temp.espera('336-F3.k', 'vt_migrator con el inquilino de A reapunta el documento de a1 a c1 de C (UPDATE)',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[
    format('UPDATE file_asset SET need_id = %L WHERE id = %L', :'N_C1', :'F_A1')]),
  'rechazado-23503-file_asset_need_misma_organizacion') AS resultado;
SELECT pg_temp.espera('336-F3.k2', 'vt_migrator con el inquilino de A pasa el documento de a1 a su a8 (UPDATE dentro de A)',
  pg_temp.intento(:'ORG_A', '', :'IDE1', ARRAY[
    format('UPDATE file_asset SET need_id = %L WHERE id = %L', :'N_A8', :'F_A1')]),
  'aceptado') AS resultado;
RESET ROLE;

\echo '336-F3 — el lado referenciado: mover de organización la necesidad o el documento (superusuario, sin RLS)'
-- OBS-1 del CONTRA de la pieza 2 (acta §5): sin estos dos casos, un
-- `ON UPDATE CASCADE` en la clave pasaría sin que nadie lo viera. Antes de la
-- 0104 los dos entraban.
SELECT pg_temp.espera('336-F3.l', 'el superusuario pasa la necesidad a1, que tiene un documento, a la organización C',
  pg_temp.intento(NULL, '', NULL, ARRAY[
    format('UPDATE need SET organization_id = %L WHERE id = %L', :'ORG_C', :'N_A1')]),
  'rechazado-23503-file_asset_need_misma_organizacion') AS resultado;
SELECT pg_temp.espera('336-F3.m', 'el superusuario pasa el documento de a1 a la organización C',
  pg_temp.intento(NULL, '', NULL, ARRAY[
    format('UPDATE file_asset SET organization_id = %L WHERE id = %L', :'ORG_C', :'F_A1')]),
  'rechazado-23503-file_asset_need_misma_organizacion') AS resultado;
SET LOCAL ROLE vt_app_runtime;

-- ===========================================================================
-- Lo que no se rompe: las lecturas de la 0081/0083/0093 y la dueña.
-- ===========================================================================
\echo '336-L — las lecturas siguen como estaban'
SELECT pg_temp.veredicto(
  pg_temp.cuenta(:'ORG_B', 'admisibilidad', :'IDE2', format('SELECT count(*) FROM file_asset WHERE id = %L', :'F_A8')) = 1
  AND pg_temp.cuenta(:'ORG_B', 'admisibilidad', :'IDE2', format('SELECT count(*) FROM file_asset WHERE id = %L', :'F_A1')) = 0,
  '336-L1', 'la universidad lee el documento de la convertida a8 y no el del borrador a1',
  'la universidad dejó de leer el documento de la convertida, o lee el del borrador') AS resultado;
SELECT pg_temp.veredicto(
  pg_temp.cuenta(:'ORG_A', '', :'IDE1', format('SELECT count(*) FROM file_asset WHERE organization_id = %L', :'ORG_A')) = 3,
  '336-L2', 'la dueña ve sus 3 documentos (los intentos de arriba se deshicieron)',
  'la dueña no ve sus 3 documentos: algún intento quedó dentro o la RLS cambió') AS resultado;
SELECT pg_temp.veredicto(
  pg_temp.cuenta(:'ORG_C', '', :'IDE1', format('SELECT count(*) FROM file_asset WHERE organization_id = %L', :'ORG_A')) = 0,
  '336-L3', 'la empresa C no ve ningún documento de A',
  'la empresa C ve documentos de A') AS resultado;

RESET ROLE;
SELECT pg_temp.veredicto(
  (SELECT count(*) FROM file_asset WHERE organization_id IN (:'ORG_A', :'ORG_B', :'ORG_C', :'ORG_E')) = 3
  AND (SELECT need_id FROM file_asset WHERE id = :'F_A1') = :'N_A1'::uuid,
  '336-L4', 'al final hay 3 documentos en la partida y el de a1 sigue en a1',
  'quedó algo de un intento: el arnés no deshizo lo que ejecutó') AS resultado;

ROLLBACK;
