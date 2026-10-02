-- #295, H-295-01 — quién otorgó la capacidad de plataforma (migración 0076).
--
-- Decisión del dueño (01-10-2026): otorgar la capacidad de plataforma deja
-- registrado QUIÉN la otorgó y un evento. Aquí se ataca la base directamente,
-- sin pasar por la aplicación, para medir lo que la 0076 promete:
--
--   · el runtime sigue sin poder CREAR otorgamientos (0052) y no puede
--     reescribir quién los registró ni quién otorgó;
--   · el camino del ingreso —las sentencias de `concederPlataformaPendiente`
--     en apps/api/src/db/platform-admin.repository.ts— entra con su actor y su
--     evento, y el del reclamo también;
--   · el catálogo de vías está cerrado, un reclamo no puede ir a nombre de otro
--     y la columna de actor de `auth_event` no sirve para otros tipos;
--   · una fila como las de antes (sin las columnas nuevas) sigue entrando.
--
-- Datos del seed de desarrollo: identidades …031, …032 y …033.
\set ON_ERROR_STOP off
BEGIN;

-- Lo que hace operación con el rol migrador: dejar el pendiente con su actor.
INSERT INTO platform_admin_pendiente (email, registrada_por)
VALUES ('t295-con-actor@vt.invalid', '00000000-0000-4000-8000-000000000031');
-- Y uno como los anteriores a la 0076: sólo el correo.
INSERT INTO platform_admin_pendiente (email) VALUES ('t295-historico@vt.invalid');

SET LOCAL ROLE vt_app_runtime;

\echo '=== (1) DEBE FALLAR: el runtime no crea otorgamientos, tampoco diciendo quién ==='
SAVEPOINT a;
INSERT INTO platform_admin_pendiente (email, registrada_por)
VALUES ('t295-runtime@vt.invalid', '00000000-0000-4000-8000-000000000031');
ROLLBACK TO a;

\echo '=== (2) DEBE FALLAR: el runtime no reescribe quién registró un pendiente ==='
SAVEPOINT b;
UPDATE platform_admin_pendiente
   SET registrada_por = '00000000-0000-4000-8000-000000000033'
 WHERE email = 't295-con-actor@vt.invalid';
ROLLBACK TO b;

\echo '=== (3) DEBE PASAR: el ingreso consume el pendiente, con su actor y su evento ==='
SELECT registrada_por FROM platform_admin_pendiente
 WHERE email = 't295-con-actor@vt.invalid' AND concedida_a IS NULL
 FOR UPDATE;
INSERT INTO platform_admin (vt_identity_id, granted_by, origen)
VALUES ('00000000-0000-4000-8000-000000000032',
        '00000000-0000-4000-8000-000000000031', 'pendiente');
INSERT INTO auth_event (event_type, vt_identity_id, actor_identity, outcome_code)
VALUES ('PlatformAdminGranted', '00000000-0000-4000-8000-000000000032',
        '00000000-0000-4000-8000-000000000031', 'VT_PLATFORM_GRANT_PENDIENTE');
UPDATE platform_admin_pendiente
   SET concedida_a = '00000000-0000-4000-8000-000000000032', concedida_en = now()
 WHERE email = 't295-con-actor@vt.invalid';

\echo '=== (4) DEBE PASAR: un pendiente sin actor concede igual, con granted_by NULL y evento ==='
INSERT INTO platform_admin (vt_identity_id, granted_by, origen)
VALUES ('00000000-0000-4000-8000-000000000033', NULL, 'pendiente');
INSERT INTO auth_event (event_type, vt_identity_id, actor_identity, outcome_code)
VALUES ('PlatformAdminGranted', '00000000-0000-4000-8000-000000000033',
        NULL, 'VT_PLATFORM_GRANT_PENDIENTE');
UPDATE platform_admin_pendiente
   SET concedida_a = '00000000-0000-4000-8000-000000000033', concedida_en = now()
 WHERE email = 't295-historico@vt.invalid';

\echo '=== (5) DEBE PASAR: queda quién otorgó cada una, y un evento por otorgamiento ==='
DO $$
DECLARE
  con_actor int;
  sin_actor int;
  eventos   int;
BEGIN
  SELECT count(*) FILTER (WHERE granted_by = '00000000-0000-4000-8000-000000000031'),
         count(*) FILTER (WHERE granted_by IS NULL AND origen = 'pendiente')
    INTO con_actor, sin_actor
    FROM platform_admin
   WHERE vt_identity_id IN ('00000000-0000-4000-8000-000000000032',
                            '00000000-0000-4000-8000-000000000033');
  SELECT count(*) INTO eventos FROM auth_event
   WHERE event_type = 'PlatformAdminGranted'
     AND vt_identity_id IN ('00000000-0000-4000-8000-000000000032',
                            '00000000-0000-4000-8000-000000000033');
  IF con_actor <> 1 OR sin_actor <> 1 OR eventos <> 2 THEN
    RAISE EXCEPTION 'esperaba 1 con actor, 1 sin actor y 2 eventos; hay %, % y %',
      con_actor, sin_actor, eventos;
  END IF;
END $$;

\echo '=== (6) DEBE FALLAR: el runtime no reescribe quién otorgó una capacidad ==='
SAVEPOINT c;
UPDATE platform_admin
   SET granted_by = '00000000-0000-4000-8000-000000000032'
 WHERE vt_identity_id = '00000000-0000-4000-8000-000000000032';
ROLLBACK TO c;

\echo '=== (7) DEBE FALLAR: el evento del otorgamiento no se borra (bitácora de sólo añadir) ==='
SAVEPOINT d;
DELETE FROM auth_event
 WHERE event_type = 'PlatformAdminGranted'
   AND vt_identity_id = '00000000-0000-4000-8000-000000000032';
ROLLBACK TO d;

\echo '=== (8) DEBE FALLAR: una vía fuera del catálogo ==='
SAVEPOINT e;
INSERT INTO platform_admin (vt_identity_id, origen)
VALUES ('00000000-0000-4000-8000-000000000031', 'a-mano');
ROLLBACK TO e;

\echo '=== (9) DEBE FALLAR: un reclamo a nombre de otra identidad ==='
SAVEPOINT f;
INSERT INTO platform_admin (vt_identity_id, granted_by, origen)
VALUES ('00000000-0000-4000-8000-000000000031',
        '00000000-0000-4000-8000-000000000032', 'reclamo');
ROLLBACK TO f;

\echo '=== (10) DEBE FALLAR: decir quién otorgó sin decir por qué vía ==='
SAVEPOINT g;
INSERT INTO platform_admin (vt_identity_id, granted_by)
VALUES ('00000000-0000-4000-8000-000000000031',
        '00000000-0000-4000-8000-000000000032');
ROLLBACK TO g;

\echo '=== (11) DEBE FALLAR: el actor del evento no es un cajón para otros tipos ==='
SAVEPOINT h;
INSERT INTO auth_event (event_type, vt_identity_id, actor_identity)
VALUES ('LoginSucceeded', '00000000-0000-4000-8000-000000000031',
        '00000000-0000-4000-8000-000000000032');
ROLLBACK TO h;

\echo '=== (12) DEBE PASAR: el reclamo del primer administrador, a su propio nombre ==='
SAVEPOINT i;
DELETE FROM platform_admin;
INSERT INTO platform_admin (vt_identity_id, granted_by, origen)
SELECT '00000000-0000-4000-8000-000000000031'::uuid,
       '00000000-0000-4000-8000-000000000031'::uuid, 'reclamo'
 WHERE NOT EXISTS (SELECT 1 FROM platform_admin);
INSERT INTO auth_event (event_type, vt_identity_id, actor_identity, outcome_code)
VALUES ('PlatformAdminGranted', '00000000-0000-4000-8000-000000000031',
        '00000000-0000-4000-8000-000000000031', 'VT_PLATFORM_GRANT_RECLAMO');
ROLLBACK TO i;

\echo '=== (13) DEBE PASAR: una fila como las de antes de la 0076 sigue entrando ==='
-- El API anterior a la 0076 inserta sólo la identidad: desplegar la migración
-- primero no puede romperle el ingreso.
INSERT INTO platform_admin (vt_identity_id)
VALUES ('00000000-0000-4000-8000-000000000031');
INSERT INTO auth_event (event_type, vt_identity_id, outcome_code)
VALUES ('PlatformGrantNotApplied', '00000000-0000-4000-8000-000000000031',
        'VT_PLATFORM_GRANT_NOT_APPLIED');

ROLLBACK;
