-- #250 — una persona vuelve a entrar al mismo contexto tras cerrar sesión.
--
-- vt_session conserva las sesiones revocadas como evidencia (se revocan, no se
-- borran). La migración 0065 (#202) puso UNIQUE (vt_identity_id,
-- active_membership_id) sin excluirlas, y eso convertía «logout y volver a
-- elegir el mismo contexto» en duplicate key → 500. La 0070 la retira.
--
-- Se ataca como vt_app_runtime, el rol con el que corre la aplicación, y con
-- las mismas sentencias que ella: INSERT con el contexto ya fijado (así crea la
-- sesión `rotar` en apps/api/src/auth/session.store.ts), UPDATE que fija el
-- contexto (fijarContexto) y UPDATE que revoca (REVOCAR en
-- packages/auth/src/session.service.ts).
--
-- Datos del seed de desarrollo: Carla Muñoz (identidad …033) con su membresía
-- en la UBB (…015, organización …005).
-- Para el juez de la puerta (#361): los casos que esta suite da hoy, como mínimo.
-- juez: al menos 5 PASA
\set ON_ERROR_STOP off
BEGIN;
SET LOCAL ROLE vt_app_runtime;

\echo '=== (1) DEBE PASAR: primera sesión fija el contexto UBB y se cierra por logout ==='
INSERT INTO vt_session (sid_hash, vt_identity_id, idle_expires_at, absolute_expires_at)
VALUES ('t250-sesion-1', '00000000-0000-4000-8000-000000000033',
        now() + interval '1 hour', now() + interval '12 hours');
UPDATE vt_session
   SET active_membership_id = '00000000-0000-4000-8000-000000000015',
       organization_id      = '00000000-0000-4000-8000-000000000005'
 WHERE sid_hash = 't250-sesion-1' AND revoked_at IS NULL;
UPDATE vt_session SET revoked_at = now(), revoked_reason = 'logout'
 WHERE sid_hash = 't250-sesion-1' AND revoked_at IS NULL;

\echo '=== (2) DEBE PASAR: reingreso, la sesión nueva fija el MISMO contexto ==='
INSERT INTO vt_session (sid_hash, vt_identity_id, idle_expires_at, absolute_expires_at)
VALUES ('t250-sesion-2', '00000000-0000-4000-8000-000000000033',
        now() + interval '1 hour', now() + interval '12 hours');
UPDATE vt_session
   SET active_membership_id = '00000000-0000-4000-8000-000000000015',
       organization_id      = '00000000-0000-4000-8000-000000000005'
 WHERE sid_hash = 't250-sesion-2' AND revoked_at IS NULL;

\echo '=== (3) DEBE PASAR: segundo dispositivo, otra sesión VIVA nace con el mismo contexto ==='
-- Es también la forma de `rotar`: la sesión nueva se inserta con el contexto
-- copiado ANTES de revocar la anterior, así que hay un instante con dos vivas.
INSERT INTO vt_session (sid_hash, vt_identity_id, active_membership_id, organization_id,
                        idle_expires_at, absolute_expires_at)
VALUES ('t250-sesion-3', '00000000-0000-4000-8000-000000000033',
        '00000000-0000-4000-8000-000000000015', '00000000-0000-4000-8000-000000000005',
        now() + interval '1 hour', now() + interval '12 hours');

\echo '=== (4) DEBE PASAR: quedan una revocada y dos vivas, las tres con el contexto UBB ==='
DO $$
DECLARE
  revocadas int;
  vivas     int;
BEGIN
  SELECT count(*) FILTER (WHERE revoked_at IS NOT NULL),
         count(*) FILTER (WHERE revoked_at IS NULL)
    INTO revocadas, vivas
    FROM vt_session
   WHERE sid_hash IN ('t250-sesion-1', 't250-sesion-2', 't250-sesion-3')
     AND active_membership_id = '00000000-0000-4000-8000-000000000015';
  IF revocadas <> 1 OR vivas <> 2 THEN
    RAISE EXCEPTION 'esperaba 1 revocada y 2 vivas con el contexto UBB; hay % y %',
      revocadas, vivas;
  END IF;
END $$;

\echo '=== (5) DEBE FALLAR: el contexto sigue siendo coherente o no existe (0004) ==='
-- Retirar la unicidad no afloja lo demás: media membresía sigue rechazada.
SAVEPOINT incoherente;
INSERT INTO vt_session (sid_hash, vt_identity_id, active_membership_id,
                        idle_expires_at, absolute_expires_at)
VALUES ('t250-sesion-4', '00000000-0000-4000-8000-000000000033',
        '00000000-0000-4000-8000-000000000015',
        now() + interval '1 hour', now() + interval '12 hours');
ROLLBACK TO incoherente;

ROLLBACK;
