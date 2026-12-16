-- =============================================================================
-- 0139 — horas y semanas en oportunidad de empresa (M07).
-- Requisitos: plan M07 horas↔jornadas; hours_required ya en supply (0130).
-- QUÉ HABÍA: la empresa no podía declarar horas/semanas en la oportunidad.
-- CÓMO SE CIERRA: columnas hours_required y duration_weeks en internship_opportunity.
-- LO QUE NO SE HACE: SECURITY DEFINER; cambiar CHECKs de supply.
-- CÓMO SE REVIERTE: DROP COLUMN hours_required, duration_weeks;
-- =============================================================================
BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE internship_opportunity
  ADD COLUMN IF NOT EXISTS hours_required integer,
  ADD COLUMN IF NOT EXISTS duration_weeks integer;

ALTER TABLE internship_opportunity
  DROP CONSTRAINT IF EXISTS internship_opportunity_horas;
ALTER TABLE internship_opportunity
  ADD CONSTRAINT internship_opportunity_horas
  CHECK (hours_required IS NULL OR hours_required BETWEEN 1 AND 3000);

ALTER TABLE internship_opportunity
  DROP CONSTRAINT IF EXISTS internship_opportunity_duracion;
ALTER TABLE internship_opportunity
  ADD CONSTRAINT internship_opportunity_duracion
  CHECK (duration_weeks IS NULL OR duration_weeks BETWEEN 1 AND 104);

COMMENT ON COLUMN internship_opportunity.hours_required IS
  'Horas de la práctica. UI: jornadas = horas/8; semanas sugeridas = ceil(horas/40).';

COMMIT;
