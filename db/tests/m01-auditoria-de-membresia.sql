-- #252 / VT-SEC-AUD-001 / VT-SEC-TEN-001 — revocar y reactivar una membresía
-- deja UNA fila de auditoría por cambio, con actor, en su organización, y la
-- bitácora sigue cerrada fuera del inquilino.
--
-- Lo que se reproduce es lo que hace la aplicación, en su mismo orden:
--   · /admin/memberships abre la transacción con `withTx` y, desde #254, fija
--     el inquilino ANTES del UPDATE de membership; después `registrarEvento`
--     inserta la fila con actor;
--   · la administración de plataforma escribe la membresía de otra organización
--     con el inquilino de la AFECTADA, y audita en ella.
--
-- #254 (0073): `membership` tiene RLS de escritura por organización. Hasta
-- entonces los bloques (1) y (3) medían que un UPDATE sin inquilino, o con el
-- de OTRA organización, se aplicaba: eso era justo el agujero. Ahora (1) fija
-- el inquilino como la API y (3) mide que desde otra organización no cambia.
--
-- Con los triggers de la 0064 esto se rompía de dos formas, y las dos se miden
-- aquí: el UPDATE sin inquilino (o con otro) violaba la RLS de audit_event, y el
-- UPDATE con el inquilino correcto dejaba una SEGUNDA fila, sin actor.
--
-- Veredictos «PASA …» / «FALLA …» (convención de cross-tenant.sql). No hay
-- bloques rotulados: cualquier ERROR del motor aquí es un fallo.
-- Para el juez de la puerta (#361): los casos que esta suite da hoy, como mínimo.
-- juez: al menos 9 PASA
\set ON_ERROR_STOP off
\set UNACH    '00000000-0000-4000-8000-000000000001'
\set AGRICOLA '00000000-0000-4000-8000-000000000004'
\set MARIA    '00000000-0000-4000-8000-000000000031'
\set RODRIGO  '00000000-0000-4000-8000-000000000032'
\set CARLA    '00000000-0000-4000-8000-000000000033'

SET ROLE vt_app_runtime;

-- #333 (0085): las tres membresías de esta suite son de TRES personas con el
-- mismo rol, gestor_institucional, que es el de una universidad. Hasta el
-- 07-10-2026 eran de una sola persona (Carla) con los tres roles del catálogo
-- en la UnACh, y dos de esos roles ya no se pueden dar ahí. Lo que se mide —una
-- fila de bitácora por cambio, con actor y en su organización— no depende de
-- cuál sea el rol.
--
-- La tercera persona no está en el corpus: se crea aquí, como la crearía el
-- ingreso (el rol de la aplicación puede insertar person y vt_identity).
BEGIN;
INSERT INTO person (full_name) VALUES ('Persona de prueba 252') RETURNING id AS p3 \gset
INSERT INTO vt_identity (person_id) VALUES (:'p3') RETURNING id AS tercera \gset
SELECT set_config('vt.organization_id', :'UNACH', true) \g /dev/null
-- Una activa, que es la que se revoca: Carla.
INSERT INTO membership (vt_identity_id, organization_id, role, status)
VALUES (:'CARLA', :'UNACH', 'gestor_institucional', 'active')
RETURNING id AS m \gset
-- Y dos revocadas, para que cada cambio se mida por separado: si uno cae, los
-- demás siguen partiendo del estado que dicen. m2 es de Rodrigo; m3, de la
-- tercera persona.
INSERT INTO membership (vt_identity_id, organization_id, role, status, valid_until)
VALUES (:'RODRIGO', :'UNACH', 'gestor_institucional', 'revoked', now())
RETURNING id AS m2 \gset
INSERT INTO membership (vt_identity_id, organization_id, role, status, valid_until)
VALUES (:'tercera', :'UNACH', 'gestor_institucional', 'revoked', now())
RETURNING id AS m3 \gset
COMMIT;

\echo '-- (1) revocar como /admin/memberships: inquilino, UPDATE y luego la fila de la app'
BEGIN;
SELECT set_config('vt.organization_id', :'UNACH', true) \g /dev/null
UPDATE membership SET status = 'revoked', valid_until = now()
 WHERE id = :'m' AND organization_id = :'UNACH';
INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type, subject_id, detail, correlation_id)
VALUES (:'UNACH', :'MARIA', 'MembershipRevoked', 'membership', :'m',
        jsonb_build_object('subjectId', :'m', 'membershipId', :'m',
                           'organizationId', :'UNACH', 'targetIdentityId', :'CARLA'),
        't252-revocar');
COMMIT;

BEGIN;
SELECT set_config('vt.organization_id', :'UNACH', true) \g /dev/null
SELECT CASE
    WHEN (SELECT status FROM membership WHERE id = :'m') = 'revoked'
     AND count(*) = 1
     AND bool_and(event_type = 'MembershipRevoked'
                  AND actor_identity = :'MARIA'
                  AND organization_id = :'UNACH')
    THEN 'PASA  #252-1 (revocar: 1 fila, MembershipRevoked, con actor, en UnACh)'
    ELSE 'FALLA #252-1 (revocar: ' || count(*) || ' filas; esperada 1 con actor)'
  END AS resultado
  FROM audit_event WHERE subject_type = 'membership' AND subject_id = :'m';
COMMIT;

\echo '-- (2) reactivar con el inquilino ya fijado: 1 fila por cambio, no 2'
-- Aquí la 0064 no daba error: dejaba una segunda fila, MembershipStatusChanged,
-- sin actor ni correlación. Por eso se cuenta.
BEGIN;
SELECT set_config('vt.organization_id', :'UNACH', true) \g /dev/null
UPDATE membership SET status = 'active', valid_until = NULL
 WHERE id = :'m2' AND organization_id = :'UNACH';
INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type, subject_id, detail, correlation_id)
VALUES (:'UNACH', :'MARIA', 'MembershipReactivated', 'membership', :'m2',
        jsonb_build_object('subjectId', :'m2', 'membershipId', :'m2',
                           'organizationId', :'UNACH', 'targetIdentityId', :'RODRIGO'),
        't252-reactivar');
COMMIT;

BEGIN;
SELECT set_config('vt.organization_id', :'UNACH', true) \g /dev/null
SELECT CASE
    WHEN (SELECT status FROM membership WHERE id = :'m2') = 'active'
     AND count(*) = 1
     AND bool_and(event_type = 'MembershipReactivated'
                  AND actor_identity = :'MARIA'
                  AND correlation_id IS NOT NULL
                  AND organization_id = :'UNACH')
    THEN 'PASA  #252-2 (reactivar: 1 fila, MembershipReactivated, con actor, en UnACh)'
    ELSE 'FALLA #252-2 (reactivar: ' || count(*) || ' filas, '
         || coalesce(string_agg(event_type || '/' || coalesce(actor_identity::text, 'sin-actor'), ',' ORDER BY id), 'ninguna')
         || ')'
  END AS resultado
  FROM audit_event WHERE subject_type = 'membership' AND subject_id = :'m2';
COMMIT;

\echo '-- (3) reactivar con el inquilino de OTRA organizacion: no cambia nada y no hay filas del motor (#254)'
BEGIN;
SELECT set_config('vt.organization_id', :'AGRICOLA', true) \g /dev/null
UPDATE membership SET status = 'active', valid_until = NULL
 WHERE id = :'m3' AND organization_id = :'UNACH';
COMMIT;

BEGIN;
SELECT set_config('vt.organization_id', :'UNACH', true) \g /dev/null
SELECT CASE
    WHEN (SELECT status FROM membership WHERE id = :'m3') = 'revoked' AND count(*) = 0
    THEN 'PASA  #252-3 (UPDATE con otro inquilino: 0 filas por RLS y sin filas del motor)'
    ELSE 'FALLA #252-3 (estado ' || coalesce((SELECT status FROM membership WHERE id = :'m3'), '?')
         || ', ' || count(*) || ' filas; esperado revoked y 0: desde Agricola no se toca UnACh)'
  END AS resultado
  FROM audit_event WHERE subject_type = 'membership' AND subject_id = :'m3';
COMMIT;

\echo '-- (4) la bitacora de UnACh no se lee desde otra organizacion ni sin inquilino'
BEGIN;
SELECT set_config('vt.organization_id', :'AGRICOLA', true) \g /dev/null
SELECT CASE WHEN count(*) = 0
    THEN 'PASA  #252-4a (desde Agricola: 0 filas de la bitacora de UnACh)'
    ELSE 'FALLA #252-4a (Agricola lee ' || count(*) || ' filas ajenas)'
  END AS resultado
  FROM audit_event WHERE subject_id = :'m';
COMMIT;

BEGIN;
SELECT CASE WHEN count(*) = 0
    THEN 'PASA  #252-4b (sin inquilino: 0 filas de audit_event)'
    ELSE 'FALLA #252-4b (sin inquilino se leen ' || count(*) || ' filas)'
  END AS resultado
  FROM audit_event;
COMMIT;

\echo '-- (5) y no se escribe en la de UnACh desde otra organizacion ni sin inquilino'
BEGIN;
SELECT set_config('vt.organization_id', :'AGRICOLA', true) \g /dev/null
DO $$
BEGIN
  INSERT INTO audit_event (organization_id, event_type, subject_type, subject_id)
  VALUES ('00000000-0000-4000-8000-000000000001', 'MembershipRevoked', 'membership',
          '00000000-0000-4000-8000-0000000000ff');
  PERFORM set_config('vt.t252', 'aceptada', true);
EXCEPTION WHEN insufficient_privilege THEN
  PERFORM set_config('vt.t252', 'rechazada', true);
END $$;
SELECT CASE WHEN current_setting('vt.t252', true) = 'rechazada'
    THEN 'PASA  #252-5a (desde Agricola no se inserta en la bitacora de UnACh)'
    ELSE 'FALLA #252-5a (la RLS dejo escribir en otra organizacion)'
  END AS resultado;
ROLLBACK;

BEGIN;
DO $$
BEGIN
  INSERT INTO audit_event (organization_id, event_type, subject_type, subject_id)
  VALUES ('00000000-0000-4000-8000-000000000001', 'MembershipRevoked', 'membership',
          '00000000-0000-4000-8000-0000000000ff');
  PERFORM set_config('vt.t252', 'aceptada', true);
EXCEPTION WHEN insufficient_privilege THEN
  PERFORM set_config('vt.t252', 'rechazada', true);
END $$;
SELECT CASE WHEN current_setting('vt.t252', true) = 'rechazada'
    THEN 'PASA  #252-5b (sin inquilino no se inserta en audit_event)'
    ELSE 'FALLA #252-5b (sin inquilino se escribio en audit_event)'
  END AS resultado;
ROLLBACK;

\echo '-- (6) la bitacora sigue siendo append-only para el runtime'
BEGIN;
SELECT set_config('vt.organization_id', :'UNACH', true) \g /dev/null
DO $$
BEGIN
  UPDATE audit_event SET event_type = 'Otro' WHERE false;
  PERFORM set_config('vt.t252', 'aceptada', true);
EXCEPTION WHEN insufficient_privilege THEN
  PERFORM set_config('vt.t252', 'rechazada', true);
END $$;
SELECT CASE WHEN current_setting('vt.t252', true) = 'rechazada'
    THEN 'PASA  #252-6 (sin UPDATE sobre audit_event)'
    ELSE 'FALLA #252-6 (el runtime puede reescribir la bitacora)'
  END AS resultado;
ROLLBACK;

\echo '-- (7) el esquema: RLS y FORCE intactos, triggers de 0064 fuera, el de 0046 dentro'
SELECT CASE
    WHEN (SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid = 'audit_event'::regclass)
     AND NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'membership'::regclass
                      AND tgname IN ('audit_membership_status_changed', 'audit_membership_revoked'))
     AND EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'membership'::regclass
                  AND tgname = 'membership_vuelve_y_cierra_traspaso')
    THEN 'PASA  #252-7 (audit_event con RLS+FORCE; sin triggers de 0064; 0046 intacto)'
    ELSE 'FALLA #252-7 (esquema inesperado: revisa RLS de audit_event y triggers de membership)'
  END AS resultado;

RESET ROLE;
