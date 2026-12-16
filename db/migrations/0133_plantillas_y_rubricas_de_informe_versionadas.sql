-- =============================================================================
-- 0133 — plantillas y rúbricas de informe versionadas (M07, B3).
-- Requisitos: D21 (vigente inmutable → nueva versión), D25 (sólo universidad).
-- QUÉ HABÍA: sin plantilla ni criterios; la evaluación no tenía molde.
-- CÓMO SE CIERRA: internship_report_template + internship_rubric_criterion.
-- LO QUE NO SE HACE: informes (0134); IA (B4); asistencia aparte (D22 = campo).
-- CÓMO SE REVIERTE: DROP TABLE internship_rubric_criterion, internship_report_template;
-- =============================================================================
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL row_security = off;

CREATE TABLE IF NOT EXISTS internship_report_template (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id  uuid NOT NULL REFERENCES organization(id),
  program_id       uuid,
  code             text NOT NULL,
  version          integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  title            text NOT NULL CHECK (char_length(btrim(title)) >= 3),
  audience         text NOT NULL CHECK (audience = ANY (ARRAY['empresa','universidad'])),
  report_kind      text NOT NULL CHECK (report_kind = ANY (ARRAY['parcial','final'])),
  sections         jsonb NOT NULL DEFAULT '[]'::jsonb,
  includes_attendance boolean NOT NULL DEFAULT true,
  status           text NOT NULL DEFAULT 'borrador'
                   CHECK (status = ANY (ARRAY['borrador','vigente','retirada'])),
  published_by     uuid REFERENCES vt_identity(id),
  published_at     timestamptz,
  created_by       uuid REFERENCES vt_identity(id),
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT internship_report_template_carrera
    FOREIGN KEY (program_id, organization_id) REFERENCES academic_program (id, organization_id),
  CONSTRAINT internship_report_template_unica
    UNIQUE (organization_id, code, version),
  CONSTRAINT internship_report_template_id_org UNIQUE (id, organization_id),
  CONSTRAINT internship_report_template_sello_publicacion CHECK (
    (status = 'borrador' AND published_by IS NULL AND published_at IS NULL)
    OR (status <> 'borrador' AND published_by IS NOT NULL AND published_at IS NOT NULL)
  ),
  CONSTRAINT internship_report_template_secciones CHECK (
    jsonb_typeof(sections) = 'array'
    AND jsonb_array_length(sections) BETWEEN 1 AND 30
  )
);

CREATE TABLE IF NOT EXISTS internship_rubric_criterion (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  template_id      uuid NOT NULL,
  organization_id  uuid NOT NULL,
  code             text NOT NULL,
  label            text NOT NULL CHECK (char_length(btrim(label)) >= 3),
  descriptor       text,
  weight           numeric(5,2) NOT NULL CHECK (weight > 0 AND weight <= 100),
  position         integer NOT NULL DEFAULT 1 CHECK (position >= 1),
  created_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT internship_rubric_criterion_plantilla
    FOREIGN KEY (template_id, organization_id)
    REFERENCES internship_report_template (id, organization_id) ON DELETE CASCADE,
  CONSTRAINT internship_rubric_criterion_unica UNIQUE (template_id, code)
);

CREATE OR REPLACE FUNCTION vt_plantilla_vigente_no_se_edita()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.status = 'vigente' THEN
    IF NEW.status = 'retirada'
       AND NEW.title IS NOT DISTINCT FROM OLD.title
       AND NEW.sections IS NOT DISTINCT FROM OLD.sections
       AND NEW.audience IS NOT DISTINCT FROM OLD.audience
       AND NEW.report_kind IS NOT DISTINCT FROM OLD.report_kind
       AND NEW.includes_attendance IS NOT DISTINCT FROM OLD.includes_attendance
       AND NEW.code IS NOT DISTINCT FROM OLD.code
       AND NEW.version IS NOT DISTINCT FROM OLD.version
       AND NEW.program_id IS NOT DISTINCT FROM OLD.program_id
       AND NEW.organization_id IS NOT DISTINCT FROM OLD.organization_id
    THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'Una plantilla vigente no se edita: publica una versión nueva.'
      USING ERRCODE = 'check_violation';
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.status = 'vigente' AND OLD.status = 'borrador' THEN
    IF NEW.published_by IS NULL
       OR NEW.published_by IS DISTINCT FROM public.vt_current_identity()
       OR NEW.published_at IS NULL THEN
      RAISE EXCEPTION 'Al publicar, el sello debe ser la identidad actual y una hora de publicación.'
        USING ERRCODE = 'check_violation',
              CONSTRAINT = 'internship_report_template_sello_publicacion';
    END IF;
  END IF;
  RETURN NEW;
END
$$;

DROP TRIGGER IF EXISTS internship_report_template_vigente_inmutable ON internship_report_template;
CREATE TRIGGER internship_report_template_vigente_inmutable
  BEFORE UPDATE ON internship_report_template
  FOR EACH ROW EXECUTE FUNCTION vt_plantilla_vigente_no_se_edita();

DROP TRIGGER IF EXISTS internship_report_template_solo_universidad ON internship_report_template;
CREATE TRIGGER internship_report_template_solo_universidad
  BEFORE INSERT OR UPDATE OF organization_id ON internship_report_template
  FOR EACH ROW EXECUTE FUNCTION vt_organizacion_es_universidad();

CREATE OR REPLACE FUNCTION vt_criterio_solo_en_borrador()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  st text;
BEGIN
  SELECT status INTO st FROM internship_report_template
   WHERE id = COALESCE(NEW.template_id, OLD.template_id)
     AND organization_id = COALESCE(NEW.organization_id, OLD.organization_id);
  IF st IS DISTINCT FROM 'borrador' THEN
    RAISE EXCEPTION 'Los criterios sólo se cambian mientras la plantilla está en borrador.'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN COALESCE(NEW, OLD);
END
$$;

DROP TRIGGER IF EXISTS internship_rubric_criterion_solo_borrador ON internship_rubric_criterion;
CREATE TRIGGER internship_rubric_criterion_solo_borrador
  BEFORE INSERT OR UPDATE OR DELETE ON internship_rubric_criterion
  FOR EACH ROW EXECUTE FUNCTION vt_criterio_solo_en_borrador();

ALTER TABLE internship_report_template ENABLE ROW LEVEL SECURITY;
ALTER TABLE internship_report_template FORCE  ROW LEVEL SECURITY;
ALTER TABLE internship_rubric_criterion ENABLE ROW LEVEL SECURITY;
ALTER TABLE internship_rubric_criterion FORCE  ROW LEVEL SECURITY;

DROP POLICY IF EXISTS internship_report_template_propia ON internship_report_template;
CREATE POLICY internship_report_template_propia ON internship_report_template
  USING (organization_id = vt_current_org())
  WITH CHECK (organization_id = vt_current_org());

DROP POLICY IF EXISTS internship_report_template_contraparte ON internship_report_template;
CREATE POLICY internship_report_template_contraparte ON internship_report_template
  FOR SELECT USING (
    status <> 'borrador'
    AND EXISTS (
      SELECT 1 FROM internship_application a
        JOIN internship_opportunity o ON o.id = a.opportunity_id
       WHERE a.applicant_organization_id = internship_report_template.organization_id
         AND o.organization_id = vt_current_org()
    )
  );

DROP POLICY IF EXISTS internship_rubric_criterion_propia ON internship_rubric_criterion;
CREATE POLICY internship_rubric_criterion_propia ON internship_rubric_criterion
  USING (organization_id = vt_current_org())
  WITH CHECK (organization_id = vt_current_org());

DROP POLICY IF EXISTS internship_rubric_criterion_contraparte ON internship_rubric_criterion;
CREATE POLICY internship_rubric_criterion_contraparte ON internship_rubric_criterion
  FOR SELECT USING (EXISTS (
    SELECT 1 FROM internship_report_template t
     WHERE t.id = internship_rubric_criterion.template_id
       AND t.organization_id = internship_rubric_criterion.organization_id
       AND t.status <> 'borrador'
       AND EXISTS (
         SELECT 1 FROM internship_application a
           JOIN internship_opportunity o ON o.id = a.opportunity_id
          WHERE a.applicant_organization_id = t.organization_id
            AND o.organization_id = vt_current_org()
       )
  ));

GRANT SELECT, INSERT, UPDATE ON internship_report_template TO vt_app_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON internship_rubric_criterion TO vt_app_runtime;

COMMIT;
