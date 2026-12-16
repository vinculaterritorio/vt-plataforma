-- =============================================================================
-- 0129 — la universidad declara sus carreras (M07, Oleada B, fase B1).
-- Requisitos: pedido del dueño 15-12-2026 (punto 2); VT-M07-RF-002; D16, D25.
-- QUÉ HABÍA: ninguna tabla de carreras ni programas (G2 del informe M07).
-- CÓMO SE CIERRA: catálogo PROPIO de cada universidad (D16), sin personas.
-- LO QUE NO SE HACE: ni SECURITY DEFINER, ni BYPASSRLS, ni DELETE.
-- CÓMO SE REVIERTE: DROP TABLE academic_program; DROP FUNCTION vt_organizacion_es_universidad.
-- =============================================================================
BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE TABLE IF NOT EXISTS academic_program (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organization(id),
  -- Facultad o escuela, si la universidad la modeló en M01. Opcional.
  unit_id         uuid,
  name            text NOT NULL,
  level           text NOT NULL,
  campus          text,
  -- Área disciplinar común (M02): es lo que cruza el matching.
  taxonomy_id     uuid REFERENCES capability_taxonomy(id),
  status          text NOT NULL DEFAULT 'activa',
  created_by      uuid REFERENCES vt_identity(id),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT academic_program_nombre CHECK (length(btrim(name)) >= 3),
  CONSTRAINT academic_program_level_check
    CHECK (level = ANY (ARRAY['tecnico','profesional','postgrado'])),
  CONSTRAINT academic_program_status_check
    CHECK (status = ANY (ARRAY['activa','archivada'])),
  CONSTRAINT academic_program_id_por_organizacion UNIQUE (id, organization_id),
  -- La unidad, si la hay, es de la MISMA universidad (patrón 0038).
  CONSTRAINT academic_program_unidad_propia
    FOREIGN KEY (unit_id, organization_id) REFERENCES unit (id, organization_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS academic_program_nombre_unico
  ON academic_program (organization_id, lower(btrim(name)), COALESCE(lower(btrim(campus)), ''));

-- Sólo una universidad declara carreras (patrón 0120). INVOKER + search_path.
CREATE OR REPLACE FUNCTION vt_organizacion_es_universidad() RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $fn$
DECLARE v_kind text;
BEGIN
  SELECT o.kind INTO v_kind FROM public.organization o WHERE o.id = NEW.organization_id;
  IF v_kind IS DISTINCT FROM 'universidad' THEN
    RAISE EXCEPTION 'sólo una universidad declara esto'
      USING ERRCODE = '23514', CONSTRAINT = 'm07_solo_universidad';
  END IF;
  RETURN NEW;
END $fn$;

COMMENT ON FUNCTION vt_organizacion_es_universidad() IS
  'Disparador M07 Oleada B: la fila sólo nace o muda de organización si esa '
  'organización es kind = universidad. De invocador (patrón 0120).';

DROP TRIGGER IF EXISTS academic_program_solo_universidad ON academic_program;
CREATE TRIGGER academic_program_solo_universidad
  BEFORE INSERT OR UPDATE OF organization_id ON academic_program
  FOR EACH ROW EXECUTE FUNCTION vt_organizacion_es_universidad();

ALTER TABLE academic_program ENABLE ROW LEVEL SECURITY;
ALTER TABLE academic_program FORCE  ROW LEVEL SECURITY;

-- La gobierna su universidad...
CREATE POLICY academic_program_propia ON academic_program
  USING (organization_id = vt_current_org())
  WITH CHECK (organization_id = vt_current_org());
-- ...y las ACTIVAS las lee el ecosistema: una carrera no es dato personal y
-- la empresa necesita verla para dirigir su oportunidad.
CREATE POLICY academic_program_activa_lectura ON academic_program
  FOR SELECT USING (status = 'activa' AND organization_id <> vt_current_org());

GRANT SELECT, INSERT, UPDATE ON academic_program TO vt_app_runtime;
COMMIT;
