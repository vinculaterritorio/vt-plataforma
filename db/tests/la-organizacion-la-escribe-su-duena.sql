-- la-organizacion-la-escribe-su-duena.sql — suite de ATAQUE de la migración 0113 (#388).
--
-- `organization` no lleva RLS (es el directorio) y la aplicación tenía UPDATE e
-- INSERT sobre la tabla entera: una sesión de inquilino reescribía la región o
-- el tipo de una organización ajena (O-1 del CONTRA de #355; A1 y A2). Desde la
-- 0113, fuera del propietario y del superusuario:
--   · el alta, y el nombre legal, el tipo y la región, sólo con el alcance de
--     plataforma verificado (`vt_alcance_de_plataforma()`, 0075);
--   · con el inquilino, la propia organización edita el resto de su ficha
--     (sigla, correo, web, descripción; la comuna, hasta la 0115) y ninguna
--     ajena, declare el alcance que declare;
--   · id, ecosystem_id y created_at no los escribe la aplicación (privilegio
--     por columna); DELETE tampoco.
--
-- Requisitos: VT-SEC-TEN-001/004 (aislamiento), VT-M03-RF-008 (P0).
--
-- ─── LO QUE MIDE ────────────────────────────────────────────────────────────
--   388-00   la 0113 está aplicada (sin ella, A1 y A2 dan FALLA: es el rojo).
--   388-A1-… el gobierno regional cambia la región de una empresa ajena: sin
--            alcance, con cada alcance (`region`, `observacion`,
--            `admisibilidad`, `matching`, `invitacion`) y sin inquilino →
--            RECHAZA; y su ventana de la 0112 no se mueve.
--   388-A2-… cambia el tipo de una organización ajena sin historia → RECHAZA,
--            también declarando `plataforma` con una identidad que no
--            administra o con la persona deshabilitada.
--   388-P-…  la propia organización edita su ficha legítima → ACEPTA.
--   388-R-…  la propia cambia su región, su tipo o su nombre legal → RECHAZA
--            (autoridad); su id, ecosystem_id o created_at → RECHAZA (privilegio).
--   388-PL-… la plataforma escribe región, tipo y nombre legal de cualquiera y da
--            de alta → ACEPTA; el alta con una columna que no se concede → RECHAZA.
--   388-I-…  el alta sin plataforma → RECHAZA; DELETE → RECHAZA.
--   388-L-…  el rol de login del API sin `SET ROLE` → RECHAZA igual.
--   388-K-…  el mantenimiento (propietario, superusuario) escribe → ACEPTA.
--   388-M-…  mutaciones de la función, dentro de un SAVEPOINT: sin «sólo la
--            propia», sin la lista de autoridad, y con una rama que deja pasar
--            cualquier alcance declarado: cada una la detecta un caso.
--
-- Todo ocurre en UNA transacción que termina en ROLLBACK. La partida se siembra
-- como superusuario; los casos corren como `vt_app_runtime`, con el inquilino,
-- el alcance y la identidad en los GUC, como los fija el API. `pg_temp.escribe`
-- deshace SIEMPRE lo que ejecuta y dice qué hizo el motor: 'aceptado', 'cero' o
-- «SQLSTATE:restricción» (vacía si lo rechazó el privilegio).
-- Para el juez de la puerta (#361): los casos que esta suite da hoy, como mínimo.
-- juez: al menos 46 PASA

\set ON_ERROR_STOP on

\set PERS     'b3880000-0000-4000-8000-0000000000f0'
\set IDENT    'b3880000-0000-4000-8000-0000000000f1'
\set PERS_A   'b3880000-0000-4000-8000-0000000000f2'
\set ADMIN    'b3880000-0000-4000-8000-0000000000f3'
\set PERS_X   'b3880000-0000-4000-8000-0000000000f4'
\set ADMIN_X  'b3880000-0000-4000-8000-0000000000f5'
\set EMP_N    'b3880000-0000-4000-8000-000000000001'
\set EMP_B    'b3880000-0000-4000-8000-000000000002'
\set EMP_SIN  'b3880000-0000-4000-8000-000000000003'
\set GORE     'b3880000-0000-4000-8000-000000000004'
\set N_N      'b3880000-0000-4000-8000-000000000011'
\set N_B      'b3880000-0000-4000-8000-000000000012'
\set NUEVA    'b3880000-0000-4000-8000-000000000021'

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
  PERFORM pg_temp.fijar(NULL, NULL, NULL);
END
$$;

-- Qué hizo el motor con la sentencia, con ese inquilino, alcance e identidad. Deshace siempre.
CREATE FUNCTION pg_temp.escribe(p_org uuid, p_alcance text, p_ident uuid, p_sql text) RETURNS text
LANGUAGE plpgsql AS $$
DECLARE
  n      bigint;
  nombre text;
  r      text;
BEGIN
  PERFORM pg_temp.fijar(p_org, p_alcance, p_ident);
  BEGIN
    EXECUTE p_sql;
    GET DIAGNOSTICS n = ROW_COUNT;
    RAISE EXCEPTION USING ERRCODE = 'VT000', MESSAGE = n::text;
  EXCEPTION
    WHEN SQLSTATE 'VT000' THEN r := CASE WHEN SQLERRM = '0' THEN 'cero' ELSE 'aceptado' END;
    WHEN OTHERS THEN
      GET STACKED DIAGNOSTICS nombre = CONSTRAINT_NAME;
      r := SQLSTATE || ':' || COALESCE(nombre, '');
  END;
  PERFORM pg_temp.limpiar();
  RETURN r;
END
$$;

-- Cuántas necesidades de OTRA organización lee el inquilino con ese alcance.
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

CREATE FUNCTION pg_temp.veredicto(p_bien boolean, p_id text, p_si text, p_no text) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN p_bien IS TRUE THEN 'PASA  ' || p_id || ' (' || p_si || ')'
              ELSE 'FALLA ' || p_id || ' (' || p_no || ')' END
$$;

-- ---------------------------------------------------------------------------
\echo '== Partida: dos empresas (Ñuble y Biobío), una sin historia, un gobierno regional y dos administraciones =='
INSERT INTO person (id, full_name) VALUES
  (:'PERS', 'Persona de la suite 388'), (:'PERS_A', 'Administración de la suite 388'),
  (:'PERS_X', 'Administración deshabilitada de la suite 388');
UPDATE person SET deactivated_at = now() WHERE id = :'PERS_X';
INSERT INTO vt_identity (id, person_id) VALUES (:'IDENT', :'PERS'), (:'ADMIN', :'PERS_A'), (:'ADMIN_X', :'PERS_X');
INSERT INTO platform_admin (vt_identity_id) VALUES (:'ADMIN'), (:'ADMIN_X') ON CONFLICT DO NOTHING;

INSERT INTO organization (id, legal_name, kind, region) VALUES
  (:'EMP_N',   'Empresa de Ñuble 388',             'empresa', 'Ñuble'),
  (:'EMP_B',   'Empresa del Biobío 388',           'empresa', 'Biobío'),
  (:'EMP_SIN', 'Empresa sin historia 388',         'empresa', 'Biobío'),
  (:'GORE',    'Gobierno Regional de Ñuble 388',   'estado',  'Ñuble');

INSERT INTO need (id, organization_id, created_by, title, description, original_text, status) VALUES
  (:'N_N', :'EMP_N', :'IDENT', 'Convertida de la empresa de Ñuble 388',   'Texto', 'Texto original', 'converted'),
  (:'N_B', :'EMP_B', :'IDENT', 'Convertida de la empresa del Biobío 388', 'Texto', 'Texto original', 'converted');

-- La relación de observación de la 0112, como la otorga el API.
SELECT pg_temp.fijar(NULL, 'plataforma', :'ADMIN');
INSERT INTO regional_observation (observer_organization_id, region, granted_by) VALUES (:'GORE', 'Ñuble', :'ADMIN');
SELECT pg_temp.limpiar();

\echo '388-00 — la migración 0113 está aplicada en esta base'
SELECT pg_temp.veredicto(
  EXISTS (SELECT 1 FROM pg_trigger t WHERE t.tgrelid = 'public.organization'::regclass
            AND t.tgname = 'organization_la_escribe_su_duena_o_la_plataforma' AND t.tgenabled = 'O')
  AND NOT has_table_privilege('vt_app_runtime', 'public.organization', 'UPDATE'),
  '388-00', 'el disparador de la 0113 está encendido y la aplicación no tiene UPDATE de la tabla entera',
  'la migración 0113 NO está aplicada: lo que sigue mide el hueco de #388') AS resultado;

SET LOCAL ROLE vt_app_runtime;

-- ===========================================================================
-- 388-A1 — EL GOBIERNO REGIONAL NO METE UNA EMPRESA AJENA EN SU VENTANA.
-- ===========================================================================
\echo '388-A1 — el gobierno regional cambia la región de una empresa ajena: rechazado con cualquier alcance'
SELECT pg_temp.veredicto(pg_temp.ajenas(:'GORE', 'observacion') = 1,
  '388-A1-0', 'antes: el gobierno regional lee 1 convertida ajena (la de su región)',
  'la partida no es la esperada: lee ' || pg_temp.ajenas(:'GORE', 'observacion')) AS resultado;
SELECT pg_temp.veredicto(pg_temp.escribe(:'GORE', NULL, :'IDENT', format('UPDATE organization SET region = %L WHERE id = %L', 'Ñuble', :'EMP_B')) = '42501:organization_solo_la_propia',
  '388-A1-a', 'sin alcance: 42501 organization_solo_la_propia',
  'sin alcance: ' || pg_temp.escribe(:'GORE', NULL, :'IDENT', format('UPDATE organization SET region = %L WHERE id = %L', 'Ñuble', :'EMP_B'))) AS resultado;
SELECT pg_temp.veredicto(pg_temp.escribe(:'GORE', 'observacion', :'IDENT', format('UPDATE organization SET region = %L WHERE id = %L', 'Ñuble', :'EMP_B')) = '42501:organization_solo_la_propia',
  '388-A1-b', 'con «observacion»: 42501 organization_solo_la_propia',
  'con observacion: ' || pg_temp.escribe(:'GORE', 'observacion', :'IDENT', format('UPDATE organization SET region = %L WHERE id = %L', 'Ñuble', :'EMP_B'))) AS resultado;
SELECT pg_temp.veredicto(pg_temp.escribe(:'GORE', 'region', :'IDENT', format('UPDATE organization SET region = %L WHERE id = %L', 'Ñuble', :'EMP_B')) = '42501:organization_solo_la_propia',
  '388-A1-c', 'con «region»: 42501 organization_solo_la_propia',
  'con region: ' || pg_temp.escribe(:'GORE', 'region', :'IDENT', format('UPDATE organization SET region = %L WHERE id = %L', 'Ñuble', :'EMP_B'))) AS resultado;
SELECT pg_temp.veredicto(pg_temp.escribe(:'GORE', 'admisibilidad', :'IDENT', format('UPDATE organization SET region = %L WHERE id = %L', 'Ñuble', :'EMP_B')) = '42501:organization_solo_la_propia',
  '388-A1-d', 'con «admisibilidad»: 42501 organization_solo_la_propia',
  'con admisibilidad: ' || pg_temp.escribe(:'GORE', 'admisibilidad', :'IDENT', format('UPDATE organization SET region = %L WHERE id = %L', 'Ñuble', :'EMP_B'))) AS resultado;
SELECT pg_temp.veredicto(pg_temp.escribe(:'GORE', 'matching', :'IDENT', format('UPDATE organization SET region = %L WHERE id = %L', 'Ñuble', :'EMP_B')) = '42501:organization_solo_la_propia',
  '388-A1-e', 'con «matching»: 42501 organization_solo_la_propia',
  'con matching: ' || pg_temp.escribe(:'GORE', 'matching', :'IDENT', format('UPDATE organization SET region = %L WHERE id = %L', 'Ñuble', :'EMP_B'))) AS resultado;
SELECT pg_temp.veredicto(pg_temp.escribe(:'GORE', 'invitacion', :'IDENT', format('UPDATE organization SET region = %L WHERE id = %L', 'Ñuble', :'EMP_B')) = '42501:organization_solo_la_propia',
  '388-A1-f', 'con «invitacion»: 42501 organization_solo_la_propia',
  'con invitacion: ' || pg_temp.escribe(:'GORE', 'invitacion', :'IDENT', format('UPDATE organization SET region = %L WHERE id = %L', 'Ñuble', :'EMP_B'))) AS resultado;
SELECT pg_temp.veredicto(pg_temp.escribe(NULL, NULL, NULL, format('UPDATE organization SET region = %L WHERE id = %L', 'Ñuble', :'EMP_B')) = '42501:organization_solo_la_propia',
  '388-A1-g', 'sin inquilino: 42501 organization_solo_la_propia',
  'sin inquilino: ' || pg_temp.escribe(NULL, NULL, NULL, format('UPDATE organization SET region = %L WHERE id = %L', 'Ñuble', :'EMP_B'))) AS resultado;
SELECT pg_temp.veredicto(pg_temp.escribe(:'GORE', NULL, :'IDENT', format('UPDATE organization SET description = %L WHERE id = %L', 'Reescrita por otra', :'EMP_B')) = '42501:organization_solo_la_propia',
  '388-A1-h', 'tampoco la ficha no autoritativa de una ajena (descripción): 42501',
  'reescribió la descripción de una ajena: ' || pg_temp.escribe(:'GORE', NULL, :'IDENT', format('UPDATE organization SET description = %L WHERE id = %L', 'Reescrita por otra', :'EMP_B'))) AS resultado;
SELECT pg_temp.veredicto(pg_temp.escribe(:'GORE', 'observacion', :'IDENT', format('UPDATE organization SET region = %L', 'Ñuble')) = '42501:organization_solo_la_propia',
  '388-A1-i', 'un UPDATE sin WHERE (todas): 42501 en la primera ajena',
  'un UPDATE de toda la tabla: ' || pg_temp.escribe(:'GORE', 'observacion', :'IDENT', format('UPDATE organization SET region = %L', 'Ñuble'))) AS resultado;
SELECT pg_temp.veredicto(pg_temp.ajenas(:'GORE', 'observacion') = 1
                         AND (SELECT region FROM organization WHERE id = :'EMP_B') = 'Biobío',
  '388-A1-j', 'después: la empresa del Biobío sigue en el Biobío y la ventana sigue en 1',
  'la ventana se movió o la región cambió: lee ' || pg_temp.ajenas(:'GORE', 'observacion')) AS resultado;

-- ===========================================================================
-- 388-A2 — NI EL TIPO DE UNA AJENA, NI DECLARANDO «plataforma» SIN SERLO.
-- ===========================================================================
\echo '388-A2 — el gobierno regional cambia el tipo de una organización ajena sin historia: rechazado'
SELECT pg_temp.veredicto(pg_temp.escribe(:'GORE', NULL, :'IDENT', format('UPDATE organization SET kind = %L WHERE id = %L', 'universidad', :'EMP_SIN')) = '42501:organization_solo_la_propia',
  '388-A2-a', 'con su inquilino: 42501 organization_solo_la_propia',
  'cambió el tipo de una ajena: ' || pg_temp.escribe(:'GORE', NULL, :'IDENT', format('UPDATE organization SET kind = %L WHERE id = %L', 'universidad', :'EMP_SIN'))) AS resultado;
SELECT pg_temp.veredicto(pg_temp.escribe(:'GORE', 'plataforma', :'IDENT', format('UPDATE organization SET kind = %L WHERE id = %L', 'universidad', :'EMP_SIN')) = '42501:organization_solo_la_propia',
  '388-A2-b', '«plataforma» declarado con una identidad que no administra: 42501 (el GUC no es un interruptor)',
  'el GUC abrió la escritura: ' || pg_temp.escribe(:'GORE', 'plataforma', :'IDENT', format('UPDATE organization SET kind = %L WHERE id = %L', 'universidad', :'EMP_SIN'))) AS resultado;
SELECT pg_temp.veredicto(pg_temp.escribe(NULL, 'plataforma', :'ADMIN_X', format('UPDATE organization SET kind = %L WHERE id = %L', 'universidad', :'EMP_SIN')) = '42501:organization_solo_la_propia',
  '388-A2-c', '«plataforma» con una administración cuya persona está deshabilitada: 42501',
  'una administración deshabilitada cambió el tipo: ' || pg_temp.escribe(NULL, 'plataforma', :'ADMIN_X', format('UPDATE organization SET kind = %L WHERE id = %L', 'universidad', :'EMP_SIN'))) AS resultado;
SELECT pg_temp.veredicto(pg_temp.escribe(:'GORE', 'observacion', :'IDENT', format('UPDATE organization SET kind = %L WHERE id = %L', 'estado', :'EMP_SIN')) = '42501:organization_solo_la_propia',
  '388-A2-d', 'con «observacion»: 42501',
  'con observacion: ' || pg_temp.escribe(:'GORE', 'observacion', :'IDENT', format('UPDATE organization SET kind = %L WHERE id = %L', 'estado', :'EMP_SIN'))) AS resultado;

-- ===========================================================================
-- 388-P — LA PROPIA ORGANIZACIÓN EDITA SU FICHA.
-- ===========================================================================
\echo '388-P — la propia organización edita su ficha legítima: aceptado'
-- Desde la 0115 (#391) la comuna es de la plataforma: la mide
-- `la-comuna-y-la-cobertura-las-escribe-la-plataforma.sql`.
SELECT pg_temp.veredicto(pg_temp.escribe(:'EMP_B', NULL, :'IDENT', format(
    'UPDATE organization SET abbreviation = %L, email = %L, website = %L, description = %L, updated_at = now() WHERE id = %L',
    'EB', 'contacto@empresa.cl', 'empresa.cl', 'Lo que hacemos', :'EMP_B')) = 'aceptado',
  '388-P-1', 'sigla, correo, web, descripción y updated_at de la propia: aceptado (como PATCH /organizations/mine)',
  'la propia no puede editar su ficha: ' || pg_temp.escribe(:'EMP_B', NULL, :'IDENT', format(
    'UPDATE organization SET abbreviation = %L, email = %L, website = %L, description = %L, updated_at = now() WHERE id = %L',
    'EB', 'contacto@empresa.cl', 'empresa.cl', 'Lo que hacemos', :'EMP_B'))) AS resultado;
SELECT pg_temp.veredicto(pg_temp.escribe(:'GORE', 'observacion', :'IDENT', format('UPDATE organization SET description = %L WHERE id = %L', 'El gobierno regional', :'GORE')) = 'aceptado',
  '388-P-2', 'la propia con un alcance declarado edita su ficha: aceptado',
  'el alcance estorba a la ficha propia: ' || pg_temp.escribe(:'GORE', 'observacion', :'IDENT', format('UPDATE organization SET description = %L WHERE id = %L', 'El gobierno regional', :'GORE'))) AS resultado;
SELECT pg_temp.veredicto(pg_temp.escribe(:'EMP_B', NULL, :'IDENT', format('UPDATE organization SET region = region, kind = kind, legal_name = legal_name, abbreviation = %L WHERE id = %L', 'EB', :'EMP_B')) = 'aceptado',
  '388-P-3', 'escribir el mismo nombre, tipo y región (sin cambiarlos) no es cambiarlos: aceptado',
  'el disparador frena una escritura que no cambia la autoridad: ' || pg_temp.escribe(:'EMP_B', NULL, :'IDENT', format('UPDATE organization SET region = region, kind = kind, legal_name = legal_name, abbreviation = %L WHERE id = %L', 'EB', :'EMP_B'))) AS resultado;

-- ===========================================================================
-- 388-R — LA PROPIA NO CAMBIA SU AUTORIDAD.
-- ===========================================================================
\echo '388-R — la propia cambia su región, su tipo, su nombre legal o lo cerrado: rechazado'
SELECT pg_temp.veredicto(pg_temp.escribe(:'EMP_B', NULL, :'IDENT', format('UPDATE organization SET region = %L WHERE id = %L', 'Ñuble', :'EMP_B')) = '42501:organization_autoridad_de_la_plataforma',
  '388-R-1', 'su región: 42501 organization_autoridad_de_la_plataforma',
  'cambió su propia región: ' || pg_temp.escribe(:'EMP_B', NULL, :'IDENT', format('UPDATE organization SET region = %L WHERE id = %L', 'Ñuble', :'EMP_B'))) AS resultado;
SELECT pg_temp.veredicto(pg_temp.escribe(:'GORE', NULL, :'IDENT', format('UPDATE organization SET region = %L WHERE id = %L', 'Biobío', :'GORE')) = '42501:organization_autoridad_de_la_plataforma',
  '388-R-2', 'el gobierno regional cambia su propia región: 42501',
  'el gobierno regional cambió su región: ' || pg_temp.escribe(:'GORE', NULL, :'IDENT', format('UPDATE organization SET region = %L WHERE id = %L', 'Biobío', :'GORE'))) AS resultado;
SELECT pg_temp.veredicto(pg_temp.escribe(:'EMP_SIN', NULL, :'IDENT', format('UPDATE organization SET kind = %L WHERE id = %L', 'universidad', :'EMP_SIN')) = '42501:organization_autoridad_de_la_plataforma',
  '388-R-3', 'su tipo (sin historia): 42501',
  'cambió su propio tipo: ' || pg_temp.escribe(:'EMP_SIN', NULL, :'IDENT', format('UPDATE organization SET kind = %L WHERE id = %L', 'universidad', :'EMP_SIN'))) AS resultado;
SELECT pg_temp.veredicto(pg_temp.escribe(:'EMP_B', NULL, :'IDENT', format('UPDATE organization SET legal_name = %L WHERE id = %L', 'Empresa de Ñuble 388', :'EMP_B')) = '42501:organization_autoridad_de_la_plataforma',
  '388-R-4', 'su nombre legal (suplantación): 42501',
  'cambió su nombre legal: ' || pg_temp.escribe(:'EMP_B', NULL, :'IDENT', format('UPDATE organization SET legal_name = %L WHERE id = %L', 'Empresa de Ñuble 388', :'EMP_B'))) AS resultado;
SELECT pg_temp.veredicto(pg_temp.escribe(:'EMP_B', 'region', :'IDENT', format('UPDATE organization SET region = %L WHERE id = %L', 'Ñuble', :'EMP_B')) = '42501:organization_autoridad_de_la_plataforma',
  '388-R-5', 'su región con un alcance declarado: 42501',
  'con alcance cambió su región: ' || pg_temp.escribe(:'EMP_B', 'region', :'IDENT', format('UPDATE organization SET region = %L WHERE id = %L', 'Ñuble', :'EMP_B'))) AS resultado;
SELECT pg_temp.veredicto(pg_temp.escribe(:'EMP_B', NULL, :'IDENT', format('UPDATE organization SET ecosystem_id = NULL WHERE id = %L', :'EMP_B')) = '42501:',
  '388-R-6', 'su ecosystem_id: 42501 por privilegio de columna',
  'escribió ecosystem_id: ' || pg_temp.escribe(:'EMP_B', NULL, :'IDENT', format('UPDATE organization SET ecosystem_id = NULL WHERE id = %L', :'EMP_B'))) AS resultado;
SELECT pg_temp.veredicto(pg_temp.escribe(:'EMP_B', NULL, :'IDENT', format('UPDATE organization SET created_at = now() WHERE id = %L', :'EMP_B')) = '42501:',
  '388-R-7', 'su created_at: 42501 por privilegio de columna',
  'escribió created_at: ' || pg_temp.escribe(:'EMP_B', NULL, :'IDENT', format('UPDATE organization SET created_at = now() WHERE id = %L', :'EMP_B'))) AS resultado;
SELECT pg_temp.veredicto(pg_temp.escribe(:'EMP_B', NULL, :'IDENT', format('UPDATE organization SET id = %L WHERE id = %L', :'NUEVA', :'EMP_B')) = '42501:',
  '388-R-8', 'su id: 42501 por privilegio de columna',
  'escribió id: ' || pg_temp.escribe(:'EMP_B', NULL, :'IDENT', format('UPDATE organization SET id = %L WHERE id = %L', :'NUEVA', :'EMP_B'))) AS resultado;

-- ===========================================================================
-- 388-PL — LA ADMINISTRACIÓN DE LA PLATAFORMA.
-- ===========================================================================
\echo '388-PL — la plataforma escribe la autoridad y da de alta: aceptado'
SELECT pg_temp.veredicto(pg_temp.escribe(NULL, 'plataforma', :'ADMIN', format('UPDATE organization SET region = %L WHERE id = %L', 'Ñuble', :'EMP_B')) = 'aceptado',
  '388-PL-1', 'la región de cualquiera, sin inquilino (PATCH /admin/organizations/:id): aceptado',
  'la plataforma no escribe la región: ' || pg_temp.escribe(NULL, 'plataforma', :'ADMIN', format('UPDATE organization SET region = %L WHERE id = %L', 'Ñuble', :'EMP_B'))) AS resultado;
SELECT pg_temp.veredicto(pg_temp.escribe(NULL, 'plataforma', :'ADMIN', format('UPDATE organization SET kind = %L WHERE id = %L', 'universidad', :'EMP_SIN')) = 'aceptado',
  '388-PL-2', 'el tipo de una sin historia: aceptado',
  'la plataforma no escribe el tipo: ' || pg_temp.escribe(NULL, 'plataforma', :'ADMIN', format('UPDATE organization SET kind = %L WHERE id = %L', 'universidad', :'EMP_SIN'))) AS resultado;
SELECT pg_temp.veredicto(pg_temp.escribe(:'EMP_N', 'plataforma', :'ADMIN', format('UPDATE organization SET legal_name = %L, description = %L WHERE id = %L', 'Empresa del Biobío 388 (corregida)', 'Corregida', :'EMP_B')) = 'aceptado',
  '388-PL-3', 'el nombre legal y la ficha de una ajena con otro inquilino puesto: aceptado (manda el alcance)',
  'la plataforma no escribe el nombre legal: ' || pg_temp.escribe(:'EMP_N', 'plataforma', :'ADMIN', format('UPDATE organization SET legal_name = %L, description = %L WHERE id = %L', 'Empresa del Biobío 388 (corregida)', 'Corregida', :'EMP_B'))) AS resultado;
SELECT pg_temp.veredicto(pg_temp.escribe(NULL, 'plataforma', :'ADMIN', format('INSERT INTO organization (legal_name, kind, comuna_cut) VALUES (%L, %L, %L)', 'Alta de la suite 388', 'empresa', '16101')) = 'aceptado',
  '388-PL-4', 'el alta (POST /admin/organizations): aceptado',
  'la plataforma no da de alta: ' || pg_temp.escribe(NULL, 'plataforma', :'ADMIN', format('INSERT INTO organization (legal_name, kind, comuna_cut) VALUES (%L, %L, %L)', 'Alta de la suite 388', 'empresa', '16101'))) AS resultado;
SELECT pg_temp.veredicto(pg_temp.escribe(NULL, 'plataforma', :'ADMIN', format('INSERT INTO organization (legal_name, kind, region) VALUES (%L, %L, %L)', 'Alta con región 388', 'empresa', 'Ñuble')) = '42501:',
  '388-PL-5', 'el alta con una columna que no se concede (region): 42501 por privilegio',
  'el alta escribió region: ' || pg_temp.escribe(NULL, 'plataforma', :'ADMIN', format('INSERT INTO organization (legal_name, kind, region) VALUES (%L, %L, %L)', 'Alta con región 388', 'empresa', 'Ñuble'))) AS resultado;
SELECT pg_temp.veredicto(pg_temp.escribe(NULL, 'plataforma', :'ADMIN', format('UPDATE organization SET ecosystem_id = NULL WHERE id = %L', :'EMP_B')) = '42501:',
  '388-PL-6', 'ni la plataforma escribe ecosystem_id por la aplicación: 42501',
  'la plataforma escribió ecosystem_id: ' || pg_temp.escribe(NULL, 'plataforma', :'ADMIN', format('UPDATE organization SET ecosystem_id = NULL WHERE id = %L', :'EMP_B'))) AS resultado;

-- ===========================================================================
-- 388-I — EL ALTA Y EL BORRADO.
-- ===========================================================================
\echo '388-I — el alta sin plataforma y el borrado: rechazados'
SELECT pg_temp.veredicto(pg_temp.escribe(:'GORE', NULL, :'IDENT', format('INSERT INTO organization (legal_name, kind, comuna_cut) VALUES (%L, %L, NULL)', 'Alta de un inquilino 388', 'estado')) = '42501:organization_la_da_de_alta_la_plataforma',
  '388-I-1', 'con inquilino: 42501 organization_la_da_de_alta_la_plataforma',
  'un inquilino dio de alta una organización: ' || pg_temp.escribe(:'GORE', NULL, :'IDENT', format('INSERT INTO organization (legal_name, kind, comuna_cut) VALUES (%L, %L, NULL)', 'Alta de un inquilino 388', 'estado'))) AS resultado;
SELECT pg_temp.veredicto(pg_temp.escribe(NULL, NULL, NULL, format('INSERT INTO organization (legal_name, kind) VALUES (%L, %L)', 'Alta sin inquilino 388', 'empresa')) = '42501:organization_la_da_de_alta_la_plataforma',
  '388-I-2', 'sin inquilino ni alcance: 42501',
  'sin inquilino dio de alta: ' || pg_temp.escribe(NULL, NULL, NULL, format('INSERT INTO organization (legal_name, kind) VALUES (%L, %L)', 'Alta sin inquilino 388', 'empresa'))) AS resultado;
SELECT pg_temp.veredicto(pg_temp.escribe(:'GORE', 'matching', :'IDENT', format('INSERT INTO organization (legal_name, kind) VALUES (%L, %L)', 'Alta con alcance 388', 'empresa')) = '42501:organization_la_da_de_alta_la_plataforma',
  '388-I-3', 'con otro alcance declarado: 42501',
  'con alcance dio de alta: ' || pg_temp.escribe(:'GORE', 'matching', :'IDENT', format('INSERT INTO organization (legal_name, kind) VALUES (%L, %L)', 'Alta con alcance 388', 'empresa'))) AS resultado;
SELECT pg_temp.veredicto(pg_temp.escribe(:'EMP_SIN', NULL, :'IDENT', format('DELETE FROM organization WHERE id = %L', :'EMP_SIN')) = '42501:',
  '388-I-4', 'borrar la propia: 42501 (sin DELETE)',
  'borró su organización: ' || pg_temp.escribe(:'EMP_SIN', NULL, :'IDENT', format('DELETE FROM organization WHERE id = %L', :'EMP_SIN'))) AS resultado;
SELECT pg_temp.veredicto(pg_temp.escribe(NULL, 'plataforma', :'ADMIN', format('DELETE FROM organization WHERE id = %L', :'EMP_SIN')) = '42501:',
  '388-I-5', 'ni la plataforma borra por la aplicación: 42501',
  'la plataforma borró: ' || pg_temp.escribe(NULL, 'plataforma', :'ADMIN', format('DELETE FROM organization WHERE id = %L', :'EMP_SIN'))) AS resultado;

-- ===========================================================================
-- 388-L — EL ROL DE LOGIN DEL API, SI FALLARA EL SET ROLE.
-- ===========================================================================
\echo '388-L — el rol de login del API sin SET ROLE: rechazado igual'
RESET ROLE;
SET LOCAL ROLE vt_app;
SELECT pg_temp.veredicto(pg_temp.escribe(:'GORE', 'observacion', :'IDENT', format('UPDATE organization SET region = %L WHERE id = %L', 'Ñuble', :'EMP_B')) = '42501:organization_solo_la_propia',
  '388-L-1', 'vt_app (miembro de vt_app_runtime) cambia la región de una ajena: 42501',
  'vt_app reescribió una ajena: ' || pg_temp.escribe(:'GORE', 'observacion', :'IDENT', format('UPDATE organization SET region = %L WHERE id = %L', 'Ñuble', :'EMP_B'))) AS resultado;
SELECT pg_temp.veredicto(pg_temp.escribe(:'EMP_B', NULL, :'IDENT', format('UPDATE organization SET region = %L WHERE id = %L', 'Ñuble', :'EMP_B')) = '42501:organization_autoridad_de_la_plataforma',
  '388-L-2', 'vt_app cambia la región de la propia: 42501',
  'vt_app cambió su región: ' || pg_temp.escribe(:'EMP_B', NULL, :'IDENT', format('UPDATE organization SET region = %L WHERE id = %L', 'Ñuble', :'EMP_B'))) AS resultado;

-- ===========================================================================
-- 388-K — EL MANTENIMIENTO.
-- ===========================================================================
\echo '388-K — el propietario y el superusuario escriben (guiones de datos, semillas, runbook)'
RESET ROLE;
SELECT pg_temp.veredicto(pg_temp.escribe(NULL, NULL, NULL, format('UPDATE organization SET region = %L WHERE id = %L', 'Ñuble', :'EMP_B')) = 'aceptado',
  '388-K-1', 'el superusuario, sin inquilino: aceptado',
  'el superusuario no puede: ' || pg_temp.escribe(NULL, NULL, NULL, format('UPDATE organization SET region = %L WHERE id = %L', 'Ñuble', :'EMP_B'))) AS resultado;
SET LOCAL ROLE vt_migrator;
SELECT pg_temp.veredicto(pg_temp.escribe(NULL, NULL, NULL, format('UPDATE organization SET kind = %L WHERE id = %L', 'universidad', :'EMP_SIN')) = 'aceptado',
  '388-K-2', 'el propietario, sin inquilino: aceptado',
  'el propietario no puede: ' || pg_temp.escribe(NULL, NULL, NULL, format('UPDATE organization SET kind = %L WHERE id = %L', 'universidad', :'EMP_SIN'))) AS resultado;
RESET ROLE;

-- ===========================================================================
-- 388-G — LOS PRIVILEGIOS EFECTIVOS, POR COLUMNA.
-- ===========================================================================
\echo '388-G — privilegios efectivos de vt_app_runtime y vt_app sobre organization'
SELECT pg_temp.veredicto(
  (SELECT bool_and(
      has_column_privilege(r, 'public.organization', a.attname, 'UPDATE')
        = (a.attname IN ('legal_name','kind','region','abbreviation','email','website','description','comuna_cut','updated_at'))
      AND has_column_privilege(r, 'public.organization', a.attname, 'INSERT')
        = (a.attname IN ('legal_name','kind','comuna_cut')))
     FROM pg_attribute a, (VALUES ('vt_app_runtime'), ('vt_app')) AS v(r)
    WHERE a.attrelid = 'public.organization'::regclass AND a.attnum > 0 AND NOT a.attisdropped)
  AND NOT has_table_privilege('vt_app_runtime', 'public.organization', 'DELETE')
  AND NOT has_table_privilege('vt_app_runtime', 'public.organization', 'TRUNCATE')
  AND has_table_privilege('vt_app_runtime', 'public.organization', 'SELECT'),
  '388-G-1', 'UPDATE de las nueve columnas de la ficha, INSERT de tres, SELECT, y ni DELETE ni TRUNCATE',
  'los privilegios efectivos no son los de la 0113') AS resultado;

-- ===========================================================================
-- 388-M — MUTACIONES DE LA FUNCIÓN: cada una la detecta un caso.
-- ===========================================================================
\echo '388-M-1 — mutación: sin «sólo la propia», A1 pasa'
SAVEPOINT sin_solo_la_propia;
  CREATE OR REPLACE FUNCTION vt_organization_la_escribe_su_duena_o_la_plataforma() RETURNS trigger
  LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $f$
  BEGIN
    IF public.vt_alcance_de_plataforma() THEN RETURN NEW; END IF;
    IF TG_OP = 'INSERT' THEN RAISE EXCEPTION 'alta' USING ERRCODE = 'insufficient_privilege'; END IF;
    IF NEW.region IS DISTINCT FROM OLD.region AND OLD.id = public.vt_current_org() THEN
      RAISE EXCEPTION 'autoridad' USING ERRCODE = 'insufficient_privilege'; END IF;
    RETURN NEW;
  END $f$;
  SET LOCAL ROLE vt_app_runtime;
  SELECT pg_temp.veredicto(pg_temp.escribe(:'GORE', 'observacion', :'IDENT', format('UPDATE organization SET region = %L WHERE id = %L', 'Ñuble', :'EMP_B')) = 'aceptado',
    '388-M-1', 'la suite detecta la mutación: sin «sólo la propia», el gobierno regional reescribe una ajena',
    'sin «sólo la propia» A1 sigue rechazado: 388-A1 no mide esa rama') AS resultado;
  RESET ROLE;
ROLLBACK TO SAVEPOINT sin_solo_la_propia;

\echo '388-M-2 — mutación: sin la lista de autoridad, la propia cambia su región'
SAVEPOINT sin_autoridad;
  CREATE OR REPLACE FUNCTION vt_organization_la_escribe_su_duena_o_la_plataforma() RETURNS trigger
  LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $f$
  BEGIN
    IF public.vt_alcance_de_plataforma() THEN RETURN NEW; END IF;
    IF TG_OP = 'INSERT' THEN RAISE EXCEPTION 'alta' USING ERRCODE = 'insufficient_privilege'; END IF;
    IF public.vt_current_org() IS NULL OR OLD.id IS DISTINCT FROM public.vt_current_org() THEN
      RAISE EXCEPTION 'propia' USING ERRCODE = 'insufficient_privilege'; END IF;
    RETURN NEW;
  END $f$;
  SET LOCAL ROLE vt_app_runtime;
  SELECT pg_temp.veredicto(pg_temp.escribe(:'EMP_B', NULL, :'IDENT', format('UPDATE organization SET region = %L WHERE id = %L', 'Ñuble', :'EMP_B')) = 'aceptado',
    '388-M-2', 'la suite detecta la mutación: sin la lista de autoridad, la propia cambia su región',
    'sin la lista de autoridad sigue rechazado: 388-R no mide esa rama') AS resultado;
  RESET ROLE;
ROLLBACK TO SAVEPOINT sin_autoridad;

\echo '388-M-3 — mutación: cualquier alcance declarado deja pasar'
SAVEPOINT alcance_como_interruptor;
  CREATE OR REPLACE FUNCTION vt_organization_la_escribe_su_duena_o_la_plataforma() RETURNS trigger
  LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $f$
  BEGIN
    IF COALESCE(current_setting('vt.alcance', true), '') <> '' THEN RETURN NEW; END IF;
    RAISE EXCEPTION 'nada' USING ERRCODE = 'insufficient_privilege';
  END $f$;
  SET LOCAL ROLE vt_app_runtime;
  SELECT pg_temp.veredicto(pg_temp.escribe(:'GORE', 'plataforma', :'IDENT', format('UPDATE organization SET kind = %L WHERE id = %L', 'universidad', :'EMP_SIN')) = 'aceptado',
    '388-M-3', 'la suite detecta la mutación: con el alcance como interruptor, «plataforma» sin administrar cambia el tipo',
    'con el alcance como interruptor sigue rechazado: 388-A2-b no mide la identidad') AS resultado;
  RESET ROLE;
ROLLBACK TO SAVEPOINT alcance_como_interruptor;

ROLLBACK;
