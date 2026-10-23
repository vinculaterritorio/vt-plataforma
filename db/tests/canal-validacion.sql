-- canal-validacion.sql — #005, T013–T015: el alcance `canal_validacion`
-- (migración 0124) y sus políticas y disparador, medidos como vt_app_runtime.
--
-- LO QUE MIDE (14 veredictos):
--   005-001 el validador NO lee la necesidad del canal ajena sin declarar el alcance;
--   005-002 declarándolo, con mandato, la lee (la cola cruza inquilinos);
--   005-003 declarándolo SIN mandato (una empresa), no la lee: la base comprueba la capacidad;
--   005-004 las de plataforma ajena siguen siendo sólo de su dueña;
--   005-005 admitir (draft→structured + visibilidad) es aceptado para el mandato;
--   005-006 el disparador impide reescribir el contenido al decidir;
--   005-007 el disparador impide fijar la visibilidad fuera de la admisión;
--   005-008 el disparador cierra las transiciones: la admitida no vuelve a draft;
--   005-009 la archivada ya no se actualiza (USING la excluye: cero filas);
--   005-010 el desafío nace de la necesidad del canal AJENA en la ORGANIZACIÓN
--          DE LA NECESIDAD (0102), a nombre de quien convierte;
--   005-011 el desafío del canal exige identidad de la sesión (a) y mandato (b);
--   005-012 el desafío del canal rechaza una necesidad que no está admitida;
--   005-013 la dueña sigue editando lo suyo sin alcance (regresión del camino de siempre);
--   005-014 la convertida deja de leerse fuera de la transacción que la convirtió;
--   005-015 la constancia del acto cae en el historial de la DUEÑA, con quién validó;
--   005-016 sin reviewerOrganizationId (o con otro valor), la constancia no se escribe.
--
-- La partida principal ocurre en UNA transacción que termina en ROLLBACK, como
-- `m03-el-desafio-es-de-su-necesidad.sql`: se siembra como quien ejecuta el
-- archivo (superusuario, sin RLS) y los casos corren como `vt_app_runtime`
-- con el inquilino, la identidad y el alcance fijados como lo hace el API. El
-- veredicto 005-014 es la excepción: «fuera de la transacción que la convirtió»
-- no se puede medir desde dentro, así que cierra una mini-partida que SÍ se
-- confirma y se lee desde otra transacción (y se limpia al terminar).
--
-- juez: al menos 16 PASA

\set ON_ERROR_STOP on

-- Actores propios de la suite (prefijo c5a1): «val» valida (con mandato),
-- «ter» es la territorial dueña del canal, «emp» es una empresa sin mandato.
\set VAL  c5a10000-0000-4000-8000-0000000000a1
\set TER  c5a10000-0000-4000-8000-0000000000b1
\set EMP  c5a10000-0000-4000-8000-0000000000c1
\set PER1 c5a10000-0000-4000-8000-0000000000f1
\set IDE1 c5a10000-0000-4000-8000-0000000000f2
\set D1   c5a10000-0000-4000-8000-0000000000d1
\set D2   c5a10000-0000-4000-8000-0000000000d2
\set D3   c5a10000-0000-4000-8000-0000000000d3

-- ── Instrumentos ─────────────────────────────────────────────────────────────
-- Las funciones se crean FUERA de la transacción de la partida: son objetos de
-- sesión y si nacieran dentro, el ROLLBACK de la partida las destruiría
-- (medido: «schema pg_temp does not exist» en la segunda partida).
CREATE FUNCTION pg_temp.fijar(p_org uuid, p_alcance text, p_identidad uuid) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('vt.organization_id', COALESCE(p_org::text, ''), true);
  PERFORM set_config('vt.alcance', COALESCE(p_alcance, ''), true);
  PERFORM set_config('vt.identity_id', COALESCE(p_identidad::text, ''), true);
END
$$;

-- Ejecuta las sentencias en orden, como ese inquilino, y lo DESHACE TODO:
-- el bloque EXCEPTION es una subtransacción, y la excepción de control VT000
-- la revierte antes de devolver el veredicto. Sirve para los rechazos —el
-- estado de la tabla no importa—; para los pasos que deben quedar escritos
-- está `pg_temp.afecta`. Lo que se informa es lo que hizo la ÚLTIMA sentencia
-- (o el primer error).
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

-- Ejecuta UNA sentencia como ese inquilino y LA DEJA VALER: devuelve cuántas
-- filas afectó. A diferencia de `intento` no abre subtransacción, así que lo
-- que escribe persiste en la transacción de la suite. Es para los pasos que
-- deben quedar escritos (admitir, archivar, colgar el desafío): si el motor
-- las rechaza, el error sube y la suite entera cae, que es lo correcto para
-- un paso que se ESPERA aceptado.
CREATE FUNCTION pg_temp.afecta(p_org uuid, p_alcance text, p_identidad uuid, p_sql text) RETURNS bigint
LANGUAGE plpgsql AS $$
DECLARE n bigint;
BEGIN
  PERFORM pg_temp.fijar(p_org, p_alcance, p_identidad);
  EXECUTE p_sql;
  GET DIAGNOSTICS n = ROW_COUNT;
  PERFORM pg_temp.fijar(NULL, NULL, NULL);
  RETURN n;
END
$$;

-- ── La partida ───────────────────────────────────────────────────────────────
-- La territorial (…b1) deja DOS borradores del canal; el validador (…a1) tiene
-- mandato; la empresa (…c1) no. El validador no es dueño de nada de esto.
BEGIN;
INSERT INTO organization (id, legal_name, kind, comuna_cut) VALUES
  (:'VAL', 'Universidad de la suite c5a1', 'universidad', NULL),
  (:'TER', 'Corporación territorial de la suite c5a1', 'territorial', '16101'),
  (:'EMP', 'Empresa de la suite c5a1', 'empresa', NULL);
INSERT INTO person (id, full_name) VALUES (:'PER1', 'Persona de la suite c5a1');
INSERT INTO vt_identity (id, person_id) VALUES (:'IDE1', :'PER1');
INSERT INTO canal_validador (organization_id) VALUES (:'VAL');
INSERT INTO need (id, organization_id, created_by, title, description, commune_cut,
                  origin, sector_code, contact_email) VALUES
  (:'D1', :'TER', :'IDE1', 'Borrador uno del canal', 'texto uno', '16101', 'canal_formulario', 'salud', 'contacto@c5a1.cl'),
  (:'D2', :'TER', :'IDE1', 'Borrador dos del canal', 'texto dos', '16101', 'canal_formulario', 'salud', 'contacto@c5a1.cl'),
  (:'D3', :'TER', :'IDE1', 'Borrador tres del canal', 'texto tres', '16101', 'canal_formulario', 'salud', 'contacto@c5a1.cl');

SET ROLE vt_app_runtime;

-- ---------------------------------------------------------------------------
\echo '== (001–004) El alcance abre SÓLO para el mandato y SÓLO lo del canal =='
SELECT CASE WHEN pg_temp.cuenta(:'VAL', '', :'IDE1',
    'SELECT count(*) FROM need WHERE id = ''' || :'D1' || '''') = 0
  THEN 'PASA  005-001 (sin vt.alcance = canal_validacion, cero filas ajenas)'
  ELSE 'FALLA 005-001 (el validador leyó lo ajeno sin declarar el alcance)'
END AS resultado;

SELECT CASE WHEN pg_temp.cuenta(:'VAL', 'canal_validacion', :'IDE1',
    'SELECT count(*) FROM need WHERE id = ''' || :'D1' || ''''
    || ' AND status = ''draft'' AND origin = ''canal_formulario''') = 1
  THEN 'PASA  005-002 (con mandato, el validador lee el borrador del canal ajeno)'
  ELSE 'FALLA 005-002 (con alcance y mandato, el borrador no se lee)'
END AS resultado;

SELECT CASE WHEN pg_temp.cuenta(:'EMP', 'canal_validacion', :'IDE1',
    'SELECT count(*) FROM need WHERE id = ''' || :'D1' || '''') = 0
  THEN 'PASA  005-003 (el alcance sin mandato abre cero filas: la base comprueba la capacidad)'
  ELSE 'FALLA 005-003 (una empresa sin mandato leyó el canal declarando el alcance)'
END AS resultado;

SELECT CASE WHEN pg_temp.cuenta(:'VAL', 'canal_validacion', :'IDE1',
    'SELECT count(*) FROM need WHERE origin = ''plataforma'' AND organization_id <> ''' || :'VAL' || '''') = 0
  THEN 'PASA  005-004 (las de plataforma ajena siguen siendo sólo de su dueña)'
  ELSE 'FALLA 005-004 (el alcance del canal enseñó una necesidad de plataforma ajena)'
END AS resultado;

-- ---------------------------------------------------------------------------
\echo '== (005) Admitir: draft→structured + visibilidad, para el mandato =='
-- Este paso y los de archivar DEBEN quedar escritos: van con `afecta`, que no
-- abre subtransacción.
SELECT CASE WHEN pg_temp.afecta(:'VAL', 'canal_validacion', :'IDE1',
    'UPDATE need SET status = ''structured'', visibility = ''ecosystem'', version = version + 1, updated_at = now()'
    || ' WHERE id = ''' || :'D1' || ''' AND status = ''draft''') = 1
  AND pg_temp.cuenta(:'VAL', 'canal_validacion', :'IDE1',
    'SELECT count(*) FROM need WHERE id = ''' || :'D1' || ''''
    || ' AND status = ''structured'' AND visibility = ''ecosystem''') = 1
  THEN 'PASA  005-005 (admitir abre el borrador a ecosistema)'
  ELSE 'FALLA 005-005 (el mandato no pudo admitir el borrador del canal)'
END AS resultado;

-- ---------------------------------------------------------------------------
\echo '== (006–008) El disparador cierra el acto a su evidencia =='
SELECT CASE WHEN pg_temp.intento(:'VAL', 'canal_validacion', :'IDE1', ARRAY[
    'UPDATE need SET status = ''structured'', visibility = ''ecosystem'', title = ''contenido tocado'''
    || ' WHERE id = ''' || :'D2' || ''' AND status = ''draft'''
  ]) LIKE 'rechazado-P0001-%'
  THEN 'PASA  005-006 (quien valida no reescribe el contenido: el disparador lo rechaza)'
  ELSE 'FALLA 005-006 (la admisión movió el título del gestor)'
END AS resultado;

SELECT CASE WHEN pg_temp.intento(:'VAL', 'canal_validacion', :'IDE1', ARRAY[
    'UPDATE need SET status = ''archived'', visibility = ''public'''
    || ' WHERE id = ''' || :'D2' || ''' AND status = ''draft'''
  ]) LIKE 'rechazado-P0001-%'
  THEN 'PASA  005-007 (la visibilidad sólo se fija al admitir, no al archivar)'
  ELSE 'FALLA 005-007 (archivar movió la visibilidad)'
END AS resultado;

SELECT CASE WHEN pg_temp.intento(:'VAL', 'canal_validacion', :'IDE1', ARRAY[
    'UPDATE need SET status = ''draft'', updated_at = now()'
    || ' WHERE id = ''' || :'D1' || ''' AND status = ''structured'''
  ]) LIKE 'rechazado-P0001-%'
  THEN 'PASA  005-008 (la admitida no vuelve a borrador: no hay transición de retorno)'
  ELSE 'FALLA 005-008 (la admitida volvió a draft)'
END AS resultado;

-- ---------------------------------------------------------------------------
\echo '== (009) La archivada sale de la cola y ya no se actualiza =='
-- Archivar d2 DEBE quedar escrito (afecta); el intento de volverla a draft se
-- mide sobre lo archivado y se deshace solo.
SELECT CASE WHEN pg_temp.afecta(:'VAL', 'canal_validacion', :'IDE1',
        'UPDATE need SET status = ''archived'', version = version + 1, updated_at = now()'
        || ' WHERE id = ''' || :'D2' || ''' AND status = ''draft''') = 1
  AND pg_temp.intento(:'VAL', 'canal_validacion', :'IDE1', ARRAY[
        'UPDATE need SET status = ''draft'', updated_at = now()'
        || ' WHERE id = ''' || :'D2' || ''' AND status = ''archived'''
      ]) = 'cero'
  THEN 'PASA  005-009 (sobre la archivada, el UPDATE afecta cero filas: USING la excluye)'
  ELSE 'FALLA 005-009 (la archivada aceptó escritura o no archivó)'
END AS resultado;

-- ---------------------------------------------------------------------------
\echo '== (010–012) El desafío nace de la necesidad del canal ajena =='
SELECT CASE WHEN pg_temp.afecta(:'VAL', 'canal_validacion', :'IDE1',
    'INSERT INTO challenge (organization_id, need_id, created_by, title) VALUES ('
    || '''' || :'TER' || ''', ''' || :'D1' || ''', ''' || :'IDE1' || ''', ''Desafío de la suite del canal'')'
  ) = 1
  THEN 'PASA  005-010a (el mandato cuelga el desafío de la necesidad del canal ajena)'
  ELSE 'FALLA 005-010a (el mandato no pudo colgar el desafío de la admitida)'
END AS resultado;

-- La org del desafío la mira el propietario de la tabla (la transacción se
-- deshace al final): para el runtime del validador, un desafío ajeno sigue
-- sin leerse — eso también es del diseño.
RESET ROLE;
SELECT CASE WHEN (SELECT organization_id FROM challenge WHERE need_id = :'D1') = :'VAL'
  THEN 'FALLA 005-010b (el desafío nació en el validador, no en la dueña de la necesidad)'
  ELSE 'PASA  005-010b (el desafío nace en la ORGANIZACIÓN DE LA NECESIDAD, 0102)'
END AS resultado;
SET ROLE vt_app_runtime;

SELECT CASE WHEN pg_temp.intento(:'VAL', 'canal_validacion', NULL, ARRAY[
    'INSERT INTO challenge (organization_id, need_id, created_by, title) VALUES ('
    || '''' || :'TER' || ''', ''' || :'D1' || ''', ''' || :'IDE1' || ''', ''Sin identidad en la sesión'')'
  ]) = 'rechazado-rls'
  THEN 'PASA  005-011a (el desafío del canal exige identidad de la sesión: created_by = vt_current_identity())'
  ELSE 'FALLA 005-011a (el desafío del canal se insertó sin identidad)'
END AS resultado;

SELECT CASE WHEN pg_temp.intento(:'EMP', 'canal_validacion', :'IDE1', ARRAY[
    'INSERT INTO challenge (organization_id, need_id, created_by, title) VALUES ('
    || '''' || :'TER' || ''', ''' || :'D1' || ''', ''' || :'IDE1' || ''', ''Sin mandato'')'
  ]) = 'rechazado-rls'
  THEN 'PASA  005-011b (el desafío del canal exige mandato vigente)'
  ELSE 'FALLA 005-011b (una empresa sin mandato colgó un desafío del canal)'
END AS resultado;

SELECT CASE WHEN pg_temp.intento(:'VAL', 'canal_validacion', :'IDE1', ARRAY[
    'INSERT INTO challenge (organization_id, need_id, created_by, title) VALUES ('
    || '''' || :'TER' || ''', ''' || :'D2' || ''', ''' || :'IDE1' || ''', ''Sobre una no admitida'')'
  ]) = 'rechazado-rls'
  THEN 'PASA  005-012 (el desafío del canal exige la necesidad ADMITIDA: la archivada no se cuelga)'
  ELSE 'FALLA 005-012 (colgaron un desafío de una necesidad del canal no admitida)'
END AS resultado;

-- ---------------------------------------------------------------------------
\echo '== (013) La dueña sigue como siempre =='
SELECT CASE WHEN pg_temp.afecta(:'TER', '', :'IDE1',
    'UPDATE need SET title = ''Borrador dos, editado por su dueña'', version = version + 1, updated_at = now()'
    || ' WHERE id = ''' || :'D2' || ''''
  ) = 1
  THEN 'PASA  005-013 (la dueña sigue editando lo suyo sin alcance: regresión del camino de siempre)'
  ELSE 'FALLA 005-013 (el disparador del canal trabó a la dueña en lo suyo)'
END AS resultado;

-- ---------------------------------------------------------------------------
\echo '== (015–016) La constancia cae en el historial de la dueña =='
SELECT CASE WHEN pg_temp.afecta(:'VAL', 'canal_validacion', :'IDE1',
        'UPDATE need SET status = ''structured'', visibility = ''ecosystem'', version = version + 1, updated_at = now()'
        || ' WHERE id = ''' || :'D3' || ''' AND status = ''draft''') = 1
  AND pg_temp.afecta(:'VAL', 'canal_validacion', :'IDE1',
        'INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type, subject_id, performed_by_ai, detail, correlation_id) VALUES ('
        || '''' || :'TER' || ''', ''' || :'IDE1' || ''', ''NeedAdmitted'', ''need'', ''' || :'D3' || ''', false, '''
        || '{"subjectId":"' || :'D3' || '","from":"draft","to":"structured","visibility":"ecosystem","reviewerOrganizationId":"' || :'VAL' || '"}'
        || '''::jsonb, ''c5a1'')') = 1
  AND pg_temp.cuenta(:'TER', '', :'IDE1',
        'SELECT count(*) FROM audit_event WHERE subject_id = ''' || :'D3' || '''') = 1
  THEN 'PASA  005-015 (la constancia cae en el historial de la DUEÑA, con reviewerOrganizationId = quien validó)'
  ELSE 'FALLA 005-015 (la constancia no cayó en el historial de la dueña)'
END AS resultado;

SELECT CASE WHEN pg_temp.intento(:'VAL', 'canal_validacion', :'IDE1', ARRAY[
        'INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type, subject_id, performed_by_ai, detail, correlation_id) VALUES ('
        || '''' || :'TER' || ''', ''' || :'IDE1' || ''', ''NeedAdmitted'', ''need'', ''' || :'D3' || ''', false, ''{}''::jsonb, ''c5a1'')'
      ]) = 'rechazado-rls'
  THEN 'PASA  005-016 (sin reviewerOrganizationId la constancia no se escribe: la política la exige igual al inquilino)'
  ELSE 'FALLA 005-016 (la constancia se escribió sin decir quién validó)'
END AS resultado;

RESET ROLE;
ROLLBACK;

-- ---------------------------------------------------------------------------
\echo '== (014) La convertida se cierra fuera de su transacción =='
-- «El validador ya no lee la convertida» es una promesa sobre OTRA
-- transacción: dentro de la que convierte, la política la deja leer a propósito
-- (PostgreSQL exige que la fila nueva del UPDATE sea visible para las políticas
-- SELECT). La partida de arriba se deshizo entera en el ROLLBACK: aquí se
-- siembra una necesidad nueva, se convierte y se CONFIRMA, y la lectura se
-- mide desde una transacción distinta.
BEGIN;
-- Idempotente de verdad: una corrida anterior que abortara antes de la
-- limpieza pudo dejar la partida a medias (medido: organization_pkey).
DELETE FROM challenge WHERE need_id = :'D2';
DELETE FROM need WHERE id = :'D2';
INSERT INTO organization (id, legal_name, kind, comuna_cut) VALUES
  (:'VAL', 'Universidad de la suite c5a1', 'universidad', NULL),
  (:'TER', 'Corporación territorial de la suite c5a1', 'territorial', '16101')
ON CONFLICT (id) DO NOTHING;
INSERT INTO person (id, full_name) VALUES (:'PER1', 'Persona de la suite c5a1') ON CONFLICT (id) DO NOTHING;
INSERT INTO vt_identity (id, person_id) VALUES (:'IDE1', :'PER1') ON CONFLICT (id) DO NOTHING;
INSERT INTO canal_validador (organization_id) VALUES (:'VAL') ON CONFLICT (organization_id) DO NOTHING;
INSERT INTO need (id, organization_id, created_by, title, description, commune_cut,
                  origin, sector_code, contact_email)
VALUES (:'D2', :'TER', :'IDE1', 'Borrador de la segunda partida', 'texto', '16101',
        'canal_formulario', 'salud', 'contacto@c5a1.cl');
COMMIT;

SET ROLE vt_app_runtime;
BEGIN;
SELECT pg_temp.afecta(:'VAL', 'canal_validacion', :'IDE1',
  'UPDATE need SET status = ''structured'', visibility = ''ecosystem'', version = version + 1, updated_at = now()'
  || ' WHERE id = ''' || :'D2' || ''' AND status = ''draft''') AS admitida;
SELECT pg_temp.afecta(:'VAL', 'canal_validacion', :'IDE1',
  'UPDATE need SET status = ''converted'', updated_at = now()'
  || ' WHERE id = ''' || :'D2' || ''' AND status = ''structured''') AS convertida;
COMMIT;

BEGIN;
SELECT CASE WHEN pg_temp.cuenta(:'VAL', 'canal_validacion', :'IDE1',
        'SELECT count(*) FROM need WHERE id = ''' || :'D2' || '''') = 0
  THEN 'PASA  005-014 (la convertida vuelve a ser sólo de su dueña: el validador ya no la lee)'
  ELSE 'FALLA 005-014 (la convertida sigue leyéndose para el validador fuera de su transacción)'
END AS resultado;
COMMIT;

-- Limpieza de la mini-partida confirmada.
RESET ROLE;
BEGIN;
DELETE FROM challenge WHERE need_id = :'D2';
DELETE FROM need WHERE id = :'D2';
DELETE FROM canal_validador WHERE organization_id = :'VAL';
DELETE FROM vt_identity WHERE id = :'IDE1';
DELETE FROM person WHERE id = :'PER1';
DELETE FROM organization WHERE id IN (:'VAL', :'TER');
COMMIT;
