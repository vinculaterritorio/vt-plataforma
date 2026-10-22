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
-- #263 (migración 0075, ADR-077): la LECTURA también necesita autoridad. Sin
-- la 0075 imprimen FALLA 254-11b, 263-01, 01b, 02, 03, 04, 05b, 05c, 05d, 06b, 06c,
-- 06d y 06e; 254-08a/08b, 254-11, 263-05a y 263-06a son los controles de que
-- cada autoridad legítima sigue abriendo lo suyo.
--
-- Se ejecuta como vt_app_runtime y, en el bloque 9, como vt_migrator (dueño de
-- la tabla, no superusuario): FORCE tiene que alcanzarlo también.
-- Para el juez de la puerta (#361): los casos que esta suite da hoy, como mínimo.
-- juez: al menos 31 PASA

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
    -- #333 (0085): el rol es el que corresponde a …004, una empresa. Con
    -- gestor_institucional la rechazaba antes el disparador de rol y tipo, y
    -- este bloque dejaba de medir la RLS, que es lo suyo.
    INSERT INTO membership (vt_identity_id, organization_id, role, status)
    VALUES ('00000000-0000-4000-8000-000000000033', '00000000-0000-4000-8000-000000000004',
            'representante_empresarial', 'active');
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
-- La lectura necesita una autoridad explícita desde la 0075 (#263, ADR-077):
-- el inquilino, la identidad de la sesión (`vt.identity_id`), las
-- co-ejecutoras de un proyecto del inquilino o el alcance de plataforma
-- verificado. Hasta la 0075 era `USING (true)` (ADR-076) y estos bloques
-- comprobaban lo contrario: que se veía todo sin contexto.
\echo '== (8) Una persona ve sus membresías de todas sus organizaciones, con SU identidad =='
BEGIN;
  SELECT set_config('vt.identity_id', '00000000-0000-4000-8000-000000000031', true);
  SELECT CASE WHEN count(*) = 3
    THEN 'PASA  254-08a (identidad …031 sin inquilino: sus 3 membresías vigentes en 2 organizaciones)'
    ELSE 'FALLA 254-08a (identidad …031 sin inquilino ve ' || count(*) || ' membresías vigentes suyas; esperaba 3)'
  END AS resultado
  FROM active_membership WHERE vt_identity_id = '00000000-0000-4000-8000-000000000031';
  SELECT set_config('vt.organization_id', '00000000-0000-4000-8000-000000000004', true);
  SELECT CASE WHEN count(*) = 4
    THEN 'PASA  254-08b (identidad …031 con otro inquilino: sus 4 membresías, también la revocada)'
    ELSE 'FALLA 254-08b (identidad …031 con inquilino ve ' || count(*) || ' membresías suyas; esperaba 4)'
  END AS resultado
  FROM membership WHERE vt_identity_id = '00000000-0000-4000-8000-000000000031';
ROLLBACK;

-- ---------------------------------------------------------------------------
-- #263: lo que la 0073 dejaba abierto (casos C01, C02 y C09 del QA de #254).
-- Sin la 0075 imprimen FALLA 263-01, 263-02, 263-03, 263-04, 263-06b, 263-06c,
-- 263-06d y 263-06e.
\echo '== (15) #263 C01: con el inquilino A no se leen membresías de B sin relación =='
BEGIN;
  SELECT set_config('vt.organization_id', '00000000-0000-4000-8000-000000000001', true);
  SELECT CASE WHEN count(*) = 0
    THEN 'PASA  263-01 (inquilino …001: 0 membresías de …004, sin proyecto compartido)'
    ELSE 'FALLA 263-01 (inquilino …001 lee ' || count(*) || ' membresías de …004)'
  END AS resultado
  FROM membership WHERE organization_id = '00000000-0000-4000-8000-000000000004';
  SELECT CASE WHEN count(*) = 2 AND bool_and(organization_id = '00000000-0000-4000-8000-000000000001')
    THEN 'PASA  263-01b (inquilino …001 sin filtro: sólo sus 2 membresías)'
    ELSE 'FALLA 263-01b (inquilino …001 sin filtro ve ' || count(*) || ' membresías)'
  END AS resultado
  FROM membership;
ROLLBACK;

\echo '== (16) #263: sin ninguna autoridad, cero filas (fallo seguro) =='
BEGIN;
  SELECT CASE WHEN count(*) = 0
    THEN 'PASA  263-02 (sin inquilino ni identidad: 0 membresías)'
    ELSE 'FALLA 263-02 (sin autoridad se leen ' || count(*) || ' membresías)'
  END AS resultado
  FROM membership;
ROLLBACK;

\echo '== (17) #263 C02: la identidad sólo abre las PROPIAS =='
BEGIN;
  SELECT set_config('vt.identity_id', '00000000-0000-4000-8000-000000000032', true);
  SELECT CASE WHEN count(*) = 1 AND bool_and(vt_identity_id = '00000000-0000-4000-8000-000000000032')
    THEN 'PASA  263-03 (identidad …032 sin inquilino: sólo su membresía)'
    ELSE 'FALLA 263-03 (identidad …032 ve ' || count(*) || ' membresías, no sólo la suya)'
  END AS resultado
  FROM membership;
ROLLBACK;

\echo '== (18) #263 C09: identidad + inquilino no suman organizaciones ajenas =='
BEGIN;
  SELECT set_config('vt.organization_id', '00000000-0000-4000-8000-000000000005', true);
  SELECT set_config('vt.identity_id', '00000000-0000-4000-8000-000000000032', true);
  SELECT CASE WHEN count(*) = 2
              AND bool_and(organization_id = '00000000-0000-4000-8000-000000000005'
                           OR vt_identity_id = '00000000-0000-4000-8000-000000000032')
    THEN 'PASA  263-04 (inquilino …005 + identidad …032: las de …005 y la propia, nada de …031)'
    ELSE 'FALLA 263-04 (inquilino + identidad ven ' || count(*) || ' membresías)'
  END AS resultado
  FROM membership;
ROLLBACK;

\echo '== (19) #263: proyecto compartido abre SÓLO las co-ejecutoras de un proyecto del inquilino =='
BEGIN;
  -- Proyecto de …001 con …004 como co-ejecutora, creado como lo crea la API.
  SELECT set_config('vt.organization_id', '00000000-0000-4000-8000-000000000001', true);
  INSERT INTO project (id, organization_id, created_by, title)
  VALUES ('00000000-0000-4000-8000-0000000263a1', '00000000-0000-4000-8000-000000000001',
          '00000000-0000-4000-8000-000000000031', 'Proyecto de prueba #263');
  INSERT INTO project_organization (project_id, organization_id, role)
  VALUES ('00000000-0000-4000-8000-0000000263a1', '00000000-0000-4000-8000-000000000004', 'coejecutora');
  SELECT CASE WHEN count(*) = 1
    THEN 'PASA  263-05a (inquilino …001 dueño: ve la membresía de la co-ejecutora …004)'
    ELSE 'FALLA 263-05a (el dueño no ve a la co-ejecutora: ' || count(*) || ' filas; RF-004 roto)'
  END AS resultado
  FROM membership WHERE organization_id = '00000000-0000-4000-8000-000000000004';
  SELECT CASE WHEN count(*) = 0
    THEN 'PASA  263-05b (inquilino …001 dueño: 0 membresías de …005, que no participa)'
    ELSE 'FALLA 263-05b (el proyecto abrió ' || count(*) || ' membresías de una organización que no participa)'
  END AS resultado
  FROM membership WHERE organization_id = '00000000-0000-4000-8000-000000000005';
  -- La co-ejecutora no ve el equipo del dueño por esto: el proyecto no es suyo.
  SELECT set_config('vt.organization_id', '00000000-0000-4000-8000-000000000004', true);
  SELECT CASE WHEN count(*) = 0
    THEN 'PASA  263-05c (inquilino …004 co-ejecutora: 0 membresías de …001, el proyecto no es suyo)'
    ELSE 'FALLA 263-05c (la co-ejecutora lee ' || count(*) || ' membresías del dueño)'
  END AS resultado
  FROM membership WHERE organization_id = '00000000-0000-4000-8000-000000000001';
  -- Y un tercero sin relación no hereda la apertura: que …004 sea co-ejecutora
  -- de ALGÚN proyecto no la hace visible a todo el mundo, sólo a la dueña.
  SELECT set_config('vt.organization_id', '00000000-0000-4000-8000-000000000005', true);
  SELECT CASE WHEN count(*) = 0
    THEN 'PASA  263-05d (inquilino …005, ajeno al proyecto: 0 membresías de la co-ejecutora …004)'
    ELSE 'FALLA 263-05d (un tercero lee ' || count(*) || ' membresías de una co-ejecutora de otro)'
  END AS resultado
  FROM membership WHERE organization_id = '00000000-0000-4000-8000-000000000004';
ROLLBACK;

\echo '== (20) #263: el alcance de plataforma exige la capacidad, no sólo el GUC =='
RESET ROLE;
BEGIN;
  -- Como superusuario sólo para preparar: …033 administra la plataforma.
  INSERT INTO platform_admin (vt_identity_id) VALUES ('00000000-0000-4000-8000-000000000033');
  SET LOCAL ROLE vt_app_runtime;
  SELECT set_config('vt.alcance', 'plataforma', true);
  SELECT set_config('vt.identity_id', '00000000-0000-4000-8000-000000000033', true);
  -- El seed del canal suma la membresía …017 de Carla (…033) en la territorial …006.
  SELECT CASE WHEN count(*) = 7
    THEN 'PASA  263-06a (plataforma + identidad en platform_admin: las 7 membresías)'
    ELSE 'FALLA 263-06a (la consola de plataforma ve ' || count(*) || ' membresías; esperaba 7)'
  END AS resultado
  FROM membership;
  -- El GUC solo no basta: …032 no administra la plataforma.
  SELECT set_config('vt.identity_id', '00000000-0000-4000-8000-000000000032', true);
  SELECT CASE WHEN count(*) = 1
    THEN 'PASA  263-06b (plataforma + identidad SIN capacidad: sólo la propia)'
    ELSE 'FALLA 263-06b (vt.alcance sin platform_admin abrió ' || count(*) || ' membresías)'
  END AS resultado
  FROM membership;
  -- Y sin identidad, nada.
  SELECT set_config('vt.identity_id', '', true);
  SELECT CASE WHEN count(*) = 0
    THEN 'PASA  263-06c (plataforma sin identidad: 0 membresías)'
    ELSE 'FALLA 263-06c (vt.alcance a secas abrió ' || count(*) || ' membresías)'
  END AS resultado
  FROM membership;
  -- La capacidad sin declarar el alcance tampoco: sólo lo propio.
  SELECT set_config('vt.alcance', '', true);
  SELECT set_config('vt.identity_id', '00000000-0000-4000-8000-000000000033', true);
  -- Carla (…033) tiene dos membresías propias: la universidad y la territorial del canal.
  SELECT CASE WHEN count(*) = 2
    THEN 'PASA  263-06d (admin de plataforma sin alcance declarado: sólo las propias)'
    ELSE 'FALLA 263-06d (platform_admin sin alcance ve ' || count(*) || ' membresías)'
  END AS resultado
  FROM membership;
ROLLBACK;
BEGIN;
  -- Persona deshabilitada: pierde la capacidad también aquí (isPlatformAdmin).
  INSERT INTO platform_admin (vt_identity_id) VALUES ('00000000-0000-4000-8000-000000000033');
  UPDATE person SET deactivated_at = now()
   WHERE id = (SELECT person_id FROM vt_identity WHERE id = '00000000-0000-4000-8000-000000000033');
  SET LOCAL ROLE vt_app_runtime;
  SELECT set_config('vt.alcance', 'plataforma', true);
  SELECT set_config('vt.identity_id', '00000000-0000-4000-8000-000000000033', true);
  SELECT CASE WHEN count(*) = 2
    THEN 'PASA  263-06e (admin de plataforma DESHABILITADO: sólo las propias)'
    ELSE 'FALLA 263-06e (un admin deshabilitado ve ' || count(*) || ' membresías)'
  END AS resultado
  FROM membership;
ROLLBACK;
SET ROLE vt_app_runtime;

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
-- arreglo: las lecturas con la autoridad que fija la API (0075), y las escrituras con el inquilino de la
-- organización afectada, que la API fija desde #254.
\echo '== (11) R05/R06: la resolución de sesión, con la identidad de la sesión, sigue viendo el rol =='
-- Como la API desde la 0075: una fila de `vt_session` real y el GUC de
-- identidad tomado DE ESA FILA por el hash del sid (session.store.ts,
-- FIJAR_IDENTIDAD_DE_LA_SESION). Sin él, el rol cae a NULL: eso es lo que
-- demuestra 11b, que es por qué la API lo fija.
BEGIN;
  INSERT INTO vt_session (sid_hash, vt_identity_id, active_membership_id, organization_id,
                          idle_expires_at, absolute_expires_at)
  VALUES (repeat('a', 64), '00000000-0000-4000-8000-000000000031',
          '00000000-0000-4000-8000-000000000012', '00000000-0000-4000-8000-000000000002',
          now() + interval '1 hour', now() + interval '12 hours');
  SELECT CASE WHEN count(*) = 1 AND bool_and(m.role IS NULL)
    THEN 'PASA  254-11b (sin identidad fijada, el JOIN de sesión no ve la membresía: fallo seguro)'
    ELSE 'FALLA 254-11b (sin autoridad, la sesión sigue leyendo el rol)'
  END AS resultado
  FROM vt_session s LEFT JOIN active_membership m ON m.id = s.active_membership_id
  WHERE s.sid_hash = repeat('a', 64);
  SELECT set_config('vt.identity_id',
           COALESCE((SELECT vt_identity_id::text FROM vt_session WHERE sid_hash = repeat('a', 64)), ''),
           true);
  SELECT CASE WHEN count(*) = 1 AND bool_and(m.role IS NOT NULL AND mm.role IS NOT NULL
                                             AND lo.last_n = 3)
    THEN 'PASA  254-11 (R05/R06: con la identidad de la sesión, rol presente y las 3 vigentes propias visibles)'
    ELSE 'FALLA 254-11 (R05/R06: la sesión perdió el rol: la persona quedaría sin permisos)'
  END AS resultado
  FROM vt_session s
  LEFT JOIN active_membership m  ON m.id  = s.active_membership_id
  LEFT JOIN membership        mm ON mm.id = s.active_membership_id
  CROSS JOIN LATERAL (SELECT count(*) AS last_n FROM active_membership x
                       WHERE x.vt_identity_id = s.vt_identity_id) lo
  WHERE s.sid_hash = repeat('a', 64);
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
-- #333 (0085): la revocada del seed en …003 (…013) es gestor_institucional en
-- una empresa, una fila anterior a la regla que ya no se reactiva. El camino
-- se mide con una que encaja: se revoca la de Rodrigo en …004 y la invitación
-- la devuelve, con el inquilino de la invitación.
BEGIN;
  SELECT set_config('vt.organization_id', '00000000-0000-4000-8000-000000000004', true);
  UPDATE membership SET status = 'revoked', valid_until = now()
   WHERE id = '00000000-0000-4000-8000-000000000014';
  WITH concedida AS (
    INSERT INTO membership (vt_identity_id, organization_id, role, status)
    VALUES ('00000000-0000-4000-8000-000000000032', '00000000-0000-4000-8000-000000000004',
            'representante_empresarial', 'active')
    ON CONFLICT (vt_identity_id, organization_id, role) DO UPDATE
       SET status = 'active', valid_until = NULL
    RETURNING id, status
  )
  SELECT CASE WHEN count(*) = 1 AND bool_and(status = 'active')
               AND bool_and(id = '00000000-0000-4000-8000-000000000014')
    THEN 'PASA  254-14 (R11: INSERT … ON CONFLICT DO UPDATE reactiva la revocada de …004)'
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
