-- =============================================================================
-- 0134 — informe ligado a la asignación, con nota oficial (M07, B3).
-- Requisitos: D20 (nota 1,0–7,0 univ.), D22 (asistencia = attended_hours).
-- QUÉ HABÍA: checkpoints sueltos; sin informe firmado ni rúbrica.
-- CÓMO SE CIERRA: internship_report + internship_report_score; autoría en checkpoint.
-- LO QUE NO SE HACE: IA (B4); tabla de asistencia diaria.
-- CÓMO SE REVIERTE: DROP scores/report; DROP COLUMN author_organization_id.
-- =============================================================================
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL row_security = off;

CREATE TABLE IF NOT EXISTS internship_report (
  id                      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id           uuid NOT NULL REFERENCES internship_assignment(id),
  template_id             uuid NOT NULL,
  author_organization_id  uuid NOT NULL REFERENCES organization(id),
  period_label            text NOT NULL DEFAULT 'final',
  content                 jsonb NOT NULL DEFAULT '{}'::jsonb,
  attended_hours          numeric(6,1) CHECK (attended_hours IS NULL OR (attended_hours >= 0 AND attended_hours <= 3000)),
  final_grade             numeric(3,1) CHECK (final_grade IS NULL OR (final_grade >= 1.0 AND final_grade <= 7.0)),
  status                  text NOT NULL DEFAULT 'borrador'
                          CHECK (status = ANY (ARRAY['borrador','firmado','recibido'])),
  ai_assisted             boolean NOT NULL DEFAULT false,
  ai_interaction_id       uuid,
  human_reviewed          boolean NOT NULL DEFAULT false,
  signed_by               uuid REFERENCES vt_identity(id),
  signed_at               timestamptz,
  received_by             uuid REFERENCES vt_identity(id),
  received_at             timestamptz,
  created_by              uuid REFERENCES vt_identity(id),
  created_at              timestamptz NOT NULL DEFAULT now(),
  updated_at              timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT internship_report_plantilla
    FOREIGN KEY (template_id) REFERENCES internship_report_template (id),
  CONSTRAINT internship_report_unico
    UNIQUE (assignment_id, template_id, period_label),
  CONSTRAINT internship_report_sello_firma CHECK (
    (status = 'borrador' AND signed_by IS NULL AND signed_at IS NULL)
    OR (status IN ('firmado','recibido') AND signed_by IS NOT NULL AND signed_at IS NOT NULL)
  ),
  CONSTRAINT internship_report_sello_recibo CHECK (
    (status <> 'recibido' AND received_by IS NULL AND received_at IS NULL)
    OR (status = 'recibido' AND received_by IS NOT NULL AND received_at IS NOT NULL)
  ),
  CONSTRAINT internship_report_ia_revisada CHECK (
    NOT ai_assisted OR status = 'borrador' OR human_reviewed
  ),
  CONSTRAINT internship_report_ia_trazada CHECK (
    NOT ai_assisted OR ai_interaction_id IS NOT NULL OR status = 'borrador'
  ),
  CONSTRAINT internship_report_content_objeto CHECK (jsonb_typeof(content) = 'object')
);

CREATE TABLE IF NOT EXISTS internship_report_score (
  report_id     uuid NOT NULL REFERENCES internship_report(id) ON DELETE CASCADE,
  criterion_id  uuid NOT NULL REFERENCES internship_rubric_criterion(id),
  score         numeric(3,1) NOT NULL CHECK (score >= 1.0 AND score <= 7.0),
  comment       text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (report_id, criterion_id)
);

-- Autoría del checkpoint (quién escribió el seguimiento).
ALTER TABLE internship_checkpoint
  ADD COLUMN IF NOT EXISTS author_organization_id uuid REFERENCES organization(id);

CREATE OR REPLACE FUNCTION vt_checkpoint_fija_autor()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.author_organization_id IS NULL THEN
    NEW.author_organization_id := public.vt_current_org();
  END IF;
  RETURN NEW;
END
$$;

DROP TRIGGER IF EXISTS internship_checkpoint_fija_autor ON internship_checkpoint;
CREATE TRIGGER internship_checkpoint_fija_autor
  BEFORE INSERT ON internship_checkpoint
  FOR EACH ROW EXECUTE FUNCTION vt_checkpoint_fija_autor();

CREATE OR REPLACE FUNCTION vt_internship_report_cada_parte()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  org uuid := public.vt_current_org();
  pub uuid;
  uni uuid;
BEGIN
  SELECT o.organization_id, a.applicant_organization_id
    INTO pub, uni
    FROM internship_assignment asg
    JOIN internship_application a ON a.id = asg.application_id
    JOIN internship_opportunity o ON o.id = a.opportunity_id
   WHERE asg.id = COALESCE(NEW.assignment_id, OLD.assignment_id);

  IF TG_OP = 'INSERT' THEN
    IF NEW.author_organization_id IS DISTINCT FROM org THEN
      RAISE EXCEPTION 'El informe lo escribe la organización del contexto activo.'
        USING ERRCODE = 'insufficient_privilege',
              CONSTRAINT = 'internship_report_autor_contexto';
    END IF;
    IF NEW.status IS DISTINCT FROM 'borrador' THEN
      RAISE EXCEPTION 'El informe nace en borrador.'
        USING ERRCODE = 'check_violation',
              CONSTRAINT = 'internship_report_nace_borrador';
    END IF;
    -- Universidad: plantilla propia vigente de audiencia universidad.
    -- Empresa publicadora: plantilla vigente de la univ. postulante, audiencia empresa.
    IF NEW.author_organization_id = uni THEN
      IF NOT EXISTS (
        SELECT 1 FROM internship_report_template t
         WHERE t.id = NEW.template_id
           AND t.organization_id = uni
           AND t.status = 'vigente'
           AND t.audience = 'universidad'
      ) THEN
        RAISE EXCEPTION 'La plantilla debe estar vigente y ser de audiencia universidad.'
          USING ERRCODE = 'insufficient_privilege',
                CONSTRAINT = 'internship_report_plantilla_calza';
      END IF;
    ELSIF NEW.author_organization_id = pub THEN
      IF NOT EXISTS (
        SELECT 1 FROM internship_report_template t
         WHERE t.id = NEW.template_id
           AND t.organization_id = uni
           AND t.status = 'vigente'
           AND t.audience = 'empresa'
      ) THEN
        RAISE EXCEPTION 'La plantilla debe estar vigente y ser de audiencia empresa.'
          USING ERRCODE = 'insufficient_privilege',
                CONSTRAINT = 'internship_report_plantilla_calza';
      END IF;
    ELSE
      RAISE EXCEPTION 'Sólo la universidad postulante o la empresa publicadora escriben el informe.'
        USING ERRCODE = 'insufficient_privilege',
              CONSTRAINT = 'internship_report_autor_contexto';
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF OLD.status IN ('firmado','recibido') AND NEW IS DISTINCT FROM OLD THEN
      IF NOT (OLD.status = 'firmado' AND NEW.status = 'recibido') THEN
        RAISE EXCEPTION 'Un informe firmado o recibido no se reescribe.'
          USING ERRCODE = 'check_violation';
      END IF;
    END IF;
    IF OLD.status = 'borrador' AND NEW.status = 'borrador' THEN
      IF OLD.author_organization_id IS DISTINCT FROM org THEN
        RAISE EXCEPTION 'Sólo la autora edita el borrador.'
          USING ERRCODE = 'insufficient_privilege';
      END IF;
      RETURN NEW;
    END IF;
    IF OLD.status = 'borrador' AND NEW.status = 'firmado' THEN
      IF OLD.author_organization_id IS DISTINCT FROM org THEN
        RAISE EXCEPTION 'Sólo la autora firma el informe.'
          USING ERRCODE = 'insufficient_privilege';
      END IF;
      IF NEW.signed_by IS NULL
         OR NEW.signed_by IS DISTINCT FROM public.vt_current_identity()
         OR NEW.signed_at IS NULL THEN
        RAISE EXCEPTION 'Al firmar, el sello debe ser la identidad actual y una hora de firma.'
          USING ERRCODE = 'check_violation',
                CONSTRAINT = 'internship_report_sello_firma';
      END IF;
      RETURN NEW;
    END IF;
    IF OLD.status = 'firmado' AND NEW.status = 'recibido' THEN
      -- Contraparte: si firmó la univ., recibe la empresa (publicadora), y viceversa.
      IF org IS NOT DISTINCT FROM OLD.author_organization_id THEN
        RAISE EXCEPTION 'Quien firmó no puede acusar recibo; lo hace la contraparte.'
          USING ERRCODE = 'insufficient_privilege';
      END IF;
      IF org IS DISTINCT FROM pub AND org IS DISTINCT FROM uni THEN
        RAISE EXCEPTION 'Sólo la contraparte de la práctica acusa recibo.'
          USING ERRCODE = 'insufficient_privilege';
      END IF;
      IF NEW.received_by IS NULL
         OR NEW.received_by IS DISTINCT FROM public.vt_current_identity()
         OR NEW.received_at IS NULL THEN
        RAISE EXCEPTION 'Al acusar recibo, el sello debe ser la identidad actual y una hora de recibo.'
          USING ERRCODE = 'check_violation',
                CONSTRAINT = 'internship_report_sello_recibo';
      END IF;
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'Esta organización no puede dejar el informe en ese estado.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END
$$;

DROP TRIGGER IF EXISTS internship_report_cada_parte ON internship_report;
CREATE TRIGGER internship_report_cada_parte
  BEFORE INSERT OR UPDATE ON internship_report
  FOR EACH ROW EXECUTE FUNCTION vt_internship_report_cada_parte();

ALTER TABLE internship_report ENABLE ROW LEVEL SECURITY;
ALTER TABLE internship_report FORCE  ROW LEVEL SECURITY;
ALTER TABLE internship_report_score ENABLE ROW LEVEL SECURITY;
ALTER TABLE internship_report_score FORCE  ROW LEVEL SECURITY;

DROP POLICY IF EXISTS internship_report_propia ON internship_report;
CREATE POLICY internship_report_propia ON internship_report
  FOR SELECT USING (
    author_organization_id = vt_current_org()
    OR (
      status <> 'borrador'
      AND EXISTS (
        SELECT 1 FROM internship_assignment asg
          JOIN internship_application a ON a.id = asg.application_id
          JOIN internship_opportunity o ON o.id = a.opportunity_id
         WHERE asg.id = internship_report.assignment_id
           AND (o.organization_id = vt_current_org()
                OR a.applicant_organization_id = vt_current_org())
      )
    )
  );

DROP POLICY IF EXISTS internship_report_escribe ON internship_report;
CREATE POLICY internship_report_escribe ON internship_report
  FOR INSERT WITH CHECK (author_organization_id = vt_current_org());

-- Autora edita/firma; la contraparte de la práctica acusa recibo.
DROP POLICY IF EXISTS internship_report_actualiza ON internship_report;
CREATE POLICY internship_report_actualiza ON internship_report
  FOR UPDATE
  USING (
    author_organization_id = vt_current_org()
    OR (
      status = 'firmado'
      AND EXISTS (
        SELECT 1 FROM internship_assignment asg
          JOIN internship_application a ON a.id = asg.application_id
          JOIN internship_opportunity o ON o.id = a.opportunity_id
         WHERE asg.id = internship_report.assignment_id
           AND (
             (o.organization_id = vt_current_org()
              AND a.applicant_organization_id = internship_report.author_organization_id)
             OR
             (a.applicant_organization_id = vt_current_org()
              AND o.organization_id = internship_report.author_organization_id)
           )
      )
    )
  )
  WITH CHECK (
    author_organization_id = vt_current_org()
    OR (
      status = 'recibido'
      AND EXISTS (
        SELECT 1 FROM internship_assignment asg
          JOIN internship_application a ON a.id = asg.application_id
          JOIN internship_opportunity o ON o.id = a.opportunity_id
         WHERE asg.id = internship_report.assignment_id
           AND (
             (o.organization_id = vt_current_org()
              AND a.applicant_organization_id = internship_report.author_organization_id)
             OR
             (a.applicant_organization_id = vt_current_org()
              AND o.organization_id = internship_report.author_organization_id)
           )
      )
    )
  );

DROP POLICY IF EXISTS internship_report_score_propia ON internship_report_score;
CREATE POLICY internship_report_score_propia ON internship_report_score
  USING (EXISTS (
    SELECT 1 FROM internship_report r
     WHERE r.id = internship_report_score.report_id
       AND (
         r.author_organization_id = vt_current_org()
         OR (r.status <> 'borrador' AND EXISTS (
           SELECT 1 FROM internship_assignment asg
             JOIN internship_application a ON a.id = asg.application_id
             JOIN internship_opportunity o ON o.id = a.opportunity_id
            WHERE asg.id = r.assignment_id
              AND (o.organization_id = vt_current_org()
                   OR a.applicant_organization_id = vt_current_org())
         ))
       )
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM internship_report r
     WHERE r.id = internship_report_score.report_id
       AND r.author_organization_id = vt_current_org()
       AND r.status = 'borrador'
  ));

GRANT SELECT, INSERT, UPDATE ON internship_report TO vt_app_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON internship_report_score TO vt_app_runtime;

COMMIT;
