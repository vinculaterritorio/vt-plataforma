CREATE TABLE IF NOT EXISTS metrics_fact (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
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
