-- 0010_organization_create.sql
-- Alta de organización (R-3 residual de C-16). Capacidad platform_admin;
-- no es membership.role. Cero seed GORE/CORFO/SERCOTEC (P-26 intacta).
-- kind = destil 0001:41-42. Ejecutar como vt_migrator.

BEGIN;

ALTER TABLE organization
  DROP CONSTRAINT IF EXISTS organization_kind_check;

ALTER TABLE organization
  ADD CONSTRAINT organization_kind_check
  CHECK (kind IN ('universidad', 'empresa', 'estado', 'operador'));

GRANT INSERT ON organization TO vt_app_runtime;

-- Un solo puesto de plataforma: dos identidades no pueden reclamar a la vez.
CREATE UNIQUE INDEX IF NOT EXISTS platform_admin_singleton
  ON platform_admin ((true));

COMMIT;
