-- 0003_roles_rls.sql
-- Roles de base de datos y Row Level Security (ADR-042, ADR-043)
-- Requisitos: VT-SEC-TEN-001, VT-SEC-TEN-004, VT-SEC-ADM-003 (todos P0)
-- Y VT-REQ-ARCH-003 (P0), «mantener una sola base de producto configurable y no
-- codebases por cliente o región»: RLS es lo que lo hace posible. Lo que cambia
-- entre organizaciones son DATOS filtrados por política, no ramas de código; en
-- todo el repositorio no hay una sola bifurcación por cliente. Sin aislamiento en
-- la base, la alternativa habría sido un despliegue por institución.
--
-- Y VT-SEC-IAM-002 (P0), «mínimo privilegio a usuarios, roles y servicios»: es
-- la línea de abajo —sin superusuario y sin BYPASSRLS— más los GRANT por tabla
-- que formaliza 0004. La aplicación no puede evadir sus propias políticas.
-- Ejecutar como vt_migrator. Las tablas quedan bajo su propiedad, por eso se usa FORCE.

BEGIN;

-- ---------------------------------------------------------------- roles
-- Sin superusuario y sin BYPASSRLS: la aplicación no puede evadir las políticas.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'vt_app_runtime') THEN
    CREATE ROLE vt_app_runtime NOLOGIN NOBYPASSRLS;
  END IF;
END
$$;

GRANT USAGE ON SCHEMA public TO vt_app_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON need, challenge TO vt_app_runtime;
GRANT SELECT ON organization, membership, vt_identity, person, authentication_identity TO vt_app_runtime;
-- La auditoría es append-only: sin UPDATE ni DELETE (VT-SEC-AUD-001).
GRANT SELECT, INSERT ON audit_event TO vt_app_runtime;
GRANT USAGE, SELECT ON SEQUENCE audit_event_id_seq TO vt_app_runtime;

-- ------------------------------------------------- contexto de transacción
-- Devuelve la organización activa. NULL si no se fijó contexto: la política
-- entonces no deja pasar ninguna fila (fallo seguro, ADR-042).
-- VOLATILE (no STABLE) porque lee current_setting() que cambia entre transactions.
-- STABLE hace cachear el resultado, rompiendo RLS si set_config() cambia el setting.
CREATE OR REPLACE FUNCTION vt_current_org() RETURNS uuid
LANGUAGE sql VOLATILE AS $$
  SELECT NULLIF(current_setting('vt.organization_id', true), '')::uuid
$$;

-- ------------------------------------------------------------- políticas
ALTER TABLE need        ENABLE ROW LEVEL SECURITY;
ALTER TABLE need        FORCE  ROW LEVEL SECURITY;
ALTER TABLE challenge   ENABLE ROW LEVEL SECURITY;
ALTER TABLE challenge   FORCE  ROW LEVEL SECURITY;
ALTER TABLE audit_event ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_event FORCE  ROW LEVEL SECURITY;

-- USING controla lo que se puede leer, actualizar y borrar.
-- WITH CHECK impide escribir filas atribuidas a otra organización.
CREATE POLICY need_tenant_isolation ON need
  USING      (organization_id = vt_current_org())
  WITH CHECK (organization_id = vt_current_org());

CREATE POLICY challenge_tenant_isolation ON challenge
  USING      (organization_id = vt_current_org())
  WITH CHECK (organization_id = vt_current_org());

CREATE POLICY audit_tenant_isolation ON audit_event
  USING      (organization_id = vt_current_org())
  WITH CHECK (organization_id = vt_current_org());

COMMIT;
