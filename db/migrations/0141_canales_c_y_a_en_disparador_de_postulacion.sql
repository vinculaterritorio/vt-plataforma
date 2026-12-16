-- =============================================================================
-- 0141 — canales C y A en el disparador de postulación (M07 #479/#480).
-- Requisitos: D14 B2 exigía inscripción univ. en TODO insert; bloquea Modo C.
-- QUÉ HABÍA: vt_internship_application_cada_parte exige student_enrollment siempre.
-- CÓMO SE CIERRA: inscripción sólo si la org postulante es universidad; empresa
--   puede insertar en su propia oportunidad (canal C) sin inventar matrícula.
-- LO QUE NO SE HACE: SECURITY DEFINER; BYPASSRLS; abrir USING (true).
-- CÓMO SE REVIERTE: restaurar cuerpo de 0132/B2 del disparador.
-- =============================================================================
BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.vt_internship_application_cada_parte()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE
  org     uuid := public.vt_current_org();
  publica boolean;
  postula boolean;
  org_kind text;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.id IS DISTINCT FROM OLD.id
       OR NEW.opportunity_id IS DISTINCT FROM OLD.opportunity_id
       OR NEW.applicant_person_id IS DISTINCT FROM OLD.applicant_person_id
       OR NEW.applicant_organization_id IS DISTINCT FROM OLD.applicant_organization_id
       OR NEW.registered_by IS DISTINCT FROM OLD.registered_by
       OR NEW.motivation IS DISTINCT FROM OLD.motivation
       OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
      RAISE EXCEPTION 'La identidad y el contenido de una postulación no se cambian.'
        USING ERRCODE = 'check_violation',
              TABLE = TG_TABLE_NAME,
              CONSTRAINT = 'internship_application_inmutable';
    END IF;
    IF NEW.status IS NOT DISTINCT FROM OLD.status
       AND NEW.selected_by IS NOT DISTINCT FROM OLD.selected_by
       AND NEW.selected_at IS NOT DISTINCT FROM OLD.selected_at
       AND NEW.rejected_reason IS NOT DISTINCT FROM OLD.rejected_reason THEN
      RETURN NEW;
    END IF;
  END IF;

  postula := org IS NOT NULL AND NEW.applicant_organization_id = org;
  publica := org IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.internship_opportunity o
     WHERE o.id = NEW.opportunity_id AND o.organization_id = org);

  SELECT o.kind INTO org_kind
    FROM public.organization o
   WHERE o.id = NEW.applicant_organization_id;

  IF TG_OP = 'INSERT' THEN
    -- D14: si postula una universidad, la persona debe estar inscrita/disponible.
    IF org_kind = 'universidad' AND NOT EXISTS (
      SELECT 1 FROM public.student_enrollment e
       WHERE e.person_id = NEW.applicant_person_id
         AND e.organization_id = NEW.applicant_organization_id
         AND e.status = 'disponible'
         AND e.consent_recorded_at IS NOT NULL) THEN
      RAISE EXCEPTION 'la postulante no es estudiante disponible de la universidad que postula'
        USING ERRCODE = 'insufficient_privilege',
              CONSTRAINT = 'internship_application_estudiante_inscrita';
    END IF;

    -- Canal C: la empresa postula en su propia oportunidad (postula y publica).
    IF postula AND publica AND org_kind = 'empresa'
       AND NEW.status = 'postulada'
       AND NEW.registered_by IS NOT NULL AND NEW.registered_by = public.vt_current_identity()
       AND NEW.selected_by IS NULL AND NEW.selected_at IS NULL AND NEW.rejected_reason IS NULL
       AND NEW.created_at = now()
       AND EXISTS (SELECT 1 FROM public.internship_opportunity o WHERE o.id = NEW.opportunity_id) THEN
      RETURN NEW;
    END IF;

    -- Canal B/A: universidad postula (con inscripción ya comprobada arriba).
    IF postula AND NEW.status = 'postulada'
       AND NEW.registered_by IS NOT NULL AND NEW.registered_by = public.vt_current_identity()
       AND NEW.selected_by IS NULL AND NEW.selected_at IS NULL AND NEW.rejected_reason IS NULL
       AND NEW.created_at = now()
       AND EXISTS (SELECT 1 FROM public.internship_opportunity o WHERE o.id = NEW.opportunity_id) THEN
      RETURN NEW;
    END IF;
  ELSIF OLD.status = 'postulada' AND NEW.status = 'seleccionada' AND publica
        AND NEW.selected_by IS NOT NULL AND NEW.selected_by = public.vt_current_identity()
        AND NEW.selected_at = now() THEN
    RETURN NEW;
  ELSIF OLD.status IN ('postulada', 'seleccionada') AND NEW.status = 'descartada' AND publica THEN
    RETURN NEW;
  ELSIF OLD.status IN ('postulada', 'seleccionada') AND NEW.status = 'retirada' AND postula THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'Esta organización no puede dejar la postulación en ese estado.'
    USING ERRCODE = 'insufficient_privilege',
          TABLE = TG_TABLE_NAME,
          CONSTRAINT = 'internship_application_cada_parte_su_transicion';
END
$function$;

COMMENT ON FUNCTION public.vt_internship_application_cada_parte() IS
  'M07 #479/#480: univ exige inscripción (D14); empresa puede alta en su opp (canal C).';

COMMIT;
