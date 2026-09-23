CREATE TABLE IF NOT EXISTS metric_aggregates (
  organization_id UUID PRIMARY KEY REFERENCES organizations(id) ON DELETE CASCADE,
  total_needs INT DEFAULT 0,
  total_challenges INT DEFAULT 0,
  total_users INT DEFAULT 0,
  average_resolution_time INT DEFAULT 0,
  last_updated TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE metric_aggregates ENABLE ROW LEVEL SECURITY;

CREATE POLICY metric_aggregates_org_isolation ON metric_aggregates
  USING (organization_id = vt_current_org());
