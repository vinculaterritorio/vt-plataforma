-- =============================================================================
-- 0138 — marco de prácticas univ↔empresa (M07, #478).
-- Requisitos: D1; policies 0137; issue #478.
-- QUÉ HABÍA: sin relación explícita de marco; mercado abierto sólo por convención.
-- CÓMO SE CIERRA: internship_framework + framework_id opcional en oportunidad.
-- LO QUE NO SE HACE: SECURITY DEFINER, BYPASSRLS, USING (true) en escritura.
-- CÓMO SE REVIERTE: DROP COLUMN framework_id; DROP TABLE internship_framework;
-- =============================================================================
BEGIN;
SET LOCAL lock_timeout = '5s';
-- #339: al añadir FK y políticas hay que ver el esquema entero; sin esto
-- vt_migrator valida a ciegas bajo RLS.
SET LOCAL row_security = off;

CREATE TABLE IF NOT EXISTS internship_framework (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  university_organization_id uuid NOT NULL REFERENCES organization(id),
  company_organization_id uuid NOT NULL REFERENCES organization(id),
  agreement_id uuid REFERENCES agreement(id),
  status text NOT NULL DEFAULT 'vigente',
  notes text,
  created_by uuid REFERENCES vt_identity(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT internship_framework_status_check
    CHECK (status = ANY (ARRAY['borrador','vigente','terminado'])),
  CONSTRAINT internship_framework_distintas
    CHECK (university_organization_id <> company_organization_id),
  CONSTRAINT internship_framework_unica
    UNIQUE (university_organization_id, company_organization_id)
);

COMMENT ON TABLE internship_framework IS
  'M07 #478: marco de prácticas entre una universidad y una empresa (cupos dirigidos).';

CREATE INDEX IF NOT EXISTS internship_framework_univ_idx
  ON internship_framework (university_organization_id, status);
CREATE INDEX IF NOT EXISTS internship_framework_emp_idx
  ON internship_framework (company_organization_id, status);

ALTER TABLE internship_framework ENABLE ROW LEVEL SECURITY;
ALTER TABLE internship_framework FORCE ROW LEVEL SECURITY;

-- Lectura: cualquiera de las dos organizaciones del marco.
DROP POLICY IF EXISTS internship_framework_lectura ON internship_framework;
CREATE POLICY internship_framework_lectura ON internship_framework
  FOR SELECT
  USING (
    university_organization_id = vt_current_org()
    OR company_organization_id = vt_current_org()
  );

-- Alta/cambio: la org activa debe ser una de las dos partes.
DROP POLICY IF EXISTS internship_framework_escribe ON internship_framework;
CREATE POLICY internship_framework_escribe ON internship_framework
  FOR ALL
  USING (
    university_organization_id = vt_current_org()
    OR company_organization_id = vt_current_org()
  )
  WITH CHECK (
    university_organization_id = vt_current_org()
    OR company_organization_id = vt_current_org()
  );

GRANT SELECT, INSERT, UPDATE ON internship_framework TO vt_app_runtime;

ALTER TABLE internship_opportunity
  ADD COLUMN IF NOT EXISTS framework_id uuid REFERENCES internship_framework(id);

CREATE INDEX IF NOT EXISTS internship_opportunity_framework_idx
  ON internship_opportunity (framework_id)
  WHERE framework_id IS NOT NULL;

COMMIT;
