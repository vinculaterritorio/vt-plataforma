-- =============================================================================
-- 0131 — la universidad registra a su estudiante, con consentimiento (M07, B2).
-- Requisitos: D14 opción A, D19; cierra D1/D3/I-30 junto con 0132.
-- QUÉ HABÍA: postulación cerrada (I-30); sin inscripción ni consentimiento.
-- CÓMO SE CIERRA: student_enrollment (persona + carrera + período + sello).
-- LO QUE NO SE HACE: columnas en internship_application; menores; RUT; FK a
--   file_asset (CHECK 0107 no admite student_enrollment — ver SUPUESTOS B0).
-- CÓMO SE REVIERTE: DROP TABLE student_enrollment;
-- =============================================================================
BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE TABLE IF NOT EXISTS student_enrollment (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id  uuid NOT NULL REFERENCES organization(id),
  person_id        uuid NOT NULL REFERENCES person(id),
  program_id       uuid NOT NULL,
  period           text NOT NULL,
  status           text NOT NULL DEFAULT 'disponible',
  consent_recorded_by uuid REFERENCES vt_identity(id),
  consent_recorded_at timestamptz,
  -- Evidencia opcional (M09). Sin FK: file_asset no admite este subject aún.
  consent_evidence_file_id uuid,
  is_minor         boolean NOT NULL DEFAULT false,
  withdrawn_at     timestamptz,
  created_by       uuid REFERENCES vt_identity(id),
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT student_enrollment_de_su_carrera
    FOREIGN KEY (program_id, organization_id) REFERENCES academic_program (id, organization_id),
  CONSTRAINT student_enrollment_period CHECK (period ~ '^[0-9]{4}(-[12])?$'),
  CONSTRAINT student_enrollment_status_check
    CHECK (status = ANY (ARRAY['disponible','en_practica','finalizada','retirada'])),
  CONSTRAINT student_enrollment_disponible_con_consentimiento CHECK (
    status <> 'disponible' OR (consent_recorded_by IS NOT NULL AND consent_recorded_at IS NOT NULL)),
  CONSTRAINT student_enrollment_retiro CHECK ((status = 'retirada') = (withdrawn_at IS NOT NULL)),
  CONSTRAINT student_enrollment_sin_menores CHECK (NOT is_minor),
  CONSTRAINT student_enrollment_unica UNIQUE (organization_id, person_id, program_id, period)
);
CREATE INDEX IF NOT EXISTS student_enrollment_persona_idx
  ON student_enrollment (person_id, organization_id) WHERE status = 'disponible';

DROP TRIGGER IF EXISTS student_enrollment_solo_universidad ON student_enrollment;
CREATE TRIGGER student_enrollment_solo_universidad
  BEFORE INSERT OR UPDATE OF organization_id ON student_enrollment
  FOR EACH ROW EXECUTE FUNCTION vt_organizacion_es_universidad();

ALTER TABLE student_enrollment ENABLE ROW LEVEL SECURITY;
ALTER TABLE student_enrollment FORCE  ROW LEVEL SECURITY;

CREATE POLICY student_enrollment_propia ON student_enrollment
  USING (organization_id = vt_current_org())
  WITH CHECK (organization_id = vt_current_org());

CREATE POLICY student_enrollment_contraparte_lectura ON student_enrollment
  FOR SELECT USING (EXISTS (
    SELECT 1 FROM internship_application a
      JOIN internship_opportunity o ON o.id = a.opportunity_id
     WHERE a.applicant_person_id = student_enrollment.person_id
       AND a.applicant_organization_id = student_enrollment.organization_id
       AND o.organization_id = vt_current_org()));

GRANT SELECT, INSERT, UPDATE ON student_enrollment TO vt_app_runtime;
COMMIT;
