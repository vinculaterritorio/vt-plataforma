-- =============================================================================
-- 0130 — la oferta de prácticas se declara por carrera y período (M07, B1).
-- Requisitos: pedido del dueño 15-12-2026; D17, D18; VT-M07-RF-002.
-- QUÉ HABÍA: cupos inexistentes; oportunidad sin área ni dirección a carreras.
-- CÓMO SE CIERRA: internship_supply (rango), host_area/unit_id, N:M a carreras
--   y taxonomía. No toca internship_application ni políticas de opportunity.
-- LO QUE NO SE HACE: SECURITY DEFINER, BYPASSRLS; DELETE en supply.
-- CÓMO SE REVIERTE: DROP tablas nuevas; DROP COLUMN host_area, unit_id.
-- =============================================================================
BEGIN;
SET LOCAL lock_timeout = '5s';
-- rls-no-aplica: unit_id y host_area nacen NULL en esta migración; las FK nuevas
-- no tienen filas de inquilino que validar. Apagar row_security bajo FORCE RLS
-- aborta el ALTER en PostgreSQL 18 (mismo patrón que 0119).

CREATE TABLE IF NOT EXISTS internship_supply (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  program_id       uuid NOT NULL,
  organization_id  uuid NOT NULL REFERENCES organization(id),
  period           text NOT NULL,
  kinds            text[] NOT NULL,
  students_min     integer NOT NULL,
  students_max     integer NOT NULL,
  duration_weeks   integer,
  hours_required   integer,
  starts_from      date,
  conditions       text,
  visibility       text NOT NULL DEFAULT 'ecosistema',
  status           text NOT NULL DEFAULT 'borrador',
  published_by     uuid REFERENCES vt_identity(id),
  published_at     timestamptz,
  created_by       uuid REFERENCES vt_identity(id),
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT internship_supply_de_su_carrera
    FOREIGN KEY (program_id, organization_id) REFERENCES academic_program (id, organization_id),
  CONSTRAINT internship_supply_period CHECK (period ~ '^[0-9]{4}(-[12])?$'),
  CONSTRAINT internship_supply_kinds CHECK (
    cardinality(kinds) >= 1
    AND kinds <@ ARRAY['practica','tesis','memoria','pasantia']::text[]),
  CONSTRAINT internship_supply_rango CHECK (students_min >= 1 AND students_max >= students_min),
  CONSTRAINT internship_supply_duracion CHECK (duration_weeks IS NULL OR duration_weeks BETWEEN 1 AND 104),
  CONSTRAINT internship_supply_horas CHECK (hours_required IS NULL OR hours_required BETWEEN 1 AND 3000),
  CONSTRAINT internship_supply_visibility_check
    CHECK (visibility = ANY (ARRAY['ecosistema','privada'])),
  CONSTRAINT internship_supply_status_check
    CHECK (status = ANY (ARRAY['borrador','publicada','cerrada'])),
  CONSTRAINT internship_supply_publicacion_con_sello CHECK (
    (status = 'borrador') = (published_by IS NULL AND published_at IS NULL)),
  CONSTRAINT internship_supply_unica UNIQUE (program_id, period)
);
CREATE INDEX IF NOT EXISTS internship_supply_publicada_idx
  ON internship_supply (period) WHERE status = 'publicada';

ALTER TABLE internship_supply ENABLE ROW LEVEL SECURITY;
ALTER TABLE internship_supply FORCE  ROW LEVEL SECURITY;
CREATE POLICY internship_supply_propia ON internship_supply
  USING (organization_id = vt_current_org())
  WITH CHECK (organization_id = vt_current_org());
CREATE POLICY internship_supply_publicada_lectura ON internship_supply
  FOR SELECT USING (status = 'publicada' AND visibility = 'ecosistema'
                    AND organization_id <> vt_current_org());

ALTER TABLE internship_opportunity ADD COLUMN IF NOT EXISTS host_area text;
ALTER TABLE internship_opportunity ADD COLUMN IF NOT EXISTS unit_id uuid;
ALTER TABLE internship_opportunity DROP CONSTRAINT IF EXISTS internship_opportunity_id_por_organizacion;
ALTER TABLE internship_opportunity ADD CONSTRAINT internship_opportunity_id_por_organizacion
  UNIQUE (id, organization_id);
ALTER TABLE internship_opportunity DROP CONSTRAINT IF EXISTS internship_opportunity_unidad_propia;
ALTER TABLE internship_opportunity ADD CONSTRAINT internship_opportunity_unidad_propia
  FOREIGN KEY (unit_id, organization_id) REFERENCES unit (id, organization_id);
ALTER TABLE internship_opportunity DROP CONSTRAINT IF EXISTS internship_opportunity_area;
ALTER TABLE internship_opportunity ADD CONSTRAINT internship_opportunity_area
  CHECK (host_area IS NULL OR length(btrim(host_area)) BETWEEN 2 AND 120);

CREATE TABLE IF NOT EXISTS internship_opportunity_program (
  opportunity_id  uuid NOT NULL,
  organization_id uuid NOT NULL,
  program_id      uuid NOT NULL REFERENCES academic_program(id),
  added_by        uuid REFERENCES vt_identity(id),
  added_at        timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (opportunity_id, program_id),
  CONSTRAINT internship_opportunity_program_de_su_oportunidad
    FOREIGN KEY (opportunity_id, organization_id)
    REFERENCES internship_opportunity (id, organization_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS internship_opportunity_program_carrera_idx
  ON internship_opportunity_program (program_id);

CREATE TABLE IF NOT EXISTS internship_opportunity_area (
  opportunity_id  uuid NOT NULL,
  organization_id uuid NOT NULL,
  taxonomy_id     uuid NOT NULL REFERENCES capability_taxonomy(id),
  added_by        uuid REFERENCES vt_identity(id),
  added_at        timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (opportunity_id, taxonomy_id),
  CONSTRAINT internship_opportunity_area_de_su_oportunidad
    FOREIGN KEY (opportunity_id, organization_id)
    REFERENCES internship_opportunity (id, organization_id) ON DELETE CASCADE
);

ALTER TABLE internship_opportunity_program ENABLE ROW LEVEL SECURITY;
ALTER TABLE internship_opportunity_program FORCE  ROW LEVEL SECURITY;
ALTER TABLE internship_opportunity_area    ENABLE ROW LEVEL SECURITY;
ALTER TABLE internship_opportunity_area    FORCE  ROW LEVEL SECURITY;

CREATE POLICY internship_opportunity_program_lectura ON internship_opportunity_program
  FOR SELECT USING (EXISTS (SELECT 1 FROM internship_opportunity o WHERE o.id = opportunity_id));
CREATE POLICY internship_opportunity_program_escritura ON internship_opportunity_program
  FOR INSERT WITH CHECK (organization_id = vt_current_org());
CREATE POLICY internship_opportunity_program_retiro ON internship_opportunity_program
  FOR DELETE USING (organization_id = vt_current_org());
CREATE POLICY internship_opportunity_area_lectura ON internship_opportunity_area
  FOR SELECT USING (EXISTS (SELECT 1 FROM internship_opportunity o WHERE o.id = opportunity_id));
CREATE POLICY internship_opportunity_area_escritura ON internship_opportunity_area
  FOR INSERT WITH CHECK (organization_id = vt_current_org());
CREATE POLICY internship_opportunity_area_retiro ON internship_opportunity_area
  FOR DELETE USING (organization_id = vt_current_org());

GRANT SELECT, INSERT, UPDATE ON internship_supply TO vt_app_runtime;
GRANT SELECT, INSERT, DELETE ON internship_opportunity_program, internship_opportunity_area TO vt_app_runtime;
DROP TRIGGER IF EXISTS internship_supply_solo_universidad ON internship_supply;
CREATE TRIGGER internship_supply_solo_universidad
  BEFORE INSERT OR UPDATE OF organization_id ON internship_supply
  FOR EACH ROW EXECUTE FUNCTION vt_organizacion_es_universidad();
COMMIT;
