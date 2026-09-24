-- Drop if exists to handle migration errors
DROP TABLE IF EXISTS metric_aggregates CASCADE;

CREATE TABLE metric_aggregates (
  organization_id UUID PRIMARY KEY REFERENCES organization(id) ON DELETE CASCADE,
  total_needs INT DEFAULT 0,
  total_challenges INT DEFAULT 0,
  total_users INT DEFAULT 0,
  average_resolution_time INT DEFAULT 0,
  last_updated TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE metric_aggregates ENABLE ROW LEVEL SECURITY;

CREATE POLICY metric_aggregates_org_isolation ON metric_aggregates
  USING (organization_id = vt_current_org());

INSERT INTO schema_migration (nombre, sello, aplicada_en)
VALUES ('0067_metric_aggregates.sql', '0', NOW()) ON CONFLICT DO NOTHING;
