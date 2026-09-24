-- Drop if exists to handle migration errors
DROP TABLE IF EXISTS metrics_fact CASCADE;

CREATE TABLE metrics_fact (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  metric_key VARCHAR(100) NOT NULL,
  metric_value NUMERIC NOT NULL,
  measurement_date DATE NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(organization_id, metric_key, measurement_date)
);

ALTER TABLE metrics_fact ENABLE ROW LEVEL SECURITY;

CREATE POLICY metrics_fact_org_isolation ON metrics_fact
  USING (organization_id = vt_current_org());

CREATE INDEX idx_metrics_fact_org_date ON metrics_fact(organization_id, measurement_date DESC);

INSERT INTO schema_migration (nombre, sello, aplicada_en)
VALUES ('0066_metrics_fact.sql', '0', NOW()) ON CONFLICT DO NOTHING;
