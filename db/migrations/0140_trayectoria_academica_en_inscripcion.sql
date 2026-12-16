-- =============================================================================
-- 0140 — trayectoria académica en student_enrollment (M07).
-- Requisitos: cohorte / año carrera / egreso-titulación; sólo escritura univ.
-- QUÉ HABÍA: inscripción sin año de cohorte ni nivel ni titulación esperada.
-- CÓMO SE CIERRA: columnas cohort_year, program_year, expected_graduation_year.
-- LO QUE NO SE HACE: SECURITY DEFINER; exponer PII extra a empresa (I-30).
-- CÓMO SE REVIERTE: DROP COLUMN cohort_year, program_year, expected_graduation_year;
-- =============================================================================
BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE student_enrollment
  ADD COLUMN IF NOT EXISTS cohort_year smallint,
  ADD COLUMN IF NOT EXISTS program_year smallint,
  ADD COLUMN IF NOT EXISTS expected_graduation_year smallint;

ALTER TABLE student_enrollment
  DROP CONSTRAINT IF EXISTS student_enrollment_cohort_year;
ALTER TABLE student_enrollment
  ADD CONSTRAINT student_enrollment_cohort_year
  CHECK (cohort_year IS NULL OR cohort_year BETWEEN 1990 AND 2100);

ALTER TABLE student_enrollment
  DROP CONSTRAINT IF EXISTS student_enrollment_program_year;
ALTER TABLE student_enrollment
  ADD CONSTRAINT student_enrollment_program_year
  CHECK (program_year IS NULL OR program_year BETWEEN 1 AND 15);

ALTER TABLE student_enrollment
  DROP CONSTRAINT IF EXISTS student_enrollment_expected_graduation;
ALTER TABLE student_enrollment
  ADD CONSTRAINT student_enrollment_expected_graduation
  CHECK (expected_graduation_year IS NULL OR expected_graduation_year BETWEEN 1990 AND 2100);

COMMENT ON COLUMN student_enrollment.cohort_year IS
  'Año de ingreso de la cohorte (escritura: gestor_institucional).';
COMMENT ON COLUMN student_enrollment.program_year IS
  'Año de carrera (1º, 2º, …).';
COMMENT ON COLUMN student_enrollment.expected_graduation_year IS
  'Año esperado de egreso/titulación (opcional).';

COMMIT;
