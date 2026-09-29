-- membership-rls.sql — #254: `membership` se escribe sólo en su organización
-- Requisitos: VT-SEC-TEN-001, VT-SEC-TEN-004, VT-IAM-RF-003. Migración 0073, ADR-076.
--
-- Corre sobre la base de módulos (seed-dev): organizaciones …001..…005 y
-- membresías …011..…016. La identidad …031 tiene membresías en …001 (dos
-- roles), …002 y …003 (revocada); …032 sólo en …004.
--
-- Sin la 0073 imprimen FALLA 254-01, 02, 04, 05, 07, 09 y 10: el runtime con el
-- contexto de …001 —o sin ninguno— modifica y crea membresías de …004. Los
-- bloques 03, 06, 08 y 11..14 son controles de lo que TIENE que seguir
-- funcionando (casos R de la reproducción del QA de #254).
--
-- Se ejecuta como vt_app_runtime y, en el bloque 9, como vt_migrator (dueño de
-- la tabla, no superusuario): FORCE tiene que alcanzarlo también.

\set ON_ERROR_STOP on
SET ROLE vt_app_runtime;

-- ---------------------------------------------------------------------------
\echo '== (1) Postura: RLS activa y forzada sobre membership =='
SELECT CASE WHEN relrowsecurity AND relforcerowsecurity
  THEN 'PASA  254-01 (membership con ENABLE y FORCE ROW LEVEL SECURITY)'
  ELSE 'FALLA 254-01 (membership sin RLS: rowsecurity=' || relrowsecurity || ' force=' || relforcerowsecurity || ')'
END AS resultado
FROM pg_class WHERE oid = 'public.membership'::regclass;

-- ---------------------------------------------------------------------------
\echo '== (2) Con el contexto de A no se modifica una membresía de B =='
BEGIN;
  SELECT set_config('vt.organization_id', '00000000-0000-4000-8000-000000000001', true);
  WITH intento AS (
    UPDATE membership SET role = 'gestor_institucional'
     WHERE id = '00000000-0000-4000-8000-000000000014'
    RETURNING id
  )
  SELECT CASE WHEN count(*) = 0
    THEN 'PASA  254-02 (UPDATE de la membresía de B desde A: 0 filas)'
    ELSE 'FALLA 254-02 (A modificó ' || count(*) || ' membresía de B)'
  END AS resultado FROM intento;
ROLLBACK;

-- ---------------------------------------------------------------------------
\echo '== (3) Con el contexto de A sí se modifica una membresía de A =='
BEGIN;
  SELECT set_config('vt.organization_id', '00000000-0000-4000-8000-000000000001', true);
  WITH intento AS (
    UPDATE membership SET status = 'revoked', valid_until = now()
     WHERE id = '00000000-0000-4000-8000-000000000016'
    RETURNING id
  )
  SELECT CASE WHEN count(*) = 1
    THEN 'PASA  254-03 (A revoca su propia membresía: 1 fila)'
    ELSE 'FALLA 254-03 (A no pudo tocar lo suyo: ' || count(*) || ' filas)'
  END AS resultado FROM intento;
ROLLBACK;

-- ---------------------------------------------------------------------------
\echo '== (4) Sin contexto no se modifica ninguna membresía (fallo seguro) =='
BEGIN;
  WITH intento AS (
    UPDATE membership SET last_used_at = now() RETURNING id
  )
  SELECT CASE WHEN count(*) = 0
    THEN 'PASA  254-04 (UPDATE sin contexto: 0 filas)'
    ELSE 'FALLA 254-04 (sin contexto se modificaron ' || count(*) || ' membresías)'
  END AS resultado FROM intento;
ROLLBACK;

-- ---------------------------------------------------------------------------
\echo '== (5) Con el contexto de A no se crea una membresía en B =='
BEGIN;
  SELECT set_config('vt.organization_id', '00000000-0000-4000-8000-000000000001', true);
  DO $$
  BEGIN
    INSERT INTO membership (vt_identity_id, organization_id, role, status)
    VALUES ('00000000-0000-4000-8000-000000000033', '00000000-0000-4000-8000-000000000004',
            'gestor_institucional', 'active');
    PERFORM set_config('vt_prueba.r5', 'aceptada', true);
  EXCEPTION WHEN insufficient_privilege THEN
    PERFORM set_config('vt_prueba.r5', 'rechazada', true);
  END
  $$;
  SELECT CASE WHEN current_setting('vt_prueba.r5', true) = 'rechazada'
    THEN 'PASA  254-05 (WITH CHECK rechazó la membresía creada en B desde A)'
    ELSE 'FALLA 254-05 (A creó una membresía en B)'
  END AS resultado;
ROLLBACK;

-- ---------------------------------------------------------------------------
\echo '== (6) Con el contexto de A sí se crea una membresía en A =='
BEGIN;
  SELECT set_config('vt.organization_id', '00000000-0000-4000-8000-000000000001', true);
  WITH creada AS (
    INSERT INTO membership (vt_identity_id, organization_id, role, status)
    VALUES ('00000000-0000-4000-8000-000000000033', '00000000-0000-4000-8000-000000000001',
            'gestor_institucional', 'active')
    RETURNING id
  )
  SELECT CASE WHEN count(*) = 1
    THEN 'PASA  254-06 (A crea una membresía en A)'
    ELSE 'FALLA 254-06 (A no pudo crear en A)'
  END AS resultado FROM creada;
ROLLBACK;

-- ---------------------------------------------------------------------------
\echo '== (7) Con el contexto de A no se muda una membresía de A a B =='
BEGIN;
  SELECT set_config('vt.organization_id', '00000000-0000-4000-8000-000000000001', true);
  DO $$
  BEGIN
    UPDATE membership SET organization_id = '00000000-0000-4000-8000-000000000004'
     WHERE id = '00000000-0000-4000-8000-000000000016';
    PERFORM set_config('vt_prueba.r7', 'aceptada', true);
  EXCEPTION WHEN insufficient_privilege THEN
    PERFORM set_config('vt_prueba.r7', 'rechazada', true);
  END
  $$;
  SELECT CASE WHEN current_setting('vt_prueba.r7', true) = 'rechazada'
    THEN 'PASA  254-07 (WITH CHECK rechazó mover la membresía a B)'
    ELSE 'FALLA 254-07 (A movió una membresía suya a B)'
  END AS resultado;
ROLLBACK;

-- ---------------------------------------------------------------------------
-- La lectura es el plano de identidad (ADR-076): la sesión, la elección de
-- contexto y los proyectos multi-institucionales leen membresías de varias
-- organizaciones. Si esto cae a cero, esos caminos devuelven «no hay nadie».
\echo '== (8) Una persona sigue viendo sus membresías de todas sus organizaciones =='
BEGIN;
  SELECT CASE WHEN count(*) = 3
    THEN 'PASA  254-08a (sin contexto: las 3 membresías vigentes de …031 en 2 organizaciones)'
    ELSE 'FALLA 254-08a (sin contexto se ven ' || count(*) || ' membresías vigentes de …031; esperaba 3)'
  END AS resultado
  FROM active_membership WHERE vt_identity_id = '00000000-0000-4000-8000-000000000031';
  SELECT set_config('vt.organization_id', '00000000-0000-4000-8000-000000000004', true);
  SELECT CASE WHEN count(*) = 4
    THEN 'PASA  254-08b (con otro contexto: las 4 membresías de …031, también la revocada)'
    ELSE 'FALLA 254-08b (con contexto se ven ' || count(*) || ' membresías de …031; esperaba 4)'
  END AS resultado
  FROM membership WHERE vt_identity_id = '00000000-0000-4000-8000-000000000031';
ROLLBACK;

-- ---------------------------------------------------------------------------
-- C08 del QA de #254: el camino real de `withTx` SIN `withTenantContext`. Antes
-- de la 0073 un UPDATE por id, sin inquilino, modificaba cualquier membresía.
\echo '== (10) C08: sin inquilino, un UPDATE por id de la membresía de B no la toca =='
BEGIN;
  WITH intento AS (
    UPDATE membership SET status = 'revoked', valid_until = now()
     WHERE id = '00000000-0000-4000-8000-000000000014'
    RETURNING id
  )
  SELECT CASE WHEN count(*) = 0
    THEN 'PASA  254-10 (C08: UPDATE sin inquilino de la membresía de B: 0 filas)'
    ELSE 'FALLA 254-10 (C08: sin inquilino se revocó la membresía de B)'
  END AS resultado FROM intento;
ROLLBACK;

-- ---------------------------------------------------------------------------
-- Controles de «tiene que seguir funcionando» (QA #254, R05/R06/R07/R09/R10/R11).
-- Reproducen la consulta de cada camino tal como la ejecuta la API DESPUÉS del
-- arreglo: las lecturas sin inquilino, y las escrituras con el inquilino de la
-- organización afectada, que la API fija desde #254.
\echo '== (11) R05/R06: la resolución de sesión, sin inquilino, sigue viendo el rol =='
BEGIN;
  SELECT CASE WHEN count(*) = 1 AND bool_and(m.role IS NOT NULL AND mm.role IS NOT NULL)
    THEN 'PASA  254-11 (R05/R06: JOIN de sesión con active_membership y membership: rol presente)'
    ELSE 'FALLA 254-11 (R05/R06: la sesión perdió el rol: la persona quedaría sin permisos)'
  END AS resultado
  FROM (VALUES ('00000000-0000-4000-8000-000000000031'::uuid,
                '00000000-0000-4000-8000-000000000012'::uuid)) AS s(vt_identity_id, active_membership_id)
  LEFT JOIN active_membership m  ON m.id  = s.active_membership_id
  LEFT JOIN membership        mm ON mm.id = s.active_membership_id;
ROLLBACK;

\echo '== (12) R07: activar contexto recuerda la organización (con el inquilino que fija la API) =='
BEGIN;
  SELECT set_config('vt.organization_id', '00000000-0000-4000-8000-000000000002', true);
  WITH recordada AS (
    UPDATE membership
       SET last_organization_id = '00000000-0000-4000-8000-000000000002', last_used_at = now()
     WHERE id = '00000000-0000-4000-8000-000000000012'
    RETURNING id
  )
  SELECT CASE WHEN count(*) = 1
    THEN 'PASA  254-12 (R07: fijarContexto con el inquilino del contexto: UPDATE 1)'
    ELSE 'FALLA 254-12 (R07: fijarContexto no recuerda la organización: UPDATE 0)'
  END AS resultado FROM recordada;
ROLLBACK;

\echo '== (13) R09/R10: /admin/memberships lista y revoca en su organización =='
BEGIN;
  SELECT set_config('vt.organization_id', '00000000-0000-4000-8000-000000000001', true);
  SELECT CASE WHEN count(*) = 2
    THEN 'PASA  254-13a (R09: el mantenedor lista las 2 membresías de su organización)'
    ELSE 'FALLA 254-13a (R09: el mantenedor ve ' || count(*) || ' membresías; esperaba 2)'
  END AS resultado
  FROM membership m
  JOIN vt_identity vi ON vi.id = m.vt_identity_id
  JOIN person p       ON p.id = vi.person_id
  WHERE m.organization_id = '00000000-0000-4000-8000-000000000001';
  WITH revocada AS (
    UPDATE membership
       SET status = 'revoked', valid_until = now()
     WHERE id = '00000000-0000-4000-8000-000000000016'
       AND organization_id = '00000000-0000-4000-8000-000000000001'
    RETURNING id
  )
  SELECT CASE WHEN count(*) = 1
    THEN 'PASA  254-13b (R10: setMembershipStatus en su organización: UPDATE 1)'
    ELSE 'FALLA 254-13b (R10: el mantenedor no puede revocar en su organización)'
  END AS resultado FROM revocada;
ROLLBACK;

\echo '== (14) R11: el ingreso con invitación crea y reactiva la membresía de la invitación =='
BEGIN;
  SELECT set_config('vt.organization_id', '00000000-0000-4000-8000-000000000003', true);
  WITH concedida AS (
    INSERT INTO membership (vt_identity_id, organization_id, role, status)
    VALUES ('00000000-0000-4000-8000-000000000031', '00000000-0000-4000-8000-000000000003',
            'gestor_institucional', 'active')
    ON CONFLICT (vt_identity_id, organization_id, role) DO UPDATE
       SET status = 'active', valid_until = NULL
    RETURNING id, status
  )
  SELECT CASE WHEN count(*) = 1 AND bool_and(status = 'active')
    THEN 'PASA  254-14 (R11: INSERT … ON CONFLICT DO UPDATE reactiva la revocada de …003)'
    ELSE 'FALLA 254-14 (R11: la invitación no concede la membresía)'
  END AS resultado FROM concedida;
ROLLBACK;

-- ---------------------------------------------------------------------------
\echo '== (9) FORCE alcanza al dueño: vt_migrator con el contexto de A no toca B =='
RESET ROLE;
SET ROLE vt_migrator;
BEGIN;
  SELECT set_config('vt.organization_id', '00000000-0000-4000-8000-000000000001', true);
  WITH intento AS (
    UPDATE membership SET role = 'gestor_institucional'
     WHERE id = '00000000-0000-4000-8000-000000000014'
    RETURNING id
  )
  SELECT CASE WHEN count(*) = 0
    THEN 'PASA  254-09 (el dueño de la tabla, con contexto A, no modifica B)'
    ELSE 'FALLA 254-09 (vt_migrator modificó una membresía de B desde A)'
  END AS resultado FROM intento;
ROLLBACK;
RESET ROLE;
