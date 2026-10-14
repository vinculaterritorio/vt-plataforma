-- #342 paso C y un criterio de #346 — la administración de la plataforma sólo
-- se otorga por su función, y nunca más por reclamo (migración 0087).
--
-- El hallazgo (revisión de QA de #346, 08-10-2026): la 0009 daba a
-- `vt_app_runtime` INSERT y DELETE sobre `platform_admin`, sin RLS. La garantía
-- era «un solo sitio del código inserta»; QA escondió un INSERT como efecto
-- lateral de `GET /contexts`, entregó el puesto y dejó en verde todas las
-- pruebas. Y la base seguía aceptando `origen = 'reclamo'`, la vía que #346
-- retiró del producto.
--
-- Aquí se ataca la base directamente, como el rol de la aplicación y sin pasar
-- por ella, que es exactamente la situación «alguien escribió ese INSERT»:
--
--   · el runtime no inserta, no borra y no vacía `platform_admin`;
--   · no crea un otorgamiento pendiente ni REABRE uno ya consumido (sin eso la
--     función se rodearía: bastaría revivir un pendiente viejo);
--   · la función no da nada sin un pendiente vivo, sin correo verificado o a
--     una cuenta deshabilitada, y ninguno de esos intentos consume el pendiente;
--   · con un pendiente vivo que registró operación da la capacidad UNA vez, con
--     quién lo registró, su vía y su evento;
--   · un reclamo NUEVO no entra, lo escriba el runtime o el dueño de la tabla,
--     ni como INSERT ni como UPDATE;
--   · una fila reclamada antes de #346 se sigue leyendo, se corrige y se retira;
--   · el runtime no puede apagar el disparador ni cambiar la función.
--
-- Datos del seed de desarrollo: identidades …031 (María), …032 (Rodrigo) y
-- …033 (Carla). La persona deshabilitada es propia de la suite.
-- Para el juez de la puerta (#361): los casos que esta suite da hoy, como mínimo.
-- juez: al menos 24 PASA
\set ON_ERROR_STOP off
BEGIN;

-- Preparación, como superusuario. Quién administra la plataforma se decide
-- aquí, no se hereda de la base: nadie, salvo Carla, que ya estaba sentada.
DELETE FROM platform_admin;
INSERT INTO platform_admin (vt_identity_id) VALUES ('00000000-0000-4000-8000-000000000033');

-- Lo que hace operación con el rol migrador: registrar otorgamientos.
INSERT INTO platform_admin_pendiente (email, registrada_por)
VALUES ('t342-vivo@vt.invalid', '00000000-0000-4000-8000-000000000033');
INSERT INTO platform_admin_pendiente (email) VALUES ('t342-ya-administra@vt.invalid');
INSERT INTO platform_admin_pendiente (email) VALUES ('t342-deshabilitada@vt.invalid');
-- Uno ya CONSUMIDO, hace tiempo, por Carla.
INSERT INTO platform_admin_pendiente (email, concedida_a, concedida_en)
VALUES ('t342-consumido@vt.invalid', '00000000-0000-4000-8000-000000000033', now() - interval '30 days');

-- Una cuenta deshabilitada.
INSERT INTO person (id, full_name, deactivated_at)
VALUES ('34200000-0000-4000-8000-0000000000a1', 'Prueba 342 deshabilitada', now());
INSERT INTO vt_identity (id, person_id)
VALUES ('34200000-0000-4000-8000-0000000000b1', '34200000-0000-4000-8000-0000000000a1');

SET LOCAL ROLE vt_app_runtime;

-- ─────────────────────────────────────── el runtime ya no escribe la tabla

\echo '=== (1) DEBE FALLAR: el runtime no inserta en platform_admin (el INSERT que QA escondió en una ruta) ==='
SAVEPOINT a;
INSERT INTO platform_admin (vt_identity_id) VALUES ('00000000-0000-4000-8000-000000000032');
ROLLBACK TO a;

\echo '=== (2) DEBE FALLAR: tampoco diciendo que viene de un pendiente ==='
SAVEPOINT b;
INSERT INTO platform_admin (vt_identity_id, granted_by, origen)
VALUES ('00000000-0000-4000-8000-000000000032', '00000000-0000-4000-8000-000000000033', 'pendiente');
ROLLBACK TO b;

\echo '=== (3) DEBE FALLAR: el runtime no le quita la plataforma a quien la tiene ==='
SAVEPOINT c;
DELETE FROM platform_admin WHERE vt_identity_id = '00000000-0000-4000-8000-000000000033';
ROLLBACK TO c;

\echo '=== (4) DEBE FALLAR: ni vacía la tabla ==='
SAVEPOINT d;
TRUNCATE platform_admin;
ROLLBACK TO d;

\echo '=== (5) DEBE FALLAR: el runtime no REABRE un otorgamiento ya consumido para dárselo a otro ==='
SAVEPOINT e;
UPDATE platform_admin_pendiente
   SET concedida_a = NULL, concedida_en = NULL
 WHERE email = 't342-consumido@vt.invalid';
ROLLBACK TO e;

\echo '=== (6) DEBE FALLAR: ni marca como consumido uno vivo, que sería tirarlo sin concederlo ==='
SAVEPOINT f;
UPDATE platform_admin_pendiente
   SET concedida_a = '00000000-0000-4000-8000-000000000032', concedida_en = now()
 WHERE email = 't342-vivo@vt.invalid';
ROLLBACK TO f;

\echo '=== (7) DEBE PASAR: leer sí: quién administra y qué otorgamientos hay ==='
DO $$
DECLARE
  administran int;
  vivos       int;
BEGIN
  SELECT count(*) INTO administran FROM platform_admin;
  SELECT count(*) INTO vivos FROM platform_admin_pendiente
   WHERE email LIKE 't342-%' AND concedida_a IS NULL;
  IF administran <> 1 OR vivos <> 3 THEN
    RAISE EXCEPTION 'esperaba leer 1 administradora y 3 otorgamientos vivos; leo % y %', administran, vivos;
  END IF;
END $$;

-- ───────────────────────────────────────────────────── la función, por dentro

\echo '=== (8) DEBE PASAR: sin pendiente, sin verificación o a una cuenta deshabilitada, la función no da nada y no consume nada ==='
DO $$
DECLARE
  administran int;
  vivos       int;
  eventos     int;
BEGIN
  -- Sin otorgamiento para ese correo.
  IF vt_conceder_plataforma_pendiente('00000000-0000-4000-8000-000000000032', 't342-nadie@vt.invalid', true) THEN
    RAISE EXCEPTION 'concedió sin otorgamiento pendiente';
  END IF;
  -- Con otorgamiento vivo, sin verificar: false y NULL fallan cerrado.
  IF vt_conceder_plataforma_pendiente('00000000-0000-4000-8000-000000000032', 't342-vivo@vt.invalid', false) THEN
    RAISE EXCEPTION 'concedió con el correo sin verificar';
  END IF;
  IF vt_conceder_plataforma_pendiente('00000000-0000-4000-8000-000000000032', 't342-vivo@vt.invalid', NULL) THEN
    RAISE EXCEPTION 'concedió con la verificación en NULL';
  END IF;
  -- Sin correo, sin identidad.
  IF vt_conceder_plataforma_pendiente('00000000-0000-4000-8000-000000000032', NULL, true)
  OR vt_conceder_plataforma_pendiente('00000000-0000-4000-8000-000000000032', '   ', true)
  OR vt_conceder_plataforma_pendiente(NULL, 't342-vivo@vt.invalid', true) THEN
    RAISE EXCEPTION 'concedió sin correo o sin identidad';
  END IF;
  -- Un otorgamiento ya consumido no vale para otra identidad.
  IF vt_conceder_plataforma_pendiente('00000000-0000-4000-8000-000000000032', 't342-consumido@vt.invalid', true) THEN
    RAISE EXCEPTION 'concedió con un otorgamiento ya consumido';
  END IF;
  -- Una cuenta deshabilitada, con su otorgamiento vivo y verificado.
  IF vt_conceder_plataforma_pendiente('34200000-0000-4000-8000-0000000000b1', 't342-deshabilitada@vt.invalid', true) THEN
    RAISE EXCEPTION 'concedió a una cuenta deshabilitada';
  END IF;
  -- Una identidad que no existe.
  IF vt_conceder_plataforma_pendiente('34200000-0000-4000-8000-0000000000ff', 't342-vivo@vt.invalid', true) THEN
    RAISE EXCEPTION 'concedió a una identidad que no existe';
  END IF;

  SELECT count(*) INTO administran FROM platform_admin;
  SELECT count(*) INTO vivos FROM platform_admin_pendiente
   WHERE email LIKE 't342-%' AND concedida_a IS NULL;
  SELECT count(*) INTO eventos FROM auth_event
   WHERE event_type = 'PlatformAdminGranted'
     AND vt_identity_id IN ('00000000-0000-4000-8000-000000000032', '34200000-0000-4000-8000-0000000000b1');
  IF administran <> 1 OR vivos <> 3 OR eventos <> 0 THEN
    RAISE EXCEPTION 'un intento sin efecto dejó algo: % administran, % otorgamientos vivos, % eventos', administran, vivos, eventos;
  END IF;
END $$;

\echo '=== (9) DEBE PASAR: con un otorgamiento vivo y verificado concede UNA vez, con quién lo registró, su vía y su evento ==='
DO $$
DECLARE
  fila    record;
  eventos int;
BEGIN
  -- El correo llega como lo manda el proveedor: se compara recortado y en minúsculas.
  IF NOT vt_conceder_plataforma_pendiente('00000000-0000-4000-8000-000000000032', '  T342-Vivo@VT.invalid ', true) THEN
    RAISE EXCEPTION 'no concedió con un otorgamiento vivo y el correo verificado';
  END IF;
  SELECT pa.granted_by, pa.origen INTO fila FROM platform_admin pa
   WHERE pa.vt_identity_id = '00000000-0000-4000-8000-000000000032';
  IF NOT FOUND
     OR fila.granted_by IS DISTINCT FROM '00000000-0000-4000-8000-000000000033'::uuid
     OR fila.origen IS DISTINCT FROM 'pendiente' THEN
    RAISE EXCEPTION 'la fila no quedó con quién la registró y origen pendiente';
  END IF;
  SELECT count(*) INTO eventos FROM auth_event
   WHERE event_type = 'PlatformAdminGranted'
     AND vt_identity_id = '00000000-0000-4000-8000-000000000032'
     AND actor_identity = '00000000-0000-4000-8000-000000000033'
     AND outcome_code = 'VT_PLATFORM_GRANT_PENDIENTE';
  IF eventos <> 1 THEN
    RAISE EXCEPTION 'esperaba 1 evento PlatformAdminGranted con su actor; hay %', eventos;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM platform_admin_pendiente
                  WHERE email = 't342-vivo@vt.invalid'
                    AND concedida_a = '00000000-0000-4000-8000-000000000032'
                    AND concedida_en IS NOT NULL
                    AND registrada_por = '00000000-0000-4000-8000-000000000033') THEN
    RAISE EXCEPTION 'el otorgamiento no quedó consumido, o perdió quién lo registró';
  END IF;
  -- Una vez: ni para la misma identidad ni para otra.
  IF vt_conceder_plataforma_pendiente('00000000-0000-4000-8000-000000000032', 't342-vivo@vt.invalid', true)
  OR vt_conceder_plataforma_pendiente('00000000-0000-4000-8000-000000000031', 't342-vivo@vt.invalid', true) THEN
    RAISE EXCEPTION 'el mismo otorgamiento se concedió dos veces';
  END IF;
  SELECT count(*) INTO eventos FROM auth_event
   WHERE event_type = 'PlatformAdminGranted'
     AND vt_identity_id IN ('00000000-0000-4000-8000-000000000031', '00000000-0000-4000-8000-000000000032');
  IF eventos <> 1 THEN
    RAISE EXCEPTION 'repetir la llamada dejó más eventos: %', eventos;
  END IF;
END $$;

\echo '=== (10) DEBE PASAR: quien YA administra consume su otorgamiento sin fila nueva ni evento, y conserva quién se la dio ==='
DO $$
DECLARE
  eventos int;
BEGIN
  IF NOT vt_conceder_plataforma_pendiente('00000000-0000-4000-8000-000000000033', 't342-ya-administra@vt.invalid', true) THEN
    RAISE EXCEPTION 'no consumió el otorgamiento de quien ya administra';
  END IF;
  -- Carla estaba sentada sin vía (granted_by y origen NULL): así sigue.
  IF NOT EXISTS (SELECT 1 FROM platform_admin
                  WHERE vt_identity_id = '00000000-0000-4000-8000-000000000033'
                    AND granted_by IS NULL AND origen IS NULL) THEN
    RAISE EXCEPTION 'se reescribió la fila de quien ya administraba';
  END IF;
  SELECT count(*) INTO eventos FROM auth_event
   WHERE event_type = 'PlatformAdminGranted' AND vt_identity_id = '00000000-0000-4000-8000-000000000033';
  IF eventos <> 0 THEN
    RAISE EXCEPTION 'se dejó evento de un otorgamiento que no otorgó nada';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM platform_admin_pendiente
                  WHERE email = 't342-ya-administra@vt.invalid'
                    AND concedida_a = '00000000-0000-4000-8000-000000000033') THEN
    RAISE EXCEPTION 'el otorgamiento de quien ya administra no quedó consumido';
  END IF;
END $$;

-- ───────────────────────────────────────── el runtime no desarma la barrera

\echo '=== (11) DEBE FALLAR: el runtime no apaga el disparador del reclamo ==='
SAVEPOINT g;
ALTER TABLE platform_admin DISABLE TRIGGER platform_admin_sin_reclamo_nuevo;
ROLLBACK TO g;

\echo '=== (12) DEBE FALLAR: ni reescribe la función que concede ==='
SAVEPOINT h;
CREATE OR REPLACE FUNCTION vt_conceder_plataforma_pendiente(p_identidad uuid, p_correo text, p_correo_verificado boolean)
RETURNS boolean LANGUAGE sql AS $f$ SELECT true $f$;
ROLLBACK TO h;

\echo '=== (13) DEBE PASAR: y si intenta devolverse el permiso, no lo consigue ==='
-- Un GRANT de quien no es dueño ni tiene opción de concesión no siempre es un
-- ERROR: PostgreSQL puede contestar sólo con un aviso («no privileges were
-- granted»). Así que no se juzga por si protesta, sino por lo que queda.
SAVEPOINT i;
DO $$
BEGIN
  BEGIN
    EXECUTE 'GRANT INSERT, DELETE ON public.platform_admin TO vt_app_runtime';
    EXECUTE 'GRANT UPDATE (concedida_a, concedida_en) ON public.platform_admin_pendiente TO vt_app_runtime';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
  IF has_table_privilege('vt_app_runtime', 'public.platform_admin', 'INSERT')
  OR has_table_privilege('vt_app_runtime', 'public.platform_admin', 'DELETE')
  OR has_column_privilege('vt_app_runtime', 'public.platform_admin_pendiente', 'concedida_a', 'UPDATE') THEN
    RAISE EXCEPTION 'el runtime se devolvió a sí mismo el permiso de escribir';
  END IF;
END $$;
ROLLBACK TO i;

\echo '=== (14) DEBE PASAR: la función es del migrador, SECURITY DEFINER, con search_path fijo, y PUBLIC no la ejecuta ==='
DO $$
DECLARE
  f record;
BEGIN
  SELECT pg_get_userbyid(p.proowner) AS dueno, p.prosecdef, p.proconfig,
         r.rolsuper, r.rolbypassrls,
         EXISTS (SELECT 1 FROM aclexplode(p.proacl) a WHERE a.grantee = 0) AS publico
    INTO f
    FROM pg_proc p JOIN pg_roles r ON r.oid = p.proowner
   WHERE p.oid = 'public.vt_conceder_plataforma_pendiente(uuid, text, boolean)'::regprocedure;
  IF f.dueno <> 'vt_migrator' OR NOT f.prosecdef OR f.rolsuper OR f.rolbypassrls OR f.publico
     OR NOT (f.proconfig @> ARRAY['search_path=pg_catalog, public, pg_temp']) THEN
    RAISE EXCEPTION 'la función no es como dice la 0087: dueño %, secdef %, super %, bypassrls %, público %, config %',
      f.dueno, f.prosecdef, f.rolsuper, f.rolbypassrls, f.publico, f.proconfig;
  END IF;
END $$;

-- ───────────────────────────────────────────────── ningún reclamo NUEVO

\echo '=== (15) DEBE FALLAR: el runtime no inserta un reclamo (ni llega al disparador: no tiene permiso) ==='
SAVEPOINT j;
INSERT INTO platform_admin (vt_identity_id, granted_by, origen)
VALUES ('00000000-0000-4000-8000-000000000031', '00000000-0000-4000-8000-000000000031', 'reclamo');
ROLLBACK TO j;

-- Con el rol que SÍ puede insertar, para que lo que rechace sea el disparador.
SET LOCAL ROLE vt_migrator;

\echo '=== (16) DEBE FALLAR: el dueño de la tabla tampoco inserta un reclamo, ni a nombre propio ==='
SAVEPOINT k;
INSERT INTO platform_admin (vt_identity_id, granted_by, origen)
VALUES ('00000000-0000-4000-8000-000000000031', '00000000-0000-4000-8000-000000000031', 'reclamo');
ROLLBACK TO k;

\echo '=== (17) DEBE FALLAR: ni convierte en reclamo una fila que ya existe ==='
SAVEPOINT l;
UPDATE platform_admin
   SET origen = 'reclamo', granted_by = vt_identity_id
 WHERE vt_identity_id = '00000000-0000-4000-8000-000000000033';
ROLLBACK TO l;

\echo '=== (18) DEBE PASAR: el mismo dueño sí inserta cuando no es un reclamo: lo rechazado arriba fue la regla, no otra cosa ==='
SAVEPOINT m;
INSERT INTO platform_admin (vt_identity_id) VALUES ('00000000-0000-4000-8000-000000000031');
UPDATE platform_admin SET origen = 'pendiente' WHERE vt_identity_id = '00000000-0000-4000-8000-000000000031';
ROLLBACK TO m;

-- ─────────────────────────────── una fila reclamada ANTES de #346 sigue valiendo
-- Se planta como la plantaría la historia: con el disparador apagado, por el
-- dueño de la tabla, dentro de esta transacción (que se deshace al final). Es
-- lo que hace `pruebas/reclamo-anterior.ts` en la suite del API.
RESET ROLE;
ALTER TABLE platform_admin DISABLE TRIGGER platform_admin_sin_reclamo_nuevo;
INSERT INTO platform_admin (vt_identity_id, granted_at, granted_by, origen)
VALUES ('00000000-0000-4000-8000-000000000031', now() - interval '40 days',
        '00000000-0000-4000-8000-000000000031', 'reclamo');
ALTER TABLE platform_admin ENABLE TRIGGER platform_admin_sin_reclamo_nuevo;

SET LOCAL ROLE vt_app_runtime;

\echo '=== (19) DEBE PASAR: la fila reclamada se LEE con el rol de la aplicación, y administra ==='
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM platform_admin pa
                   JOIN vt_identity vi ON vi.id = pa.vt_identity_id
                   JOIN person p ON p.id = vi.person_id
                  WHERE pa.vt_identity_id = '00000000-0000-4000-8000-000000000031'
                    AND pa.origen = 'reclamo' AND p.deactivated_at IS NULL) THEN
    RAISE EXCEPTION 'el runtime no ve la fila reclamada anterior';
  END IF;
  -- Y la base la reconoce como autoridad de plataforma (0075), como a cualquiera.
  PERFORM set_config('vt.alcance', 'plataforma', true);
  PERFORM set_config('vt.identity_id', '00000000-0000-4000-8000-000000000031', true);
  IF NOT vt_alcance_de_plataforma() THEN
    RAISE EXCEPTION 'vt_alcance_de_plataforma() no reconoce a quien reclamó antes de #346';
  END IF;
  PERFORM set_config('vt.alcance', '', true);
  PERFORM set_config('vt.identity_id', '', true);
END $$;

SET LOCAL ROLE vt_migrator;

\echo '=== (20) DEBE PASAR: se le puede corregir otra columna, y también el origen ==='
SAVEPOINT n;
UPDATE platform_admin SET granted_at = now() WHERE vt_identity_id = '00000000-0000-4000-8000-000000000031';
UPDATE platform_admin SET origen = 'pendiente' WHERE vt_identity_id = '00000000-0000-4000-8000-000000000031';
ROLLBACK TO n;

\echo '=== (21) DEBE FALLAR: pero no mudarla a otra identidad, que sería darle un reclamo a otra persona ==='
SAVEPOINT o;
UPDATE platform_admin
   SET vt_identity_id = '00000000-0000-4000-8000-000000000032',
       granted_by = '00000000-0000-4000-8000-000000000032'
 WHERE vt_identity_id = '00000000-0000-4000-8000-000000000031';
ROLLBACK TO o;

\echo '=== (22) DEBE FALLAR: ni ponerla a nombre de otro: un reclamo es propio (0076) ==='
SAVEPOINT p;
UPDATE platform_admin
   SET granted_by = '00000000-0000-4000-8000-000000000033'
 WHERE vt_identity_id = '00000000-0000-4000-8000-000000000031';
ROLLBACK TO p;

\echo '=== (23) DEBE PASAR: y se RETIRA: revocar sigue siendo borrar su fila, con el rol migrador ==='
DO $$
DECLARE
  n int;
BEGIN
  DELETE FROM platform_admin WHERE vt_identity_id = '00000000-0000-4000-8000-000000000031';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN
    RAISE EXCEPTION 'retirar la fila reclamada borró % filas', n;
  END IF;
  IF EXISTS (SELECT 1 FROM platform_admin WHERE origen = 'reclamo') THEN
    RAISE EXCEPTION 'quedó alguna fila reclamada';
  END IF;
END $$;

\echo '=== (24) DEBE PASAR: al terminar, el disparador sigue instalado y encendido ==='
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger
                  WHERE tgrelid = 'public.platform_admin'::regclass
                    AND tgname = 'platform_admin_sin_reclamo_nuevo'
                    AND tgenabled = 'O' AND NOT tgisinternal) THEN
    RAISE EXCEPTION 'el disparador del reclamo no está encendido';
  END IF;
END $$;

ROLLBACK;
