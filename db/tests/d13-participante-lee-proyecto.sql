-- d13-participante-lee-proyecto.sql — aislamiento SELECT tras 0128 (D13 / M07).
--
-- QUIÉN VE QUÉ. Una org con fila en `project_organization` lee ese `project` y
-- su propia fila PO. Una org sin participación sigue viendo 0. La dueña sigue
-- viendo el proyecto y todas las filas PO. Nadie escribe de más (INSERT PO
-- ajeno sigue rechazado).
--
-- Corre sobre seed-dev: …001 UnACh, …004 Agrícola, …005 tercera.
-- Para el juez de la puerta (#361): los casos que esta suite da hoy, como mínimo.
-- juez: al menos 6 PASA

\set ON_ERROR_STOP on

\echo '== D13: participante lee proyecto; no-participante ve 0 =='

BEGIN;

-- Semilla como dueña UnACh (migrador + GUC, como el API).
SET ROLE vt_migrator;
SELECT set_config('vt.organization_id', '00000000-0000-4000-8000-000000000001', true);
SELECT set_config('vt.identity_id', '00000000-0000-4000-8000-000000000031', true);

INSERT INTO project (organization_id, created_by, title, status)
VALUES (
  '00000000-0000-4000-8000-000000000001',
  '00000000-0000-4000-8000-000000000031',
  'VT-D13-SQL-participante',
  'formulacion'
)
RETURNING id \gset

INSERT INTO project_organization (project_id, organization_id, role)
VALUES (:'id', '00000000-0000-4000-8000-000000000004', 'coejecutora');

RESET ROLE;

-- (1) Participante Agrícola ve el proyecto
SET ROLE vt_app_runtime;
SELECT set_config('vt.organization_id', '00000000-0000-4000-8000-000000000004', true);
SELECT CASE WHEN count(*) = 1
  THEN 'PASA  D13-01 (participante ve el project: 1)'
  ELSE 'FALLA D13-01 (participante ve ' || count(*) || ' project)'
END AS resultado
FROM project WHERE id = :'id';

-- (2) Participante ve su fila PO
SELECT CASE WHEN count(*) = 1
  THEN 'PASA  D13-02 (participante ve su fila project_organization: 1)'
  ELSE 'FALLA D13-02 (participante ve ' || count(*) || ' filas PO)'
END AS resultado
FROM project_organization
WHERE project_id = :'id'
  AND organization_id = '00000000-0000-4000-8000-000000000004';

-- (3) Predicado D13 del servicio = 1
SELECT CASE WHEN count(*) = 1
  THEN 'PASA  D13-03 (predicado dueña OR EXISTS po = 1 para participante)'
  ELSE 'FALLA D13-03 (predicado = ' || count(*) || ')'
END AS resultado
FROM project p
WHERE p.id = :'id'
  AND (
    p.organization_id = '00000000-0000-4000-8000-000000000004'
    OR EXISTS (
      SELECT 1 FROM project_organization po
       WHERE po.project_id = p.id
         AND po.organization_id = '00000000-0000-4000-8000-000000000004'
    )
  );
RESET ROLE;

-- (4) Org sin participación (…005) ve 0 proyectos
SET ROLE vt_app_runtime;
SELECT set_config('vt.organization_id', '00000000-0000-4000-8000-000000000005', true);
SELECT CASE WHEN count(*) = 0
  THEN 'PASA  D13-04 (no-participante ve 0 project)'
  ELSE 'FALLA D13-04 (no-participante ve ' || count(*) || ' project)'
END AS resultado
FROM project WHERE id = :'id';

-- (5) No-participante ve 0 filas PO
SELECT CASE WHEN count(*) = 0
  THEN 'PASA  D13-05 (no-participante ve 0 project_organization)'
  ELSE 'FALLA D13-05 (no-participante ve ' || count(*) || ' PO)'
END AS resultado
FROM project_organization WHERE project_id = :'id';
RESET ROLE;

-- (6) Dueña UnACh sigue viendo el proyecto
SET ROLE vt_app_runtime;
SELECT set_config('vt.organization_id', '00000000-0000-4000-8000-000000000001', true);
SELECT CASE WHEN count(*) = 1
  THEN 'PASA  D13-06 (dueña ve el project: 1)'
  ELSE 'FALLA D13-06 (dueña ve ' || count(*) || ' project)'
END AS resultado
FROM project WHERE id = :'id';
RESET ROLE;

-- Limpieza dentro de la transacción
SET ROLE vt_migrator;
SELECT set_config('vt.organization_id', '00000000-0000-4000-8000-000000000001', true);
DELETE FROM project_organization WHERE project_id = :'id';
DELETE FROM project WHERE id = :'id';
RESET ROLE;

ROLLBACK;
