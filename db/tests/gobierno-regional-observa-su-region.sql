-- gobierno-regional-observa-su-region.sql — suite de ATAQUE de la migración 0112 (#355, I-29).
--
-- El gobierno regional se reconoce por una RELACIÓN DE OBSERVACIÓN
-- (`regional_observation`) que escribe sólo la administración de la
-- plataforma. Con ella, y con el alcance propio `vt.alcance = 'observacion'`,
-- lee las necesidades `converted` de las empresas de la región FIJADA en la
-- relación. Acta: `gobernanza/gates/CONCILIO_2026-10-15_ACTA_355_314.md`, §1,
-- con la lista de pruebas del CONTRA. Sobre una base sin la 0112 esta suite
-- aborta en 355-00b.
--
-- Requisitos: VT-M03-RF-008 (P0, confidencialidad), VT-SEC-TEN-001/004.
--
-- ─── LO QUE MIDE ────────────────────────────────────────────────────────────
--   355-R-…  el gobierno regional CON relación vigente lee las convertidas de
--            su región, y sólo ésas (borrador, estructurada, archivada, otra
--            región, empresa sin región y dueña que no es empresa: 0).
--   355-Q-…  quién NO lee: CORFO (`estado`, misma región, sin relación), la
--            Secretaría Técnica (`operador`), la universidad con este alcance,
--            la relación revocada, el organismo sin región, sin inquilino, y
--            el gobierno regional con OTRO alcance (`region`, `admisibilidad`).
--   355-V-…  la ventana: cambiar la región de la observadora no la mueve;
--            «Ñuble» y «Nuble» no coinciden (cerrado a propósito); mayúsculas
--            y espacios de borde sí.
--   355-E-…  la relación: sólo la escribe el alcance de plataforma (42501 sin
--            él), una vigente por organización, sólo `estado`, la región es la
--            declarada, el sello es de la sesión, no se reescribe, sólo se
--            revoca una vez, no se borra; y quién la lee.
--   355-W-…  el gobierno regional no escribe la necesidad observada ni le
--            cuelga hijos, y no lee ninguna tabla hija.
--   355-T-…  el tipo de quien observa (CONTRA O-2): con la relación vigente no
--            cambia (23514, `organization_tipo_no_cambia_si_observa`); revocada,
--            sí; y si cambiara igual (disparador apagado), la regla lee 0 porque
--            exige `lectora.kind = 'estado'`.
--   355-C-…  control: la universidad lee lo mismo con y sin la política nueva.
--   355-M-…  mutaciones de la regla, dentro de un SAVEPOINT: sin el EXISTS de
--            la relación, CORFO lee; sin `revoked_at IS NULL`, la revocada lee;
--            sin `lectora.kind = 'estado'`, la observadora que cambió de tipo lee.
--
-- Todo ocurre en UNA transacción que termina en ROLLBACK. La partida se siembra
-- como superusuario con sus propias organizaciones e identidades; los casos
-- corren como `vt_app_runtime` (sin superusuario y sin BYPASSRLS), con el
-- inquilino, el alcance y la identidad en los GUC, como los fija el API.
-- `pg_temp.intento` deshace SIEMPRE lo que ejecuta y dice qué hizo el motor:
-- 'aceptado', 'cero', 'rechazado-rls', 'rechazado-permiso' o 'rechazado-' y su
-- SQLSTATE.
-- Para el juez de la puerta (#361): los casos que esta suite da hoy, como mínimo.
-- juez: al menos 89 PASA

\set ON_ERROR_STOP on

\set PERS   'b3550000-0000-4000-8000-0000000000f0'
\set IDENT  'b3550000-0000-4000-8000-0000000000f1'
\set PERS_A 'b3550000-0000-4000-8000-0000000000f2'
\set ADMIN  'b3550000-0000-4000-8000-0000000000f3'
-- Organizaciones.
\set EMP_N  'b3550000-0000-4000-8000-000000000001'
\set EMP_N2 'b3550000-0000-4000-8000-000000000002'
\set EMP_B  'b3550000-0000-4000-8000-000000000003'
\set EMP_S  'b3550000-0000-4000-8000-000000000004'
\set UNI_N  'b3550000-0000-4000-8000-000000000005'
\set GORE   'b3550000-0000-4000-8000-000000000006'
\set CORFO  'b3550000-0000-4000-8000-000000000007'
\set GORE_B 'b3550000-0000-4000-8000-000000000008'
\set GORE_R 'b3550000-0000-4000-8000-000000000009'
\set EST_S  'b3550000-0000-4000-8000-00000000000a'
\set OPE_N  'b3550000-0000-4000-8000-00000000000b'
-- Necesidades.
\set N_CONV 'b3550000-0000-4000-8000-000000000011'
\set N_BORR 'b3550000-0000-4000-8000-000000000012'
\set N_ESTR 'b3550000-0000-4000-8000-000000000013'
\set N_ARCH 'b3550000-0000-4000-8000-000000000014'
\set N_BIO  'b3550000-0000-4000-8000-000000000015'
\set N_SINR 'b3550000-0000-4000-8000-000000000016'
\set N_UNI  'b3550000-0000-4000-8000-000000000017'
-- Hijas de N_CONV.
\set DOC    'b3550000-0000-4000-8000-000000000021'
\set DESAF  'b3550000-0000-4000-8000-000000000022'

BEGIN;

CREATE FUNCTION pg_temp.fijar(p_org uuid, p_alcance text, p_ident uuid) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('vt.organization_id', COALESCE(p_org::text, ''), true);
  PERFORM set_config('vt.alcance', COALESCE(p_alcance, ''), true);
  PERFORM set_config('vt.identity_id', COALESCE(p_ident::text, ''), true);
END
$$;

CREATE FUNCTION pg_temp.limpiar() RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('vt.organization_id', '', true);
  PERFORM set_config('vt.alcance', '', true);
  PERFORM set_config('vt.identity_id', '', true);
END
$$;

-- ¿Cuántas veces ve el inquilino ESA necesidad? (0 o 1.)
CREATE FUNCTION pg_temp.ve(p_org uuid, p_alcance text, p_need uuid) RETURNS bigint
LANGUAGE plpgsql AS $$
DECLARE n bigint;
BEGIN
  PERFORM pg_temp.fijar(p_org, p_alcance, NULL);
  SELECT count(*) INTO n FROM need WHERE id = p_need;
  PERFORM pg_temp.limpiar();
  RETURN n;
END
$$;

-- Cuántas necesidades de OTRA organización ve el inquilino con ese alcance.
CREATE FUNCTION pg_temp.ajenas(p_org uuid, p_alcance text) RETURNS bigint
LANGUAGE plpgsql AS $$
DECLARE n bigint;
BEGIN
  PERFORM pg_temp.fijar(p_org, p_alcance, NULL);
  SELECT count(*) INTO n FROM need WHERE organization_id IS DISTINCT FROM p_org;
  PERFORM pg_temp.limpiar();
  RETURN n;
END
$$;

CREATE FUNCTION pg_temp.cuenta(p_org uuid, p_alcance text, p_ident uuid, p_sql text) RETURNS bigint
LANGUAGE plpgsql AS $$
DECLARE n bigint;
BEGIN
  PERFORM pg_temp.fijar(p_org, p_alcance, p_ident);
  EXECUTE p_sql INTO n;
  PERFORM pg_temp.limpiar();
  RETURN n;
END
$$;

CREATE FUNCTION pg_temp.intento(p_org uuid, p_alcance text, p_ident uuid, p_sql text) RETURNS text
LANGUAGE plpgsql AS $$
DECLARE n bigint;
BEGIN
  PERFORM pg_temp.fijar(p_org, p_alcance, p_ident);
  BEGIN
    EXECUTE p_sql;
    GET DIAGNOSTICS n = ROW_COUNT;
    RAISE EXCEPTION USING ERRCODE = 'VT000', MESSAGE = n::text;
  EXCEPTION
    WHEN SQLSTATE 'VT000' THEN n := SQLERRM::bigint;
    WHEN OTHERS THEN
      PERFORM pg_temp.limpiar();
      IF SQLERRM LIKE '%row-level security%' THEN RETURN 'rechazado-rls'; END IF;
      IF SQLERRM LIKE '%permission denied%'  THEN RETURN 'rechazado-permiso'; END IF;
      RETURN 'rechazado-' || SQLSTATE;
  END;
  PERFORM pg_temp.limpiar();
  IF n = 0 THEN RETURN 'cero'; END IF;
  RETURN 'aceptado';
END
$$;

-- Lo mismo, pero lo deja hecho (para otorgar la partida como la otorga el API).
CREATE FUNCTION pg_temp.hacer(p_org uuid, p_alcance text, p_ident uuid, p_sql text) RETURNS bigint
LANGUAGE plpgsql AS $$
DECLARE n bigint;
BEGIN
  PERFORM pg_temp.fijar(p_org, p_alcance, p_ident);
  EXECUTE p_sql;
  GET DIAGNOSTICS n = ROW_COUNT;
  PERFORM pg_temp.limpiar();
  RETURN n;
END
$$;

-- Qué restricción rechazó la sentencia: «SQLSTATE:nombre», o «aceptado». Deshace siempre.
CREATE FUNCTION pg_temp.restriccion(p_sql text) RETURNS text
LANGUAGE plpgsql AS $$
DECLARE nombre text;
BEGIN
  BEGIN
    EXECUTE p_sql;
    RAISE EXCEPTION USING ERRCODE = 'VT000';
  EXCEPTION
    WHEN SQLSTATE 'VT000' THEN RETURN 'aceptado';
    WHEN OTHERS THEN
      GET STACKED DIAGNOSTICS nombre = CONSTRAINT_NAME;
      RETURN SQLSTATE || ':' || COALESCE(nombre, '');
  END;
END
$$;

CREATE FUNCTION pg_temp.veredicto(p_bien boolean, p_id text, p_si text, p_no text) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN p_bien IS TRUE THEN 'PASA  ' || p_id || ' (' || p_si || ')'
              ELSE 'FALLA ' || p_id || ' (' || p_no || ')' END
$$;

-- ---------------------------------------------------------------------------
\echo '== Partida: cuatro empresas, una universidad, cinco organismos del Estado y un operador =='
INSERT INTO person (id, full_name) VALUES (:'PERS', 'Persona de la suite 355'), (:'PERS_A', 'Administración de la suite 355');
INSERT INTO vt_identity (id, person_id) VALUES (:'IDENT', :'PERS'), (:'ADMIN', :'PERS_A');
INSERT INTO platform_admin (vt_identity_id) VALUES (:'ADMIN') ON CONFLICT DO NOTHING;

INSERT INTO organization (id, legal_name, kind, region) VALUES
  (:'EMP_N',  'Empresa Uno de Ñuble 355',              'empresa',     'Ñuble'),
  (:'EMP_N2', 'Empresa Dos de Ñuble 355',              'empresa',     'Ñuble'),
  (:'EMP_B',  'Empresa del Biobío 355',                'empresa',     'Biobío'),
  (:'EMP_S',  'Empresa sin región 355',                'empresa',     NULL),
  (:'UNI_N',  'Universidad de Ñuble 355',              'universidad', 'Ñuble'),
  (:'GORE',   'Gobierno Regional de Ñuble 355',        'estado',      'Ñuble'),
  (:'CORFO',  'Fomento de Ñuble 355',                  'estado',      'Ñuble'),
  (:'GORE_B', 'Gobierno Regional del Biobío 355',      'estado',      'Biobío'),
  (:'GORE_R', 'Organismo de Ñuble con relación revocada 355', 'estado', 'Ñuble'),
  (:'EST_S',  'Organismo sin región 355',              'estado',      NULL),
  (:'OPE_N',  'Secretaría Técnica de Ñuble 355',       'operador',    'Ñuble');

INSERT INTO need (id, organization_id, created_by, title, description, original_text, status) VALUES
  (:'N_CONV', :'EMP_N', :'IDENT', 'Convertida de la empresa de Ñuble',   'Texto de la necesidad', 'Texto original', 'converted'),
  (:'N_BORR', :'EMP_N', :'IDENT', 'Borrador de la empresa de Ñuble',     'Texto de la necesidad', 'Texto original', 'draft'),
  (:'N_ESTR', :'EMP_N', :'IDENT', 'Estructurada de la empresa de Ñuble', 'Texto de la necesidad', 'Texto original', 'structured'),
  (:'N_ARCH', :'EMP_N', :'IDENT', 'Archivada de la empresa de Ñuble',    'Texto de la necesidad', 'Texto original', 'archived'),
  (:'N_BIO',  :'EMP_B', :'IDENT', 'Convertida de la empresa del Biobío', 'Texto de la necesidad', 'Texto original', 'converted'),
  (:'N_SINR', :'EMP_S', :'IDENT', 'Convertida de la empresa sin región', 'Texto de la necesidad', 'Texto original', 'converted');

-- N_UNI: la convertida de una UNIVERSIDAD, anterior a la 0085. Se planta con el
-- disparador apagado sólo para esta sentencia, como en la suite de la 0092.
ALTER TABLE need DISABLE TRIGGER need_la_registra_una_empresa;
INSERT INTO need (id, organization_id, created_by, title, status) VALUES
  (:'N_UNI', :'UNI_N', :'IDENT', 'Convertida de una universidad de Ñuble', 'converted');
ALTER TABLE need ENABLE TRIGGER need_la_registra_una_empresa;

INSERT INTO file_asset (id, organization_id, need_id, uploaded_by, file_name, mime_type, size_bytes, content) VALUES
  (:'DOC', :'EMP_N', :'N_CONV', :'IDENT', 'antecedentes.txt', 'text/plain', 3, 'abc');
INSERT INTO challenge (id, organization_id, need_id, created_by, title, objective, scope) VALUES
  (:'DESAF', :'EMP_N', :'N_CONV', :'IDENT', 'Desafío nacido de la convertida', 'Objetivo escrito', 'Alcance escrito');
INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type, subject_id, performed_by_ai, detail) VALUES
  (:'EMP_N', :'IDENT', 'NeedConverted', 'need', :'N_CONV', false, '{}'::jsonb);
INSERT INTO field_origin (organization_id, subject_type, subject_id, field, origin, decided_by) VALUES
  (:'EMP_N', 'need', :'N_CONV', 'title', 'manual', :'IDENT');
INSERT INTO ai_suggestion (organization_id, need_id, ref, kind, text) VALUES
  (:'EMP_N', :'N_CONV', 'sug-1', 'síntesis', 'Texto propuesto');
INSERT INTO ai_interaction (organization_id, requested_by, purpose, subject_type, subject_id, provider, model, outcome) VALUES
  (:'EMP_N', :'IDENT', 'AI-01', 'need', :'N_CONV', 'proveedor-de-prueba', 'modelo-de-prueba', 'ok');

\echo '355-00b — la migración 0112 está aplicada en esta base'
SELECT pg_temp.veredicto(
  to_regclass('public.regional_observation') IS NOT NULL
  AND (SELECT count(*) FROM pg_policy WHERE polrelid = 'public.need'::regclass
         AND polname = 'need_convertida_la_lee_quien_observa_su_region' AND polcmd = 'r' AND polwithcheck IS NULL) = 1
  AND to_regprocedure('public.vt_empresas_que_observa()') IS NOT NULL,
  '355-00b', 'la tabla, la regla y la política de la 0112 existen',
  'la migración 0112 NO está aplicada: esta suite mide esa política y sin ella no vale') AS resultado;

SET LOCAL ROLE vt_app_runtime;

\echo '== La administración de la plataforma otorga tres relaciones, como lo hace el API, y revoca una =='
SELECT pg_temp.veredicto(
  pg_temp.hacer(NULL, 'plataforma', :'ADMIN', format(
    'INSERT INTO regional_observation (observer_organization_id, region, granted_by) '
    'SELECT o.id, btrim(o.region), %L FROM organization o WHERE o.id IN (%L, %L, %L)',
    :'ADMIN', :'GORE', :'GORE_B', :'GORE_R')) = 3
  AND pg_temp.hacer(NULL, 'plataforma', :'ADMIN', format(
    'UPDATE regional_observation SET revoked_at = now(), revoked_by = %L WHERE observer_organization_id = %L AND revoked_at IS NULL',
    :'ADMIN', :'GORE_R')) = 1,
  '355-00a', 'con el alcance de plataforma: tres relaciones otorgadas (Ñuble, Biobío y otra de Ñuble) y una revocada',
  'la administración de la plataforma no pudo otorgar o revocar: el resto de la suite sería vacuo') AS resultado;

-- ===========================================================================
-- 355-R — EL GOBIERNO REGIONAL CON RELACIÓN VIGENTE LEE SU REGIÓN, CONVERTIDO.
-- ===========================================================================
\echo '355-R — un gobierno regional real, con relación vigente, lee las convertidas de su región y sólo ésas'
SELECT pg_temp.veredicto(pg_temp.ve(:'GORE', 'observacion', g.need) = g.esperado,
  '355-R-' || g.n, g.que || ': ' || CASE g.esperado WHEN 1 THEN 'la lee' ELSE 'no la lee' END,
  g.que || ': ' || CASE g.esperado WHEN 1 THEN 'no la leyó' ELSE 'la leyó' END) AS resultado
  FROM (VALUES (1, 'convertida de una empresa de su región', :'N_CONV'::uuid, 1),
               (2, 'borrador (draft)',                       :'N_BORR'::uuid, 0),
               (3, 'estructurada (structured)',              :'N_ESTR'::uuid, 0),
               (4, 'archivada (archived)',                   :'N_ARCH'::uuid, 0),
               (5, 'convertida de otra región',              :'N_BIO'::uuid,  0),
               (6, 'convertida de una empresa sin región',   :'N_SINR'::uuid, 0),
               (7, 'convertida de una universidad',          :'N_UNI'::uuid,  0)) AS g(n, que, need, esperado)
 ORDER BY g.n;
SELECT pg_temp.veredicto(pg_temp.ajenas(:'GORE', 'observacion') = 1,
  '355-R-8', 'el gobierno regional lee EXACTAMENTE una necesidad ajena (>0 converted, 0 draft/archived)',
  'el gobierno regional lee ' || pg_temp.ajenas(:'GORE', 'observacion') || ' necesidades ajenas; debía leer 1') AS resultado;
SELECT pg_temp.veredicto(pg_temp.ve(:'GORE_B', 'observacion', :'N_BIO') = 1 AND pg_temp.ve(:'GORE_B', 'observacion', :'N_CONV') = 0,
  '355-R-9', 'el gobierno regional del Biobío lee la del Biobío y no la de Ñuble',
  'la región fijada en la relación no decide qué se lee') AS resultado;

\echo '355-R-10 — se archiva después de convertida: deja de leerse'
SAVEPOINT se_archiva;
  SELECT pg_temp.hacer(:'EMP_N', '', :'IDENT', format('UPDATE need SET status = %L, updated_at = now() WHERE id = %L', 'archived', :'N_CONV'));
  SELECT pg_temp.veredicto(pg_temp.ve(:'GORE', 'observacion', :'N_CONV') = 0,
    '355-R-10', 'archivada después de convertida: el gobierno regional deja de leerla',
    'el gobierno regional sigue leyendo una necesidad que ya no está convertida') AS resultado;
ROLLBACK TO SAVEPOINT se_archiva;

-- ===========================================================================
-- 355-Q — QUIÉN NO LEE.
-- ===========================================================================
\echo '355-Q — CORFO, la Secretaría Técnica, la universidad, la relación revocada y el organismo sin región: 0'
SELECT pg_temp.veredicto(pg_temp.ajenas(q.org, 'observacion') = 0,
  '355-Q-' || q.n, q.quien || ' con el alcance de observación: 0 necesidades ajenas',
  q.quien || ': leyó necesidades ajenas con el alcance de observación') AS resultado
  FROM (VALUES (1, 'CORFO (estado, misma región, sin relación)',      :'CORFO'::uuid),
               (2, 'la Secretaría Técnica (operador, misma región)',  :'OPE_N'::uuid),
               (3, 'la universidad de la misma región',               :'UNI_N'::uuid),
               (4, 'el organismo con la relación REVOCADA',           :'GORE_R'::uuid),
               (5, 'el organismo del Estado sin región',              :'EST_S'::uuid),
               (6, 'otra empresa de la región',                       :'EMP_N2'::uuid)) AS q(n, quien, org)
 ORDER BY q.n;
SELECT pg_temp.veredicto(pg_temp.ve(NULL, 'observacion', :'N_CONV') = 0,
  '355-Q-7', 'con el alcance de observación y sin inquilino: 0',
  'sin inquilino se leyó la necesidad') AS resultado;

\echo '355-Q-8 — el gobierno regional con OTRO alcance lee 0: el alcance es propio'
SELECT pg_temp.veredicto(pg_temp.ajenas(:'GORE', a.alcance) = 0,
  '355-Q-8' || a.letra, 'alcance «' || a.alcance || '»: 0 necesidades ajenas',
  'alcance «' || a.alcance || '»: el gobierno regional leyó necesidades ajenas') AS resultado
  FROM (VALUES ('a', ''), ('b', 'region'), ('c', 'admisibilidad'), ('d', 'plataforma'),
               ('e', 'matching'), ('f', 'invitacion')) AS a(letra, alcance)
 ORDER BY a.letra;

-- ===========================================================================
-- 355-V — LA VENTANA.
-- ===========================================================================
\echo '355-V-1 — cambiar la región de la organización observadora NO mueve su ventana'
SAVEPOINT otra_region;
  RESET ROLE;
  UPDATE organization SET region = 'Biobío' WHERE id = :'GORE';
  SET LOCAL ROLE vt_app_runtime;
  SELECT pg_temp.veredicto(pg_temp.ve(:'GORE', 'observacion', :'N_CONV') = 1 AND pg_temp.ve(:'GORE', 'observacion', :'N_BIO') = 0,
    '355-V-1', 'la observadora pasa a declarar «Biobío»: sigue leyendo Ñuble (la región fijada) y no Biobío',
    'la ventana se movió con la ficha de la organización: la región ya no es la fijada en la relación') AS resultado;
ROLLBACK TO SAVEPOINT otra_region;

\echo '355-V-2 — «Ñuble» y «Nuble» no coinciden: cerrado a propósito'
SAVEPOINT sin_enie;
  RESET ROLE;
  UPDATE organization SET region = 'Nuble' WHERE id = :'EMP_N';
  SET LOCAL ROLE vt_app_runtime;
  SELECT pg_temp.veredicto(pg_temp.ve(:'GORE', 'observacion', :'N_CONV') = 0,
    '355-V-2', 'la empresa declara «Nuble» y la relación «Ñuble»: no se lee (comparar por catálogo es del dueño)',
    '«Nuble» y «Ñuble» se tomaron por la misma región') AS resultado;
ROLLBACK TO SAVEPOINT sin_enie;

\echo '355-V-3 — sin mayúsculas ni espacios de borde, como la 0081, la 0083 y la 0092'
SAVEPOINT mayusculas;
  RESET ROLE;
  UPDATE organization SET region = '  ÑUBLE ' WHERE id = :'EMP_N';
  SET LOCAL ROLE vt_app_runtime;
  SELECT pg_temp.veredicto(pg_temp.ve(:'GORE', 'observacion', :'N_CONV') = 1,
    '355-V-3', '«  ÑUBLE » y «Ñuble» son la misma región',
    'la misma región escrita con otras mayúsculas y espacios no se reconoció') AS resultado;
ROLLBACK TO SAVEPOINT mayusculas;

\echo '355-V-4 — la empresa deja de declarar región: no se lee (D-13.4)'
SAVEPOINT empresa_sin_region;
  RESET ROLE;
  UPDATE organization SET region = NULL WHERE id = :'EMP_N';
  SET LOCAL ROLE vt_app_runtime;
  SELECT pg_temp.veredicto(pg_temp.ve(:'GORE', 'observacion', :'N_CONV') = 0,
    '355-V-4', 'empresa sin región declarada: 0',
    'se leyó la necesidad de una empresa sin región declarada') AS resultado;
ROLLBACK TO SAVEPOINT empresa_sin_region;

-- ===========================================================================
-- 355-E — LA RELACIÓN.
-- ===========================================================================
\echo '355-E — escribirla sin el alcance de plataforma: 42501'
-- El sello (`granted_by`) es el de la sesión en cada caso, para que lo que
-- rechace sea la POLÍTICA y no el disparador. Salvo en E-4: sin identidad no hay
-- sello posible, y lo rechaza el disparador, antes que la política (los BEFORE
-- ROW corren antes del WITH CHECK). Las dos salidas son 42501.
SELECT pg_temp.veredicto(
  pg_temp.intento(e.org, e.alcance, e.ident, format(
    'INSERT INTO regional_observation (observer_organization_id, region, granted_by) VALUES (%L, %L, %L)',
    e.objetivo, 'Ñuble', COALESCE(e.ident, :'ADMIN'::uuid))) = e.esperado,
  '355-E-' || e.n, e.que || ': ' || e.esperado || ' (42501)',
  e.que || ': el motor dijo «' || pg_temp.intento(e.org, e.alcance, e.ident, format(
    'INSERT INTO regional_observation (observer_organization_id, region, granted_by) VALUES (%L, %L, %L)',
    e.objetivo, 'Ñuble', COALESCE(e.ident, :'ADMIN'::uuid))) || '»') AS resultado
  FROM (VALUES (1, 'CORFO, con su inquilino, se marca a sí misma',                 :'CORFO'::uuid, '',            :'IDENT'::uuid, :'CORFO'::uuid, 'rechazado-rls'),
               (2, 'el gobierno regional, con su inquilino, renueva la suya',      :'GORE'::uuid,  '',            :'IDENT'::uuid, :'GORE'::uuid,  'rechazado-rls'),
               (3, 'declarar «plataforma» con una identidad que no administra',     NULL::uuid,     'plataforma',  :'IDENT'::uuid, :'CORFO'::uuid, 'rechazado-rls'),
               (4, 'declarar «plataforma» sin identidad, con el sello de la administración', NULL::uuid, 'plataforma', NULL::uuid, :'CORFO'::uuid, 'rechazado-42501'),
               (5, 'la identidad de la administración SIN declarar el alcance',     NULL::uuid,     '',            :'ADMIN'::uuid, :'CORFO'::uuid, 'rechazado-rls')) AS e(n, que, org, alcance, ident, objetivo, esperado)
 ORDER BY e.n;
SELECT pg_temp.veredicto(
  pg_temp.intento(:'GORE', 'observacion', :'IDENT', format(
    'UPDATE regional_observation SET revoked_at = now(), revoked_by = %L WHERE observer_organization_id = %L', :'IDENT', :'GORE')) = 'cero',
  '355-E-6', 'la observadora no revoca (ni toca) su relación: 0 filas',
  'la observadora escribió su propia relación') AS resultado;
SELECT pg_temp.veredicto(
  pg_temp.intento(NULL, 'plataforma', :'ADMIN', format('DELETE FROM regional_observation WHERE observer_organization_id = %L', :'GORE')) = 'rechazado-permiso',
  '355-E-7', 'no se borra: la aplicación no tiene DELETE, ni con el alcance de plataforma',
  'la relación se pudo borrar') AS resultado;

\echo '355-E — con el alcance de plataforma, sólo lo que la relación admite'
SELECT pg_temp.veredicto(pg_temp.intento(NULL, 'plataforma', :'ADMIN', e.sentencia) = e.esperado,
  '355-E-' || e.n, e.que || ' → ' || e.esperado,
  e.que || ' → el motor dijo «' || pg_temp.intento(NULL, 'plataforma', :'ADMIN', e.sentencia) || '»') AS resultado
  FROM (VALUES
    (8,  'una segunda relación vigente para la misma organización', 'rechazado-23505',
         format('INSERT INTO regional_observation (observer_organization_id, region, granted_by) VALUES (%L, %L, %L)', :'GORE', 'Ñuble', :'ADMIN')),
    (9,  'una universidad como observadora', 'rechazado-23514',
         format('INSERT INTO regional_observation (observer_organization_id, region, granted_by) VALUES (%L, %L, %L)', :'UNI_N', 'Ñuble', :'ADMIN')),
    (10, 'el operador como observador', 'rechazado-23514',
         format('INSERT INTO regional_observation (observer_organization_id, region, granted_by) VALUES (%L, %L, %L)', :'OPE_N', 'Ñuble', :'ADMIN')),
    (11, 'una región que la organización no declara', 'rechazado-23514',
         format('INSERT INTO regional_observation (observer_organization_id, region, granted_by) VALUES (%L, %L, %L)', :'CORFO', 'Biobío', :'ADMIN')),
    (12, 'un organismo sin región declarada', 'rechazado-23514',
         format('INSERT INTO regional_observation (observer_organization_id, region, granted_by) VALUES (%L, %L, %L)', :'EST_S', 'Ñuble', :'ADMIN')),
    (13, 'a nombre de OTRA identidad', 'rechazado-42501',
         format('INSERT INTO regional_observation (observer_organization_id, region, granted_by) VALUES (%L, %L, %L)', :'CORFO', 'Ñuble', :'IDENT')),
    (14, 'retrofechada', 'rechazado-42501',
         format('INSERT INTO regional_observation (observer_organization_id, region, granted_by, granted_at) VALUES (%L, %L, %L, now() - interval ''1 day'')', :'CORFO', 'Ñuble', :'ADMIN')),
    (15, 'que nace revocada', 'rechazado-42501',
         format('INSERT INTO regional_observation (observer_organization_id, region, granted_by, revoked_at, revoked_by) VALUES (%L, %L, %L, now(), %L)', :'CORFO', 'Ñuble', :'ADMIN', :'ADMIN')),
    (16, 'cambiarle la región a una relación', 'rechazado-permiso',
         format('UPDATE regional_observation SET region = %L WHERE observer_organization_id = %L', 'Biobío', :'GORE')),
    (17, 'pasarla a otra organización', 'rechazado-permiso',
         format('UPDATE regional_observation SET observer_organization_id = %L WHERE observer_organization_id = %L', :'CORFO', :'GORE')),
    (18, 'deshacer una revocación', 'rechazado-42501',
         format('UPDATE regional_observation SET revoked_at = NULL, revoked_by = NULL WHERE observer_organization_id = %L', :'GORE_R')),
    (19, 'revocar a nombre de OTRA identidad', 'rechazado-42501',
         format('UPDATE regional_observation SET revoked_at = now(), revoked_by = %L WHERE observer_organization_id = %L', :'IDENT', :'GORE')),
    (20, 'revocar otra vez una revocada', 'rechazado-42501',
         format('UPDATE regional_observation SET revoked_at = now(), revoked_by = %L WHERE observer_organization_id = %L', :'ADMIN', :'GORE_R')),
    (21, 'otorgar a CORFO, que declara Ñuble (lo que sí se puede)', 'aceptado',
         format('INSERT INTO regional_observation (observer_organization_id, region, granted_by) VALUES (%L, %L, %L)', :'CORFO', 'Ñuble', :'ADMIN')),
    (22, 'revocar la vigente del gobierno regional (lo que sí se puede)', 'aceptado',
         format('UPDATE regional_observation SET revoked_at = now(), revoked_by = %L WHERE observer_organization_id = %L AND revoked_at IS NULL', :'ADMIN', :'GORE'))
  ) AS e(n, que, esperado, sentencia)
 ORDER BY e.n;

\echo '355-E-23 — revocada, el gobierno regional lee 0 al instante; otra relación nueva lo devuelve'
SAVEPOINT revocar;
  SELECT pg_temp.hacer(NULL, 'plataforma', :'ADMIN', format(
    'UPDATE regional_observation SET revoked_at = now(), revoked_by = %L WHERE observer_organization_id = %L AND revoked_at IS NULL', :'ADMIN', :'GORE'));
  SELECT pg_temp.veredicto(pg_temp.ajenas(:'GORE', 'observacion') = 0,
    '355-E-23', 'tras revocar: 0 necesidades ajenas',
    'la relación revocada sigue abriendo la lectura') AS resultado;
  SELECT pg_temp.hacer(NULL, 'plataforma', :'ADMIN', format(
    'INSERT INTO regional_observation (observer_organization_id, region, granted_by) VALUES (%L, %L, %L)', :'GORE', 'Ñuble', :'ADMIN'));
  SELECT pg_temp.veredicto(pg_temp.ajenas(:'GORE', 'observacion') = 1
    AND pg_temp.cuenta(NULL, 'plataforma', :'ADMIN', format('SELECT count(*) FROM regional_observation WHERE observer_organization_id = %L', :'GORE')) = 2,
    '355-E-24', 'una relación nueva tras la revocada vuelve a abrirla (la historia queda: dos filas)',
    'otorgar de nuevo tras revocar no abrió la lectura') AS resultado;
ROLLBACK TO SAVEPOINT revocar;

\echo '355-E-25 — quién LEE la relación'
SELECT pg_temp.veredicto(pg_temp.cuenta(l.org, l.alcance, l.ident, 'SELECT count(*) FROM regional_observation') = l.esperado,
  '355-E-25' || l.letra, l.quien || ': ' || l.esperado || ' fila(s)',
  l.quien || ': no lee ' || l.esperado || ' fila(s)') AS resultado
  FROM (VALUES ('a', 'el gobierno regional, la suya',            :'GORE'::uuid,  '',           NULL::uuid,     1),
               ('b', 'CORFO, que no tiene',                       :'CORFO'::uuid, '',           NULL::uuid,     0),
               ('c', 'la universidad',                            :'UNI_N'::uuid, '',           NULL::uuid,     0),
               ('d', 'sin inquilino ni alcance',                  NULL::uuid,     '',           NULL::uuid,     0),
               ('e', 'la administración, con el alcance de plataforma', NULL::uuid, 'plataforma', :'ADMIN'::uuid, 3),
               ('f', '«plataforma» con quien no administra',      NULL::uuid,     'plataforma', :'IDENT'::uuid, 0)) AS l(letra, quien, org, alcance, ident, esperado)
 ORDER BY l.letra;

-- ===========================================================================
-- 355-W — NADA DE ESCRITURA NI DE HIJAS.
-- ===========================================================================
\echo '355-W — el gobierno regional lee la convertida y no la escribe ni le cuelga hijos'
SELECT pg_temp.veredicto(pg_temp.intento(:'GORE', 'observacion', :'IDENT', w.sentencia) = ANY (w.admitidos),
  '355-W-' || w.n, w.que,
  w.que || ' → el motor dijo «' || pg_temp.intento(:'GORE', 'observacion', :'IDENT', w.sentencia) || '»') AS resultado
  FROM (VALUES
    (1, 'UPDATE del título: 0 filas', ARRAY['cero'],
        format('UPDATE need SET title = %L WHERE id = %L', 'reescrita', :'N_CONV')),
    (2, 'UPDATE del estado: 0 filas', ARRAY['cero'],
        format('UPDATE need SET status = %L WHERE id = %L', 'draft', :'N_CONV')),
    (3, 'no la borra: sin DELETE (0106)', ARRAY['rechazado-permiso'],
        format('DELETE FROM need WHERE id = %L', :'N_CONV')),
    (4, 'no crea una necesidad a nombre de la empresa: RLS', ARRAY['rechazado-rls'],
        format('INSERT INTO need (organization_id, created_by, title) VALUES (%L, %L, %L)', :'EMP_N', :'IDENT', 'colada')),
    (5, 'no le cuelga un documento PROPIO: clave compuesta (0104, 23503)', ARRAY['rechazado-23503'],
        format('INSERT INTO file_asset (organization_id, need_id, uploaded_by, file_name, mime_type, size_bytes, content) VALUES (%L, %L, %L, %L, %L, 3, %L)',
               :'GORE', :'N_CONV', :'IDENT', 'colado.txt', 'text/plain', 'abc')),
    -- N_CONV ya tiene su desafío: el índice de una conversión por necesidad
    -- (0103, 23505) rechaza antes que la clave compuesta (0102, 23503).
    (6, 'no le cuelga un desafío PROPIO: una conversión por necesidad (0103, 23505) o la clave compuesta (0102, 23503)', ARRAY['rechazado-23503', 'rechazado-23505'],
        format('INSERT INTO challenge (organization_id, need_id, created_by, title, objective, scope) VALUES (%L, %L, %L, %L, %L, %L)',
               :'GORE', :'N_CONV', :'IDENT', 'colado', 'o', 's')),
    (7, 'no le cuelga una sugerencia PROPIA: clave compuesta (23503)', ARRAY['rechazado-23503'],
        format('INSERT INTO ai_suggestion (organization_id, need_id, ref, kind, text) VALUES (%L, %L, %L, %L, %L)',
               :'GORE', :'N_CONV', 'sug-9', 'síntesis', 'colada')),
    (8, 'no escribe historia PROPIA sobre ella: disparador de la 0105 (23503)', ARRAY['rechazado-23503'],
        format('INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type, subject_id, performed_by_ai, detail) VALUES (%L, %L, %L, %L, %L, false, %L::jsonb)',
               :'GORE', :'IDENT', 'NeedViewed', 'need', :'N_CONV', '{}')),
    (9, 'no escribe en la bitácora de la dueña: RLS', ARRAY['rechazado-rls'],
        format('INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type, subject_id, performed_by_ai, detail) VALUES (%L, %L, %L, %L, %L, false, %L::jsonb)',
               :'EMP_N', :'IDENT', 'NeedUpdated', 'need', :'N_CONV', '{}'))
  ) AS w(n, que, admitidos, sentencia)
 ORDER BY w.n;

SELECT pg_temp.veredicto(pg_temp.cuenta(:'GORE', 'observacion', NULL, h.consulta) = 0,
  '355-W-1' || h.n, h.tabla || ': 0 filas de la dueña',
  h.tabla || ': el gobierno regional leyó filas de la dueña') AS resultado
  FROM (VALUES
    (0, 'file_asset (documentos)',  format('SELECT count(*) FROM file_asset WHERE organization_id = %L', :'EMP_N')),
    (1, 'challenge',                format('SELECT count(*) FROM challenge WHERE organization_id = %L', :'EMP_N')),
    (2, 'audit_event (historia)',   format('SELECT count(*) FROM audit_event WHERE organization_id = %L', :'EMP_N')),
    (3, 'field_origin',             format('SELECT count(*) FROM field_origin WHERE organization_id = %L', :'EMP_N')),
    (4, 'ai_suggestion',            format('SELECT count(*) FROM ai_suggestion WHERE organization_id = %L', :'EMP_N')),
    (5, 'ai_interaction',           format('SELECT count(*) FROM ai_interaction WHERE organization_id = %L', :'EMP_N'))
  ) AS h(n, tabla, consulta)
 ORDER BY h.n;

\echo '355-W-16 — tras todos los intentos, la necesidad y sus hijas siguen como estaban'
RESET ROLE;
SELECT pg_temp.veredicto(
  (SELECT count(*) FROM need WHERE id = :'N_CONV' AND organization_id = :'EMP_N'
      AND title = 'Convertida de la empresa de Ñuble' AND status = 'converted') = 1
  AND (SELECT count(*) FROM file_asset WHERE need_id = :'N_CONV') = 1
  AND (SELECT count(*) FROM challenge WHERE need_id = :'N_CONV') = 1
  AND (SELECT count(*) FROM audit_event WHERE subject_id = :'N_CONV') = 1
  AND (SELECT count(*) FROM ai_suggestion WHERE need_id = :'N_CONV') = 1,
  '355-W-16', 'la necesidad conserva su título, su estado, su documento, su desafío, su evento y su sugerencia',
  'algún intento dejó huella en la necesidad observada') AS resultado;

\echo '355-P — la política de need es de sólo lectura y la regla no la usa ninguna otra'
SELECT pg_temp.veredicto(
  (SELECT count(*) FROM pg_policy WHERE polrelid = 'public.need'::regclass AND polcmd <> 'r') = 1
  AND (SELECT count(*) FROM pg_depend d WHERE d.classid = 'pg_policy'::regclass AND d.refclassid = 'pg_proc'::regclass
         AND d.refobjid = 'public.vt_empresas_que_observa()'::regprocedure) = 1,
  '355-P-1', 'need sigue con una sola política de escritura (la del inquilino) y la regla la usa una sola política',
  'need tiene otra política de escritura, o la regla abre otra tabla') AS resultado;

-- ===========================================================================
-- 355-T — EL TIPO DE QUIEN OBSERVA (CONTRA de #355, O-2).
-- ===========================================================================
\echo '355-T — con la relación vigente, el tipo de la observadora no cambia; revocada, sí'
-- Desde la 0113 (#388) el tipo y el nombre legal sólo los cambia el alcance de
-- plataforma verificado: es el camino real del API (`PATCH /admin/organizations/:id`,
-- `withPlatformContext`). Sin él, la 0113 rechaza antes de llegar a la 0112.
SELECT set_config('vt.alcance', 'plataforma', true) AS alcance, set_config('vt.identity_id', :'ADMIN', true) AS identidad;
SET LOCAL ROLE vt_app_runtime;
SELECT pg_temp.veredicto(pg_temp.restriccion(format('UPDATE organization SET kind = %L WHERE id = %L', t.tipo, :'GORE')) = '23514:organization_tipo_no_cambia_si_observa',
  '355-T-1' || t.letra, 'el gobierno regional con relación vigente no pasa a «' || t.tipo || '»: 23514 organization_tipo_no_cambia_si_observa',
  'el gobierno regional pasó a «' || t.tipo || '» con la relación vigente: ' || pg_temp.restriccion(format('UPDATE organization SET kind = %L WHERE id = %L', t.tipo, :'GORE'))) AS resultado
  FROM (VALUES ('a', 'universidad'), ('b', 'empresa'), ('c', 'operador')) AS t(letra, tipo)
 ORDER BY t.letra;
SELECT pg_temp.veredicto(pg_temp.restriccion(format('UPDATE organization SET kind = %L WHERE id = %L', 'universidad', :'GORE_R')) = 'aceptado',
  '355-T-2', 'con la relación revocada, el tipo sí cambia (no hay membresías ni necesidades)',
  'con la relación revocada el tipo no cambia: ' || pg_temp.restriccion(format('UPDATE organization SET kind = %L WHERE id = %L', 'universidad', :'GORE_R'))) AS resultado;
SELECT pg_temp.veredicto(pg_temp.restriccion(format('UPDATE organization SET legal_name = legal_name || %L WHERE id = %L', ' (editada)', :'GORE')) = 'aceptado',
  '355-T-3', 'editar otra columna de la observadora sigue permitido',
  'el disparador también frena lo que no es el tipo') AS resultado;
RESET ROLE;
SELECT set_config('vt.alcance', '', true) AS alcance, set_config('vt.identity_id', '', true) AS identidad;
-- 355-T-1m (CONTRA de #388, R1): con 355-T-1 bajo el alcance de plataforma,
-- `regional_observation_se_lee_en_plataforma` deja ver la relación aunque la 0112
-- no fije el inquilino de OLD.id; 355-T-4 es superusuario y se salta la RLS. Este
-- caso repone esa medición: el propietario, sin alcance ni inquilino, sólo ve la
-- relación si la 0112 fija el inquilino. Mutación de control: sin esos set_config, FALLA.
SELECT set_config('vt.organization_id', '', true) AS inquilino;
SET LOCAL ROLE vt_migrator;
SELECT pg_temp.veredicto(pg_temp.restriccion(format('UPDATE organization SET kind = %L WHERE id = %L', 'universidad', :'GORE')) = '23514:organization_tipo_no_cambia_si_observa',
  '355-T-1m', 'el propietario, sin alcance ni inquilino, tampoco cambia el tipo de una observadora vigente (la 0112 fija el inquilino)',
  'el propietario cambió el tipo con la relación vigente: el disparador de la 0112 no vio la relación sin inquilino') AS resultado;
RESET ROLE;
SELECT pg_temp.veredicto(pg_temp.restriccion(format('UPDATE organization SET kind = %L WHERE id = %L', 'universidad', :'GORE')) = '23514:organization_tipo_no_cambia_si_observa',
  '355-T-4', 'tampoco el superusuario cambia el tipo sin revocar antes',
  'el superusuario cambió el tipo con la relación vigente') AS resultado;

\echo '355-T-5 — si el tipo cambiara igual (disparador apagado), la observadora lee 0: la regla exige lectora.kind = estado'
SAVEPOINT cambia_de_tipo;
  ALTER TABLE organization DISABLE TRIGGER organization_tipo_no_cambia_si_observa;
  UPDATE organization SET kind = 'universidad' WHERE id = :'GORE';
  ALTER TABLE organization ENABLE TRIGGER organization_tipo_no_cambia_si_observa;
  SET LOCAL ROLE vt_app_runtime;
  SELECT pg_temp.veredicto(pg_temp.ajenas(:'GORE', 'observacion') = 0,
    '355-T-5', 'la observadora que pasó a universidad con la relación vigente lee 0 con «observacion»',
    'la observadora que dejó de ser del Estado sigue leyendo: ' || pg_temp.ajenas(:'GORE', 'observacion') || ' ajena(s)') AS resultado;
  RESET ROLE;

  \echo '355-M-3 — mutación: sin «lectora.kind = estado», esa observadora lee'
  CREATE OR REPLACE FUNCTION vt_empresas_que_observa() RETURNS uuid[] LANGUAGE sql STABLE AS $$
    SELECT CASE
      WHEN current_setting('vt.alcance', true) IS DISTINCT FROM 'observacion' THEN '{}'::uuid[]
      ELSE COALESCE((
        SELECT array_agg(duena.id)
          FROM organization lectora
          JOIN organization duena ON duena.id <> lectora.id
         WHERE lectora.id = NULLIF(current_setting('vt.organization_id', true), '')::uuid
           AND duena.kind = 'empresa'
           AND NULLIF(btrim(duena.region), '') IS NOT NULL
           AND EXISTS (SELECT 1 FROM regional_observation ro
                        WHERE ro.observer_organization_id = lectora.id
                          AND ro.revoked_at IS NULL
                          AND lower(btrim(ro.region)) = lower(btrim(duena.region)))
      ), '{}'::uuid[])
    END
  $$;
  SET LOCAL ROLE vt_app_runtime;
  SELECT pg_temp.veredicto(pg_temp.ajenas(:'GORE', 'observacion') > 0,
    '355-M-3', 'la suite detecta la mutación: sin el tipo de quien lee, la observadora que pasó a universidad lee',
    'sin el tipo de quien lee sigue en 0: 355-T-5 no mide esa condición') AS resultado;
  RESET ROLE;
ROLLBACK TO SAVEPOINT cambia_de_tipo;

-- ===========================================================================
-- 355-C — CONTROL: LA UNIVERSIDAD LEE LO MISMO CON Y SIN LA POLÍTICA NUEVA.
-- ===========================================================================
\echo '355-C — control: la universidad lee lo mismo con la 0112 y sin ella'
SET LOCAL ROLE vt_app_runtime;
SELECT pg_temp.ajenas(:'UNI_N', '') AS u_nada, pg_temp.ajenas(:'UNI_N', 'region') AS u_region,
       pg_temp.ajenas(:'UNI_N', 'admisibilidad') AS u_admis, pg_temp.ajenas(:'UNI_N', 'observacion') AS u_obs \gset
RESET ROLE;
SAVEPOINT sin_la_politica;
  DROP POLICY need_convertida_la_lee_quien_observa_su_region ON need;
  SET LOCAL ROLE vt_app_runtime;
  SELECT pg_temp.veredicto(
    pg_temp.ajenas(:'UNI_N', '') = :'u_nada'::bigint AND pg_temp.ajenas(:'UNI_N', 'region') = :'u_region'::bigint
    AND pg_temp.ajenas(:'UNI_N', 'admisibilidad') = :'u_admis'::bigint AND pg_temp.ajenas(:'UNI_N', 'observacion') = :'u_obs'::bigint
    AND :'u_region'::bigint = 1 AND :'u_obs'::bigint = 0,
    '355-C-1', 'la universidad lee lo mismo con cada alcance (' || :'u_nada' || '/' || :'u_region' || '/' || :'u_admis' || '/' || :'u_obs' || '; 1 ajena con «region», la de la 0092)',
    'la 0112 cambió lo que lee la universidad') AS resultado;
  SELECT pg_temp.veredicto(pg_temp.ajenas(:'GORE', 'observacion') = 0,
    '355-C-2', 'sin la política nueva el gobierno regional no lee nada: lo abre ESA política',
    'sin la política nueva el gobierno regional sigue leyendo') AS resultado;
  RESET ROLE;
ROLLBACK TO SAVEPOINT sin_la_politica;

-- ===========================================================================
-- 355-M — MUTACIONES DE LA REGLA.
-- ===========================================================================
\echo '355-M-1 — mutación: sin el EXISTS de la relación, CORFO (estado, misma región) lee'
SAVEPOINT mutacion_sin_exists;
  CREATE OR REPLACE FUNCTION vt_empresas_que_observa() RETURNS uuid[] LANGUAGE sql STABLE AS $$
    SELECT CASE
      WHEN current_setting('vt.alcance', true) IS DISTINCT FROM 'observacion' THEN '{}'::uuid[]
      ELSE COALESCE((
        SELECT array_agg(duena.id)
          FROM organization lectora
          JOIN organization duena ON duena.id <> lectora.id
         WHERE lectora.id = NULLIF(current_setting('vt.organization_id', true), '')::uuid
           AND lectora.kind = 'estado'
           AND duena.kind = 'empresa'
           AND NULLIF(btrim(duena.region), '') IS NOT NULL
      ), '{}'::uuid[])
    END
  $$;
  SET LOCAL ROLE vt_app_runtime;
  SELECT pg_temp.veredicto(pg_temp.ajenas(:'CORFO', 'observacion') > 0,
    '355-M-1', 'la suite detecta la mutación: sin el EXISTS, CORFO lee ' || pg_temp.ajenas(:'CORFO', 'observacion') || ' ajena(s)',
    'sin el EXISTS CORFO sigue en 0: 355-Q-1 no mide la relación') AS resultado;
  RESET ROLE;
ROLLBACK TO SAVEPOINT mutacion_sin_exists;

\echo '355-M-2 — mutación: sin «revoked_at IS NULL», la relación revocada lee'
SAVEPOINT mutacion_sin_vigencia;
  CREATE OR REPLACE FUNCTION vt_empresas_que_observa() RETURNS uuid[] LANGUAGE sql STABLE AS $$
    SELECT CASE
      WHEN current_setting('vt.alcance', true) IS DISTINCT FROM 'observacion' THEN '{}'::uuid[]
      ELSE COALESCE((
        SELECT array_agg(duena.id)
          FROM organization lectora
          JOIN organization duena ON duena.id <> lectora.id
         WHERE lectora.id = NULLIF(current_setting('vt.organization_id', true), '')::uuid
           AND lectora.kind = 'estado'
           AND duena.kind = 'empresa'
           AND NULLIF(btrim(duena.region), '') IS NOT NULL
           AND EXISTS (SELECT 1 FROM regional_observation ro
                        WHERE ro.observer_organization_id = lectora.id
                          AND lower(btrim(ro.region)) = lower(btrim(duena.region)))
      ), '{}'::uuid[])
    END
  $$;
  SET LOCAL ROLE vt_app_runtime;
  SELECT pg_temp.veredicto(pg_temp.ajenas(:'GORE_R', 'observacion') > 0,
    '355-M-2', 'la suite detecta la mutación: sin la vigencia, la relación revocada lee',
    'sin la vigencia la revocada sigue en 0: 355-Q-4 no mide la revocación') AS resultado;
  RESET ROLE;
ROLLBACK TO SAVEPOINT mutacion_sin_vigencia;

ROLLBACK;
