-- =============================================================================
-- 0128 — quien participa en un proyecto (fila en `project_organization`) puede
--        LEER ese proyecto y su propia fila de participación. D13 / M07.
--
-- QUÉ HABÍA. `project_tenant_isolation` (0012) es FOR ALL y sólo deja ver el
-- proyecto a la dueña. El SELECT de `project_organization` (0084) exige ver el
-- `project`. Medido: participante ve project=0 y po=0; el predicado de anclaje
-- (dueña OR EXISTS po) queda en 0 en HTTP.
--
-- POR QUÉ UNA COLUMNA. Si el SELECT de `project` mira `project_organization` y
-- el de `project_organization` mira `project`, PostgreSQL detecta recursión
-- infinita en las políticas (medido al ensayar). Para romper el ciclo sin
-- BYPASSRLS ni SECURITY DEFINER (LEARN-040), se denormaliza en la fila PO la
-- organización DUEÑA del proyecto (`owner_organization_id`). Así:
--   · PO se lee por `organization_id = vt_current_org()` (participante) O
--     `owner_organization_id = vt_current_org()` (dueña), sin subconsulta a
--     `project`;
--   · `project` se lee por dueña O EXISTS en PO con `organization_id` del
--     inquilino (esa lectura de PO ya no vuelve a `project`).
--
-- QUÉ HACE.
--   1. Columna `project_organization.owner_organization_id` NOT NULL, relleno
--      desde `project`, mantenida por disparador.
--   2. Parte `project` en SELECT (dueña O participa) vs escritura (sólo dueña).
--   3. SELECT de PO: participante o dueña vía la columna; escritura intacta
--      (0084: sólo la dueña).
--
-- QUÉ NO HACE. No abre escritura al participante. No deja ver filas PO ajenas.
-- No toca `project_member` ni hijos. Ventana NO FORCE sólo para el relleno.
--
-- LEARN-061. Lee y escribe filas de tablas con FORCE: `SET LOCAL row_security
-- = off` (trampa PG18) + `NO FORCE` / `FORCE` alrededor del relleno.
--
-- Idempotente: DROP IF EXISTS / ADD COLUMN IF NOT EXISTS.
-- =============================================================================

BEGIN;

SET LOCAL lock_timeout = '10s';
-- Trampa LEARN-061: con FORCE, una lectura filtrada por RLS da ERROR, no 0.
SET LOCAL row_security = off;

-- ------------------------------------------------------------------ 0. dueño
DO $propietario$
DECLARE
  ajenas text;
BEGIN
  SELECT string_agg(format('%I (de %I)', c.relname, pg_get_userbyid(c.relowner)), ', ')
    INTO ajenas
    FROM pg_class c
   WHERE c.relnamespace = 'public'::regnamespace
     AND c.relname IN ('project', 'project_organization')
     AND NOT (pg_has_role(current_user, c.relowner, 'USAGE')
              OR (SELECT r.rolsuper FROM pg_roles r WHERE r.rolname = current_user));
  IF ajenas IS NOT NULL THEN
    RAISE EXCEPTION USING
      ERRCODE = 'insufficient_privilege',
      MESSAGE = format('0128: %s no es propietario de: %s.', current_user, ajenas);
  END IF;
END
$propietario$;

-- ---------------------------------------------------- 1. columna + relleno
ALTER TABLE project_organization
  ADD COLUMN IF NOT EXISTS owner_organization_id uuid;

COMMENT ON COLUMN project_organization.owner_organization_id IS
  'Organización dueña del proyecto (project.organization_id). Denormalizada '
  'para el SELECT RLS del participante (0128 / D13) sin subconsulta a project '
  '(evita recursión de políticas). La mantiene el disparador; no la escribe la app.';

ALTER TABLE project       NO FORCE ROW LEVEL SECURITY;
ALTER TABLE project_organization NO FORCE ROW LEVEL SECURITY;

UPDATE project_organization po
   SET owner_organization_id = p.organization_id
  FROM project p
 WHERE p.id = po.project_id
   AND (po.owner_organization_id IS DISTINCT FROM p.organization_id);

DO $relleno$
DECLARE
  huerfanas int;
  nulas int;
BEGIN
  SELECT count(*) INTO huerfanas
    FROM project_organization po
   WHERE NOT EXISTS (SELECT 1 FROM project p WHERE p.id = po.project_id);
  IF huerfanas <> 0 THEN
    RAISE EXCEPTION '0128: % filas de project_organization sin project padre', huerfanas;
  END IF;
  SELECT count(*) INTO nulas
    FROM project_organization WHERE owner_organization_id IS NULL;
  IF nulas <> 0 THEN
    RAISE EXCEPTION '0128: % filas PO sin owner_organization_id tras el relleno', nulas;
  END IF;
END
$relleno$;

ALTER TABLE project_organization
  ALTER COLUMN owner_organization_id SET NOT NULL;

ALTER TABLE project_organization
  DROP CONSTRAINT IF EXISTS project_organization_owner_fk;
ALTER TABLE project_organization
  ADD CONSTRAINT project_organization_owner_fk
  FOREIGN KEY (owner_organization_id) REFERENCES organization (id);

ALTER TABLE project              FORCE ROW LEVEL SECURITY;
ALTER TABLE project_organization FORCE ROW LEVEL SECURITY;

-- ---------------------------------------------------- 2. disparador
-- Sin SECURITY DEFINER ni BYPASSRLS (LEARN-040). Quien inserta como dueña
-- VE el proyecto y el SELECT fija la columna. Quien ataca y no ve el
-- proyecto recibe NULL: se pone un provisional (organization_id de la fila)
-- para satisfacer NOT NULL; el WITH CHECK de 0084 (EXISTS project dueña)
-- responde `rechazado-rls`, no un error del disparador.
CREATE OR REPLACE FUNCTION vt_project_organization_owner_sync()
RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  duena uuid;
BEGIN
  SELECT organization_id INTO duena FROM project WHERE id = NEW.project_id;
  NEW.owner_organization_id := COALESCE(duena, NEW.organization_id);
  RETURN NEW;
END
$$;

DROP TRIGGER IF EXISTS project_organization_owner_sync ON project_organization;
CREATE TRIGGER project_organization_owner_sync
  BEFORE INSERT OR UPDATE OF project_id ON project_organization
  FOR EACH ROW EXECUTE FUNCTION vt_project_organization_owner_sync();

-- Si la dueña del proyecto cambia (raro), alinear las filas PO. Corre como
-- la dueña que actualiza `project`, que ya ve sus filas PO.
CREATE OR REPLACE FUNCTION vt_project_owner_propaga_a_po()
RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.organization_id IS DISTINCT FROM OLD.organization_id THEN
    UPDATE project_organization
       SET owner_organization_id = NEW.organization_id
     WHERE project_id = NEW.id;
  END IF;
  RETURN NEW;
END
$$;

DROP TRIGGER IF EXISTS project_owner_propaga_a_po ON project;
CREATE TRIGGER project_owner_propaga_a_po
  AFTER UPDATE OF organization_id ON project
  FOR EACH ROW EXECUTE FUNCTION vt_project_owner_propaga_a_po();

-- ------------------------------------------------------------------ project
DROP POLICY IF EXISTS project_tenant_isolation ON project;
DROP POLICY IF EXISTS project_se_lee_propia_o_participada ON project;
DROP POLICY IF EXISTS project_la_crea_la_duena ON project;
DROP POLICY IF EXISTS project_la_cambia_la_duena ON project;
DROP POLICY IF EXISTS project_la_borra_la_duena ON project;

CREATE POLICY project_se_lee_propia_o_participada ON project
  FOR SELECT
  USING (
    organization_id = vt_current_org()
    OR EXISTS (
      SELECT 1
        FROM project_organization po
       WHERE po.project_id = project.id
         AND po.organization_id = vt_current_org()
    )
  );

CREATE POLICY project_la_crea_la_duena ON project
  FOR INSERT
  WITH CHECK (organization_id = vt_current_org());

CREATE POLICY project_la_cambia_la_duena ON project
  FOR UPDATE
  USING      (organization_id = vt_current_org())
  WITH CHECK (organization_id = vt_current_org());

CREATE POLICY project_la_borra_la_duena ON project
  FOR DELETE
  USING (organization_id = vt_current_org());

-- ------------------------------------------------------ project_organization
DROP POLICY IF EXISTS project_organization_se_lee_con_su_proyecto ON project_organization;
CREATE POLICY project_organization_se_lee_con_su_proyecto ON project_organization
  FOR SELECT
  USING (
    organization_id = vt_current_org()
    OR owner_organization_id = vt_current_org()
  );

-- Escritura (0084) intacta: sigue exigiendo ver el project como dueña.
-- Tras este cambio, la dueña VE el project por organization_id; el EXISTS
-- de las políticas de escritura sigue válido.

-- ------------------------------------------------------------ postcondición
DO $$
DECLARE
  n_all int; n_sel int; n_write int;
  rls boolean; forzada boolean;
  using_expr text;
  col_ok boolean;
BEGIN
  SELECT count(*) FILTER (WHERE polcmd = '*'),
         count(*) FILTER (WHERE polcmd = 'r'),
         count(*) FILTER (WHERE polcmd IN ('a', 'w', 'd'))
    INTO n_all, n_sel, n_write
    FROM pg_policy WHERE polrelid = 'public.project'::regclass;
  SELECT relrowsecurity, relforcerowsecurity INTO rls, forzada
    FROM pg_class WHERE oid = 'public.project'::regclass;
  IF n_all <> 0 OR n_sel <> 1 OR n_write <> 3 OR NOT (rls AND forzada) THEN
    RAISE EXCEPTION '0128: project políticas mal: all=% sel=% write=% rls=% force=%',
      n_all, n_sel, n_write, rls, forzada;
  END IF;

  SELECT pg_get_expr(polqual, polrelid) INTO using_expr
    FROM pg_policy
   WHERE polrelid = 'public.project_organization'::regclass
     AND polname = 'project_organization_se_lee_con_su_proyecto'
     AND polcmd = 'r';
  IF using_expr IS NULL
     OR using_expr NOT LIKE '%owner_organization_id = vt_current_org()%'
     OR using_expr NOT LIKE '%organization_id = vt_current_org()%' THEN
    RAISE EXCEPTION '0128: SELECT de PO no usa owner+participante: %', using_expr;
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public'
       AND table_name = 'project_organization'
       AND column_name = 'owner_organization_id'
       AND is_nullable = 'NO'
  ) INTO col_ok;
  IF NOT col_ok THEN
    RAISE EXCEPTION '0128: falta owner_organization_id NOT NULL';
  END IF;
END
$$;

COMMIT;
