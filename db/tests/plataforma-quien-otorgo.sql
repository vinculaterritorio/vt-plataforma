-- #295, H-295-01 — quién otorgó la capacidad de plataforma (migración 0076),
-- medido sobre el camino que deja la 0087 (#342).
--
-- Decisión del dueño (01-10-2026): otorgar la capacidad de plataforma deja
-- registrado QUIÉN la otorgó y un evento. Aquí se ataca la base directamente,
-- sin pasar por la aplicación, para medir lo que la 0076 promete:
--
--   · el runtime sigue sin poder CREAR otorgamientos (0052) y no puede
--     reescribir quién los registró ni quién otorgó;
--   · el camino del ingreso entra con su actor y su evento. Hasta la 0087 ese
--     camino eran cuatro sentencias de `concederPlataformaPendiente`
--     (apps/api/src/db/platform-admin.repository.ts) y esta suite las copiaba;
--     desde la 0087 el runtime no puede insertar en `platform_admin` y el camino
--     es UNA llamada a `vt_conceder_plataforma_pendiente()`. Se mide ésa;
--   · el catálogo de vías está cerrado y la columna de actor de `auth_event` no
--     sirve para otros tipos;
--   · el reclamo del primer administrador, que hasta #346 era el caso (12) «DEBE
--     PASAR», ya no entra: la base no admite un reclamo nuevo (0087).
--
-- Lo propio de la 0087 —los permisos retirados, la función por dentro y las
-- filas reclamadas anteriores— está en `plataforma-solo-por-su-funcion.sql`.
--
-- Datos del seed de desarrollo: identidades …031, …032 y …033.
-- Para el juez de la puerta (#361): los casos que esta suite da hoy, como mínimo.
-- juez: al menos 15 PASA
\set ON_ERROR_STOP off
BEGIN;

-- Lo que hace operación con el rol migrador: dejar el pendiente con su actor.
INSERT INTO platform_admin_pendiente (email, registrada_por)
VALUES ('t295-con-actor@vt.invalid', '00000000-0000-4000-8000-000000000031');
-- Y uno como los anteriores a la 0076: sólo el correo.
INSERT INTO platform_admin_pendiente (email) VALUES ('t295-historico@vt.invalid');
-- La tabla, sin nadie: lo que se cuenta abajo es lo que entra en esta suite.
DELETE FROM platform_admin;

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
DO $$
BEGIN
  IF NOT vt_conceder_plataforma_pendiente(
       '00000000-0000-4000-8000-000000000032', 't295-con-actor@vt.invalid', true) THEN
    RAISE EXCEPTION 'la función no concedió un pendiente vivo con correo verificado';
  END IF;
END $$;

\echo '=== (4) DEBE PASAR: un pendiente sin actor concede igual, con granted_by NULL y evento ==='
DO $$
BEGIN
  IF NOT vt_conceder_plataforma_pendiente(
       '00000000-0000-4000-8000-000000000033', 't295-historico@vt.invalid', true) THEN
    RAISE EXCEPTION 'la función no concedió un pendiente histórico (sin actor)';
  END IF;
END $$;

\echo '=== (5) DEBE PASAR: queda quién otorgó cada una, y un evento por otorgamiento ==='
DO $$
DECLARE
  con_actor int;
  sin_actor int;
  eventos   int;
  con_su_actor int;
  consumidos int;
BEGIN
  SELECT count(*) FILTER (WHERE granted_by = '00000000-0000-4000-8000-000000000031' AND origen = 'pendiente'),
         count(*) FILTER (WHERE granted_by IS NULL AND origen = 'pendiente')
    INTO con_actor, sin_actor
    FROM platform_admin
   WHERE vt_identity_id IN ('00000000-0000-4000-8000-000000000032',
                            '00000000-0000-4000-8000-000000000033');
  SELECT count(*),
         count(*) FILTER (WHERE (vt_identity_id = '00000000-0000-4000-8000-000000000032'
                                 AND actor_identity = '00000000-0000-4000-8000-000000000031')
                             OR (vt_identity_id = '00000000-0000-4000-8000-000000000033'
                                 AND actor_identity IS NULL))
    INTO eventos, con_su_actor
    FROM auth_event
   WHERE event_type = 'PlatformAdminGranted'
     AND outcome_code = 'VT_PLATFORM_GRANT_PENDIENTE'
     AND vt_identity_id IN ('00000000-0000-4000-8000-000000000032',
                            '00000000-0000-4000-8000-000000000033');
  SELECT count(*) INTO consumidos FROM platform_admin_pendiente
   WHERE (email = 't295-con-actor@vt.invalid' AND concedida_a = '00000000-0000-4000-8000-000000000032'
          AND registrada_por = '00000000-0000-4000-8000-000000000031')
      OR (email = 't295-historico@vt.invalid' AND concedida_a = '00000000-0000-4000-8000-000000000033');
  IF con_actor <> 1 OR sin_actor <> 1 OR eventos <> 2 OR con_su_actor <> 2 OR consumidos <> 2 THEN
    RAISE EXCEPTION 'esperaba 1 con actor, 1 sin actor, 2 eventos (2 con su actor) y 2 pendientes consumidos; hay %, %, % (%) y %',
      con_actor, sin_actor, eventos, con_su_actor, consumidos;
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

\echo '=== (11) DEBE FALLAR: el actor del evento no es un cajón para otros tipos ==='
SAVEPOINT h;
INSERT INTO auth_event (event_type, vt_identity_id, actor_identity)
VALUES ('LoginSucceeded', '00000000-0000-4000-8000-000000000031',
        '00000000-0000-4000-8000-000000000032');
ROLLBACK TO h;

\echo '=== (13) DEBE FALLAR: el runtime ya no inserta en platform_admin, ni una fila como las de antes de la 0076 ==='
-- Hasta la 0087 este caso era «DEBE PASAR»: medía que el API anterior a la 0076,
-- que insertaba sólo la identidad, seguía pudiendo. Ahora no inserta nadie
-- desde el runtime: la capacidad la da la función.
SAVEPOINT j;
INSERT INTO platform_admin (vt_identity_id)
VALUES ('00000000-0000-4000-8000-000000000031');
ROLLBACK TO j;

\echo '=== (14) DEBE PASAR: y el camino de ese fallo sigue abierto: el ingreso deja constancia de que no se aplicó ==='
-- Es lo que escribe el API cuando la concesión falla (#267): con un API viejo
-- sobre la base ya migrada, cada intento acaba aquí en vez de tumbar el ingreso.
INSERT INTO auth_event (event_type, vt_identity_id, outcome_code)
VALUES ('PlatformGrantNotApplied', '00000000-0000-4000-8000-000000000031',
        'VT_PLATFORM_GRANT_NOT_APPLIED');

-- Los CHECK de la 0076 se miden con el rol que SÍ puede insertar: como runtime
-- los tres casos de abajo fallarían por falta de permiso, y un rechazo por otra
-- causa no dice nada del catálogo de vías.
SET LOCAL ROLE vt_migrator;

\echo '=== (8) DEBE FALLAR: una vía fuera del catálogo ==='
SAVEPOINT e;
INSERT INTO platform_admin (vt_identity_id, origen)
VALUES ('00000000-0000-4000-8000-000000000031', 'a-mano');
ROLLBACK TO e;

\echo '=== (10) DEBE FALLAR: decir quién otorgó sin decir por qué vía ==='
SAVEPOINT g;
INSERT INTO platform_admin (vt_identity_id, granted_by)
VALUES ('00000000-0000-4000-8000-000000000031',
        '00000000-0000-4000-8000-000000000032');
ROLLBACK TO g;

\echo '=== (9) DEBE FALLAR: un reclamo a nombre de otra identidad ==='
SAVEPOINT f;
INSERT INTO platform_admin (vt_identity_id, granted_by, origen)
VALUES ('00000000-0000-4000-8000-000000000031',
        '00000000-0000-4000-8000-000000000032', 'reclamo');
ROLLBACK TO f;

\echo '=== (12) DEBE FALLAR: el reclamo del primer administrador, a su propio nombre y con la tabla vacía ==='
-- Hasta #346 esto era lo que hacía `POST /admin/platform/actions/claim`, y hasta
-- la 0087 la base lo aceptaba de quien pudiera insertar.
SAVEPOINT i;
DELETE FROM platform_admin;
INSERT INTO platform_admin (vt_identity_id, granted_by, origen)
VALUES ('00000000-0000-4000-8000-000000000031',
        '00000000-0000-4000-8000-000000000031', 'reclamo');
ROLLBACK TO i;

\echo '=== (15) DEBE PASAR: el mismo dueño sí sienta a alguien sin vía, como hacen operación y los fixtures ==='
-- El control de los cuatro de arriba: sin él, un rol que no pudiera insertar
-- nada haría «fallar bien» a los cuatro.
SAVEPOINT k;
INSERT INTO platform_admin (vt_identity_id)
VALUES ('00000000-0000-4000-8000-000000000031');
ROLLBACK TO k;

ROLLBACK;
