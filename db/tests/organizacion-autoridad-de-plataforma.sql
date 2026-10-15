-- organizacion-autoridad-de-plataforma.sql — suite de la migración 0113 (#388, O-1 del CONTRA de #355).
--
-- Qué mide:
--   388-00   la 0113 está aplicada (el disparador existe y está encendido).
--   388-R-…  RECHAZA, como `vt_app_runtime` (el rol del API), sin alcance de plataforma:
--              A1  el gobierno regional pone SU región a una empresa ajena;
--              A1b lo mismo, con el alcance `observacion` puesto;
--              A2  cambia el tipo de una organización ajena sin historia;
--              y sobre la PROPIA: región, tipo, nombre legal, alta e id;
--              el alcance `plataforma` declarado por una identidad que no administra,
--              y por una administradora con la persona deshabilitada.
--   388-A-…  ACEPTA: la ficha propia (abreviatura, correo, sitio, descripción, comuna,
--            updated_at), escribir el mismo valor, la administración con el alcance
--            de plataforma verificado (región, tipo y nombre de una ajena), el
--            propietario (`vt_migrator`) y el superusuario (límite escrito en la 0113).
--   388-Q-…  los ataques del CONTRA (vuelta 2): ecosistema, upsert, MERGE, sombra por
--            search_path (pg_roles y tablas de plataforma) y un rol ajeno con UPDATE.
--   388-M    CONTROL DE MUTACIÓN: con el disparador apagado, A1 se ACEPTA. Si esta
--            suite no viera el hueco, este veredicto saldría FALLA.
--   388-L    al final, la partida está como se sembró.
--
-- Todo en UNA transacción que termina en ROLLBACK; cada intento se deshace en su
-- subtransacción, se acepte o no. La partida se siembra como superusuario; los
-- intentos corren con `SET LOCAL ROLE`, con el inquilino en `vt.organization_id`,
-- el alcance en `vt.alcance` y la identidad en `vt.identity_id`, como los fija el API.
-- Para el juez de la puerta (#361): los casos que esta suite da hoy, como mínimo.
-- juez: al menos 33 PASA

\set ON_ERROR_STOP on

\set GORE   'b3880000-0000-4000-8000-000000000001'
\set EMP_B  'b3880000-0000-4000-8000-000000000002'
\set EMP_N  'b3880000-0000-4000-8000-000000000003'
\set PERS_A 'b3880000-0000-4000-8000-0000000000a0'
\set ADMIN  'b3880000-0000-4000-8000-0000000000a1'
\set PERS_D 'b3880000-0000-4000-8000-0000000000d0'
\set ADM_D  'b3880000-0000-4000-8000-0000000000d1'
\set PERS_G 'b3880000-0000-4000-8000-0000000000e0'
\set GESTOR 'b3880000-0000-4000-8000-0000000000e1'

BEGIN;

-- Ejecuta p_sql con ese inquilino, alcance e identidad y lo DESHACE siempre.
-- Devuelve 'aceptada:<filas>' o 'rechazada:<sqlstate>:<restricción>'.
CREATE FUNCTION pg_temp.intento(p_org uuid, p_alcance text, p_ident uuid, p_sql text) RETURNS text
LANGUAGE plpgsql AS $f$
DECLARE
  n   bigint;
  res text;
  est text;
  res_r text;
BEGIN
  PERFORM set_config('vt.organization_id', COALESCE(p_org::text, ''), true);
  PERFORM set_config('vt.alcance', COALESCE(p_alcance, ''), true);
  PERFORM set_config('vt.identity_id', COALESCE(p_ident::text, ''), true);
  BEGIN
    EXECUTE p_sql;
    GET DIAGNOSTICS n = ROW_COUNT;
    res := 'aceptada:' || n;
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = '__deshacer_388__';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM <> '__deshacer_388__' THEN
      GET STACKED DIAGNOSTICS est = RETURNED_SQLSTATE, res_r = CONSTRAINT_NAME;
      res := 'rechazada:' || est || ':' || COALESCE(res_r, '');
    END IF;
  END;
  PERFORM set_config('vt.organization_id', '', true);
  PERFORM set_config('vt.alcance', '', true);
  PERFORM set_config('vt.identity_id', '', true);
  RETURN res;
END
$f$;

CREATE FUNCTION pg_temp.espera(p_id text, p_que text, p_obtenido text, p_esperado text) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN p_obtenido = p_esperado
              THEN 'PASA  ' || p_id || ' (' || p_que || ')'
              ELSE 'FALLA ' || p_id || ' (' || p_que || ': se esperaba ' || p_esperado || ' y salió ' || COALESCE(p_obtenido, 'nada') || ')' END
$$;

-- ---------------------------------------------------------------------------
\echo '388-00 — la 0113 está aplicada'
SELECT CASE WHEN EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'organization'::regclass
                          AND tgname = 'organization_la_autoridad_la_escribe_la_plataforma' AND tgenabled = 'O')
            THEN 'PASA  388-00 (el disparador de la 0113 existe y está encendido)'
            ELSE 'FALLA 388-00 (no está el disparador de la 0113: la migración no está aplicada)' END AS resultado;

\echo '== Partida: un gobierno regional de Ñuble, una empresa del Biobío y una de Ñuble; una administradora habilitada, otra deshabilitada y una gestora sin plataforma =='
INSERT INTO organization (id, legal_name, kind, region) VALUES
  (:'GORE',  'Gobierno Regional de prueba (388)', 'estado',  'Ñuble'),
  (:'EMP_B', 'Empresa del Biobío (388)',          'empresa', 'Biobío'),
  (:'EMP_N', 'Empresa de Ñuble (388)',            'empresa', 'Ñuble');
INSERT INTO person (id, full_name) VALUES
  (:'PERS_A', 'Administradora de la suite 388'),
  (:'PERS_D', 'Administradora deshabilitada de la suite 388'),
  (:'PERS_G', 'Gestora de la suite 388');
UPDATE person SET deactivated_at = now() WHERE id = :'PERS_D';
INSERT INTO vt_identity (id, person_id) VALUES
  (:'ADMIN', :'PERS_A'), (:'ADM_D', :'PERS_D'), (:'GESTOR', :'PERS_G');
INSERT INTO platform_admin (vt_identity_id) VALUES (:'ADMIN'), (:'ADM_D');

-- ===========================================================================
-- R · lo que un inquilino NO escribe.
-- ===========================================================================
SET LOCAL ROLE vt_app_runtime;
\echo '388-R — ataques de un inquilino'
SELECT pg_temp.espera('388-R.A1', 'A1: el gobierno regional pone Ñuble a la empresa del Biobío',
  pg_temp.intento(:'GORE', '', :'GESTOR', format('UPDATE organization SET region = %L WHERE id = %L', 'Ñuble', :'EMP_B')),
  'rechazada:42501:organization_autoridad_solo_plataforma') AS resultado;
SELECT pg_temp.espera('388-R.A1b', 'A1 con el alcance observacion puesto',
  pg_temp.intento(:'GORE', 'observacion', :'GESTOR', format('UPDATE organization SET region = %L WHERE id = %L', 'Ñuble', :'EMP_B')),
  'rechazada:42501:organization_autoridad_solo_plataforma') AS resultado;
SELECT pg_temp.espera('388-R.A1c', 'A1 con espacios: « Ñuble » también es cambiar la región',
  pg_temp.intento(:'GORE', '', :'GESTOR', format('UPDATE organization SET region = %L WHERE id = %L', ' Ñuble ', :'EMP_N')),
  'rechazada:42501:organization_autoridad_solo_plataforma') AS resultado;
SELECT pg_temp.espera('388-R.A1d', 'A1 a NULL: borrar la región ajena',
  pg_temp.intento(:'GORE', '', :'GESTOR', format('UPDATE organization SET region = NULL WHERE id = %L', :'EMP_B')),
  'rechazada:42501:organization_autoridad_solo_plataforma') AS resultado;
SELECT pg_temp.espera('388-R.A2', 'A2: cambia el tipo de una organización ajena sin historia',
  pg_temp.intento(:'GORE', '', :'GESTOR', format('UPDATE organization SET kind = %L WHERE id = %L', 'universidad', :'EMP_B')),
  'rechazada:42501:organization_autoridad_solo_plataforma') AS resultado;
SELECT pg_temp.espera('388-R.propia-region', 'la empresa cambia SU propia región',
  pg_temp.intento(:'EMP_B', '', :'GESTOR', format('UPDATE organization SET region = %L WHERE id = %L', 'Ñuble', :'EMP_B')),
  'rechazada:42501:organization_autoridad_solo_plataforma') AS resultado;
SELECT pg_temp.espera('388-R.propio-tipo', 'el gobierno regional cambia SU propio tipo',
  pg_temp.intento(:'GORE', '', :'GESTOR', format('UPDATE organization SET kind = %L WHERE id = %L', 'operador', :'GORE')),
  'rechazada:42501:organization_autoridad_solo_plataforma') AS resultado;
SELECT pg_temp.espera('388-R.propio-nombre', 'la empresa cambia SU nombre legal',
  pg_temp.intento(:'EMP_B', '', :'GESTOR', format('UPDATE organization SET legal_name = %L WHERE id = %L', 'Otra razón social', :'EMP_B')),
  'rechazada:42501:organization_autoridad_solo_plataforma') AS resultado;
SELECT pg_temp.espera('388-R.propio-alta', 'la empresa retrofecha SU alta',
  pg_temp.intento(:'EMP_B', '', :'GESTOR', format('UPDATE organization SET created_at = %L WHERE id = %L', '2000-01-01', :'EMP_B')),
  'rechazada:42501:organization_autoridad_solo_plataforma') AS resultado;
SELECT pg_temp.espera('388-R.propio-id', 'la empresa cambia SU id',
  pg_temp.intento(:'EMP_B', '', :'GESTOR', format('UPDATE organization SET id = %L WHERE id = %L', 'b3880000-0000-4000-8000-0000000000ff', :'EMP_B')),
  'rechazada:42501:organization_autoridad_solo_plataforma') AS resultado;
SELECT pg_temp.espera('388-R.mezcla', 'la ficha propia CON la región dentro del mismo UPDATE',
  pg_temp.intento(:'EMP_B', '', :'GESTOR', format('UPDATE organization SET description = %L, region = %L WHERE id = %L', 'Hola', 'Ñuble', :'EMP_B')),
  'rechazada:42501:organization_autoridad_solo_plataforma') AS resultado;
SELECT pg_temp.espera('388-R.todas', 'sin WHERE: la región de todas',
  pg_temp.intento(:'GORE', '', :'GESTOR', format('UPDATE organization SET region = %L', 'Ñuble')),
  'rechazada:42501:organization_autoridad_solo_plataforma') AS resultado;
SELECT pg_temp.espera('388-R.suplanta', 'alcance plataforma declarado por quien no administra',
  pg_temp.intento(:'GORE', 'plataforma', :'GESTOR', format('UPDATE organization SET region = %L WHERE id = %L', 'Ñuble', :'EMP_B')),
  'rechazada:42501:organization_autoridad_solo_plataforma') AS resultado;
SELECT pg_temp.espera('388-R.sin-identidad', 'alcance plataforma sin identidad en la sesión',
  pg_temp.intento(NULL, 'plataforma', NULL, format('UPDATE organization SET region = %L WHERE id = %L', 'Ñuble', :'EMP_B')),
  'rechazada:42501:organization_autoridad_solo_plataforma') AS resultado;
SELECT pg_temp.espera('388-R.deshabilitada', 'alcance plataforma de una administradora con la persona deshabilitada',
  pg_temp.intento(NULL, 'plataforma', :'ADM_D', format('UPDATE organization SET region = %L WHERE id = %L', 'Ñuble', :'EMP_B')),
  'rechazada:42501:organization_autoridad_solo_plataforma') AS resultado;
SELECT pg_temp.espera('388-R.admin-sin-alcance', 'la administradora sin declarar el alcance de plataforma',
  pg_temp.intento(:'GORE', '', :'ADMIN', format('UPDATE organization SET region = %L WHERE id = %L', 'Ñuble', :'EMP_B')),
  'rechazada:42501:organization_autoridad_solo_plataforma') AS resultado;

\echo '388-Q — ataques del CONTRA (vuelta 2)'
SELECT pg_temp.espera('388-Q1', 'el inquilino cambia el ecosistema de su organización',
  pg_temp.intento(:'EMP_B', '', :'GESTOR', format(
    'UPDATE organization SET ecosystem_id = %L WHERE id = %L', 'b3880000-0000-4000-8000-0000000000ec', :'EMP_B')),
  'rechazada:42501:organization_autoridad_solo_plataforma') AS resultado;
SELECT pg_temp.espera('388-Q2', 'INSERT … ON CONFLICT DO UPDATE que reescribe la región de una ajena',
  pg_temp.intento(:'GORE', '', :'GESTOR', format(
    'INSERT INTO organization (id, legal_name, kind, region) VALUES (%L, %L, %L, %L) ON CONFLICT (id) DO UPDATE SET region = EXCLUDED.region',
    :'EMP_B', 'x', 'empresa', 'Ñuble')),
  'rechazada:42501:organization_autoridad_solo_plataforma') AS resultado;
SELECT pg_temp.espera('388-Q3', 'MERGE que reescribe la región de una ajena',
  pg_temp.intento(:'GORE', '', :'GESTOR', format(
    'MERGE INTO organization o USING (SELECT %L::uuid AS id) s ON o.id = s.id WHEN MATCHED THEN UPDATE SET region = %L',
    :'EMP_B', 'Ñuble')),
  'rechazada:42501:organization_autoridad_solo_plataforma') AS resultado;
SELECT pg_temp.espera('388-Q4', 'una vista temporal pg_roles con pg_temp delante no exime al inquilino',
  pg_temp.intento(:'GORE', '', :'GESTOR', format($q$
    CREATE TEMP VIEW pg_roles AS SELECT current_user::name AS rolname, true AS rolsuper;
    SET LOCAL search_path = pg_temp, pg_catalog, public;
    UPDATE organization SET region = %L WHERE id = %L$q$, 'Ñuble', :'EMP_B')),
  'rechazada:42501:organization_autoridad_solo_plataforma') AS resultado;
SELECT pg_temp.espera('388-Q4b', 'tablas temporales platform_admin, vt_identity y person con pg_temp delante no hacen plataforma a quien no lo es',
  pg_temp.intento(:'GORE', 'plataforma', :'GESTOR', format($q$
    CREATE TEMP TABLE platform_admin (vt_identity_id uuid);
    CREATE TEMP TABLE vt_identity (id uuid, person_id uuid);
    CREATE TEMP TABLE person (id uuid, deactivated_at timestamptz);
    INSERT INTO platform_admin VALUES (%L);
    INSERT INTO vt_identity VALUES (%L, %L);
    INSERT INTO person VALUES (%L, NULL);
    SET LOCAL search_path = pg_temp, pg_catalog, public;
    UPDATE organization SET region = %L WHERE id = %L$q$,
    :'GESTOR', :'GESTOR', :'PERS_G', :'PERS_G', 'Ñuble', :'EMP_B')),
  'rechazada:42501:organization_autoridad_solo_plataforma') AS resultado;
RESET ROLE;
-- Q5: un rol que NO es la aplicación, ni propietario, ni superusuario, con UPDATE.
-- La regla es «sólo propietario y superusuario»; no «todo el que no sea runtime».
CREATE ROLE qa388_tercero NOLOGIN;
GRANT SELECT, UPDATE ON organization TO qa388_tercero;
SET LOCAL ROLE qa388_tercero;
SELECT pg_temp.espera('388-Q5', 'un rol ajeno a la aplicación, sin ser propietario ni superusuario, no cambia la región',
  pg_temp.intento(NULL, '', NULL, format('UPDATE organization SET region = %L WHERE id = %L', 'Ñuble', :'EMP_B')),
  'rechazada:42501:organization_autoridad_solo_plataforma') AS resultado;
RESET ROLE;
SET LOCAL ROLE vt_app_runtime;

-- ===========================================================================
-- A · lo que sigue pasando.
-- ===========================================================================
\echo '388-A — la ficha propia y la administración'
SELECT pg_temp.espera('388-A.ficha', 'la ficha propia: abreviatura, correo, sitio, descripción, comuna y updated_at',
  pg_temp.intento(:'EMP_B', '', :'GESTOR', format(
    'UPDATE organization SET abbreviation = %L, email = %L, website = %L, description = %L, comuna_cut = (SELECT min(cut) FROM comuna), updated_at = now() WHERE id = %L',
    'EB', 'contacto@empresa.invalid', 'empresa.invalid', 'Lo que hacemos', :'EMP_B')),
  'aceptada:1') AS resultado;
SELECT pg_temp.espera('388-A.ficha-borra', 'la ficha propia borra sus campos opcionales',
  pg_temp.intento(:'EMP_B', '', :'GESTOR', format(
    'UPDATE organization SET abbreviation = NULL, email = NULL, website = NULL, description = NULL, comuna_cut = NULL WHERE id = %L', :'EMP_B')),
  'aceptada:1') AS resultado;
SELECT pg_temp.espera('388-A.mismo-valor', 'escribir la misma región y el mismo tipo no es cambiarlos',
  pg_temp.intento(:'EMP_B', '', :'GESTOR', format('UPDATE organization SET region = region, kind = kind, legal_name = legal_name WHERE id = %L', :'EMP_B')),
  'aceptada:1') AS resultado;
SELECT pg_temp.espera('388-A.plataforma-region', 'la administración, con el alcance verificado, cambia la región de una ajena',
  pg_temp.intento(NULL, 'plataforma', :'ADMIN', format('UPDATE organization SET region = %L WHERE id = %L', 'Ñuble', :'EMP_B')),
  'aceptada:1') AS resultado;
SELECT pg_temp.espera('388-A.plataforma-tipo-nombre', 'la administración cambia el tipo y el nombre legal de una organización sin historia',
  pg_temp.intento(NULL, 'plataforma', :'ADMIN', format('UPDATE organization SET kind = %L, legal_name = %L WHERE id = %L', 'universidad', 'Nombre corregido (388)', :'EMP_B')),
  'aceptada:1') AS resultado;
SELECT pg_temp.espera('388-A.plataforma-con-inquilino', 'la administración con un inquilino puesto también',
  pg_temp.intento(:'GORE', 'plataforma', :'ADMIN', format('UPDATE organization SET region = %L WHERE id = %L', 'Biobío', :'EMP_N')),
  'aceptada:1') AS resultado;
RESET ROLE;

SET LOCAL ROLE vt_migrator;
SELECT pg_temp.espera('388-A.migrador', 'el propietario (vt_migrator) cambia la región: límite escrito, es operación',
  pg_temp.intento(NULL, '', NULL, format('UPDATE organization SET region = %L WHERE id = %L', 'Ñuble', :'EMP_B')),
  'aceptada:1') AS resultado;
RESET ROLE;
SELECT pg_temp.espera('388-A.superusuario', 'el superusuario cambia la región: límite escrito, es operación',
  pg_temp.intento(NULL, '', NULL, format('UPDATE organization SET region = %L WHERE id = %L', 'Ñuble', :'EMP_B')),
  'aceptada:1') AS resultado;

-- ===========================================================================
-- M · control de mutación: sin la 0113, la suite ve el hueco.
-- ===========================================================================
\echo '388-M — con el disparador apagado, A1 se acepta'
ALTER TABLE organization DISABLE TRIGGER organization_la_autoridad_la_escribe_la_plataforma;
SET LOCAL ROLE vt_app_runtime;
SELECT pg_temp.espera('388-M', 'CONTROL: sin el disparador, A1 se acepta (la suite distingue con y sin la 0113)',
  pg_temp.intento(:'GORE', '', :'GESTOR', format('UPDATE organization SET region = %L WHERE id = %L', 'Ñuble', :'EMP_B')),
  'aceptada:1') AS resultado;
RESET ROLE;
ALTER TABLE organization ENABLE TRIGGER organization_la_autoridad_la_escribe_la_plataforma;

-- ===========================================================================
-- L · lo que no se rompe.
-- ===========================================================================
SELECT CASE WHEN
    (SELECT region FROM organization WHERE id = :'EMP_B') = 'Biobío'
    AND (SELECT kind FROM organization WHERE id = :'EMP_B') = 'empresa'
    AND (SELECT legal_name FROM organization WHERE id = :'EMP_B') = 'Empresa del Biobío (388)'
    AND (SELECT region FROM organization WHERE id = :'EMP_N') = 'Ñuble'
    AND (SELECT kind FROM organization WHERE id = :'GORE') = 'estado'
    AND (SELECT count(*) FROM pg_trigger WHERE tgname = 'organization_la_autoridad_la_escribe_la_plataforma' AND tgenabled = 'O') = 1
  THEN 'PASA  388-L (los intentos se deshicieron y el disparador quedó encendido)'
  ELSE 'FALLA 388-L (quedó algo de un intento, o el disparador apagado)' END AS resultado;

ROLLBACK;
