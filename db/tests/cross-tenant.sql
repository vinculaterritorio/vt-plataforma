-- cross-tenant.sql — Suite de aislamiento multi-tenant
-- Pruebas VT-TST-VS01-011..015 · Requisitos VT-SEC-TEN-001/004, VT-TST-SEC-TEN-001
-- Y VT-TST-SEC-TEN-002 (P0), «probar aislamiento cross-tenant en búsqueda»: aquí
-- toda lectura es una búsqueda bajo RLS, y lo que se comprueba es que la de otra
-- organización devuelve CERO filas y no un error, que es la forma en que este
-- aislamiento falla en silencio cuando falla.
-- Se ejecuta como vt_app_runtime. Cualquier fallo aquí bloquea la liberación.

\set ON_ERROR_STOP on
SET ROLE vt_app_runtime;

\echo '== Datos de partida: Org A y Org B, cada una con una necesidad privada =='

-- ---------------------------------------------------------------------------
\echo 'VT-TST-VS01-014 — RLS default deny: sin contexto no se ve ninguna fila'
BEGIN;
  SELECT CASE WHEN count(*) = 0
    THEN 'PASA  VT-TST-VS01-014 (sin contexto: 0 filas)'
    ELSE 'FALLA VT-TST-VS01-014 (se filtraron ' || count(*) || ' filas sin contexto)'
  END AS resultado FROM need;
COMMIT;

-- ---------------------------------------------------------------------------
\echo 'VT-TST-VS01-011 — Usuario de Org A no lee la Need de Org B por ID directo'
BEGIN;
  SELECT set_config('vt.organization_id', (SELECT id::text FROM organization WHERE legal_name='Org A'), true);
  SELECT CASE WHEN count(*) = 0
    THEN 'PASA  VT-TST-VS01-011 (Need de B invisible para A aun conociendo su ID)'
    ELSE 'FALLA VT-TST-VS01-011 (A leyó la Need de B)'
  END AS resultado
  FROM need WHERE title = 'Necesidad privada de B';
COMMIT;

-- ---------------------------------------------------------------------------
\echo 'VT-TST-VS01-012 — Usuario de Org A no lee el Challenge de Org B'
BEGIN;
  SELECT set_config('vt.organization_id', (SELECT id::text FROM organization WHERE legal_name='Org A'), true);
  SELECT CASE WHEN count(*) = 0
    THEN 'PASA  VT-TST-VS01-012 (Challenge de B invisible para A)'
    ELSE 'FALLA VT-TST-VS01-012'
  END AS resultado
  FROM challenge WHERE title = 'Desafío privado de B';
COMMIT;

-- ---------------------------------------------------------------------------
\echo 'Contexto correcto: A sí ve lo suyo (la política no rompe el caso legítimo)'
BEGIN;
  SELECT set_config('vt.organization_id', (SELECT id::text FROM organization WHERE legal_name='Org A'), true);
  SELECT CASE WHEN count(*) = 1
    THEN 'PASA  Caso legítimo (A ve su propia Need)'
    ELSE 'FALLA Caso legítimo (A no ve lo suyo: ' || count(*) || ' filas)'
  END AS resultado FROM need;
COMMIT;

-- ---------------------------------------------------------------------------
\echo 'VT-TST-VS01-013 — La API no puede insertar atribuyendo la fila a otra organización'
BEGIN;
  SELECT set_config('vt.organization_id', (SELECT id::text FROM organization WHERE legal_name='Org A'), true);
  SAVEPOINT intento;
  DO $$
  DECLARE org_b uuid; ident uuid;
  BEGIN
    SELECT id INTO org_b FROM organization WHERE legal_name='Org B';
    SELECT created_by INTO ident FROM need LIMIT 1;
    BEGIN
      INSERT INTO need (organization_id, created_by, title) VALUES (org_b, ident, 'Inyectada por A');
      RAISE EXCEPTION 'FALLA VT-TST-VS01-013 — la inserción cruzada fue aceptada';
    EXCEPTION WHEN insufficient_privilege THEN
      RAISE NOTICE 'PASA  VT-TST-VS01-013 (WITH CHECK rechazó la inserción cruzada)';
    END;
  END
  $$;
  ROLLBACK TO SAVEPOINT intento;
COMMIT;

-- ---------------------------------------------------------------------------
\echo 'VT-TST-VS01-015 — A no puede modificar ni borrar filas de B'
BEGIN;
  SELECT set_config('vt.organization_id', (SELECT id::text FROM organization WHERE legal_name='Org A'), true);
  WITH intento AS (
    UPDATE need SET title = 'secuestrada' WHERE title = 'Necesidad privada de B' RETURNING 1
  )
  SELECT CASE WHEN count(*) = 0
    THEN 'PASA  VT-TST-VS01-015a (UPDATE sobre fila de B no afecta ninguna fila)'
    ELSE 'FALLA VT-TST-VS01-015a'
  END AS resultado FROM intento;

  WITH intento AS (
    DELETE FROM need WHERE title = 'Necesidad privada de B' RETURNING 1
  )
  SELECT CASE WHEN count(*) = 0
    THEN 'PASA  VT-TST-VS01-015b (DELETE sobre fila de B no afecta ninguna fila)'
    ELSE 'FALLA VT-TST-VS01-015b'
  END AS resultado FROM intento;
COMMIT;

-- ---------------------------------------------------------------------------
\echo 'ADR-043 — vt_app_runtime no puede ejecutar DDL ni desactivar RLS'
BEGIN;
  DO $$
  BEGIN
    BEGIN
      EXECUTE 'ALTER TABLE need DISABLE ROW LEVEL SECURITY';
      RAISE EXCEPTION 'FALLA ADR-043 — la aplicación pudo desactivar RLS';
    EXCEPTION WHEN insufficient_privilege OR wrong_object_type THEN
      RAISE NOTICE 'PASA  ADR-043 (la aplicación no puede desactivar RLS)';
    END;
  END
  $$;
COMMIT;

RESET ROLE;
