-- =============================================================================
-- 0137 — políticas de prácticas M07 (súper admin).
-- Requisitos: D1 multicanal 16-12-2026; issue #477.
-- QUÉ HABÍA: canales A/B/C fijos en código (I-30/D14) sin interruptor de plataforma.
-- CÓMO SE CIERRA: fila única internship_policy; lectura runtime; escritura platform_admin.
-- LO QUE NO SE HACE: SECURITY DEFINER, BYPASSRLS, USING (true) en escritura.
-- CÓMO SE REVIERTE: DROP TABLE internship_policy;
-- =============================================================================
BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE TABLE IF NOT EXISTS internship_policy (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  allow_university_apply boolean NOT NULL DEFAULT true,
  allow_company_register boolean NOT NULL DEFAULT true,
  allow_student_apply boolean NOT NULL DEFAULT false,
  open_market_without_framework boolean NOT NULL DEFAULT true,
  require_framework_for_directed_slots boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES vt_identity(id)
);

COMMENT ON TABLE internship_policy IS
  'M07 #477: interruptores de canal (A/B/C) y mercado/marco. Una sola fila (id=1).';

INSERT INTO internship_policy (id) VALUES (1)
  ON CONFLICT (id) DO NOTHING;

ALTER TABLE internship_policy ENABLE ROW LEVEL SECURITY;
ALTER TABLE internship_policy FORCE ROW LEVEL SECURITY;

-- Lectura: cualquier sesión del runtime (apply/listados leen flags).
DROP POLICY IF EXISTS internship_policy_lectura ON internship_policy;
CREATE POLICY internship_policy_lectura ON internship_policy
  FOR SELECT
  USING (true);

-- Escritura: sólo identidad en platform_admin.
DROP POLICY IF EXISTS internship_policy_escribe_plataforma ON internship_policy;
CREATE POLICY internship_policy_escribe_plataforma ON internship_policy
  FOR UPDATE
  USING (EXISTS (
    SELECT 1 FROM platform_admin pa
     WHERE pa.vt_identity_id = NULLIF(current_setting('vt.identity_id', true), '')::uuid
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM platform_admin pa
     WHERE pa.vt_identity_id = NULLIF(current_setting('vt.identity_id', true), '')::uuid
  ));

GRANT SELECT, UPDATE ON internship_policy TO vt_app_runtime;

COMMIT;
