-- H-010 WORKAROUND: Context table para RLS (sin GUC registration)
-- Reemplaza set_config('vt.organization_id') con tabla session-scoped

CREATE TABLE IF NOT EXISTS _session_context (
  session_id TEXT PRIMARY KEY,
  organization_id UUID NOT NULL,
  set_at TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE _session_context ENABLE ROW LEVEL SECURITY;
-- No RLS en esta tabla (es de control)

-- Grant permissions to runtime role (H-010 insert/update context for each tx)
GRANT SELECT, INSERT, UPDATE ON _session_context TO vt_app_runtime;

-- Función simplificada de contexto
CREATE OR REPLACE FUNCTION vt_current_org_v2() RETURNS uuid AS $$
  SELECT organization_id FROM _session_context 
  WHERE session_id = current_setting('vt.session_id', true) 
  LIMIT 1
$$ LANGUAGE SQL STABLE;

-- Actualizar políticas para usar v2
DROP POLICY IF EXISTS need_tenant_isolation ON need;
CREATE POLICY need_tenant_isolation ON need
  USING      (organization_id = vt_current_org_v2())
  WITH CHECK (organization_id = vt_current_org_v2());

DROP POLICY IF EXISTS challenge_tenant_isolation ON challenge;
CREATE POLICY challenge_tenant_isolation ON challenge
  USING      (organization_id = vt_current_org_v2())
  WITH CHECK (organization_id = vt_current_org_v2());

DROP POLICY IF EXISTS audit_event_tenant_isolation ON audit_event;
CREATE POLICY audit_event_tenant_isolation ON audit_event
  USING      (organization_id = vt_current_org_v2())
  WITH CHECK (organization_id = vt_current_org_v2());

COMMENT ON TABLE _session_context IS 'H-010 workaround: session-scoped context for RLS, avoids GUC registration';
