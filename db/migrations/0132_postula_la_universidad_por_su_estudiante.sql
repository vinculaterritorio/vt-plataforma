-- =============================================================================
-- 0132 — postula la universidad por su estudiante (M07, B2). Cierra D1 e I-30
--        con la opción A (D14).
-- QUÉ HABÍA: alta permitida a la organización postulante (0111), sin exigir
--   inscripción ni consentimiento. Por eso #364 ató la postulante a la sesión
--   e I-30 cerró la ruta con 403.
-- CÓMO SE CIERRA: se REEMPLAZA el cuerpo de vt_internship_application_cada_parte()
--   (mismo disparador, misma firma). El INSERT exige inscripción 'disponible'
--   con consentimiento en la universidad postulante. Se lee con la RLS de quien
--   escribe. El cable trampa de 0111 (md5(prosrc)) se actualiza aquí.
-- LO QUE NO SE HACE: columnas nuevas en internship_application; otro disparador.
-- CÓMO SE REVIERTE: restaurar el cuerpo de 0111 (md5 c54374474dd4822ba0365e3ccfdc9474).
-- =============================================================================
BEGIN;
SET LOCAL lock_timeout = '10s';

CREATE OR REPLACE FUNCTION vt_internship_application_cada_parte() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  org     uuid := public.vt_current_org();
  publica boolean;
  postula boolean;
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

  IF TG_OP = 'INSERT' THEN
    -- B2 · D14: la postulante es estudiante disponible de la universidad que postula.
    IF NOT EXISTS (
      SELECT 1 FROM public.student_enrollment e
       WHERE e.person_id = NEW.applicant_person_id
         AND e.organization_id = NEW.applicant_organization_id
         AND e.status = 'disponible'
         AND e.consent_recorded_at IS NOT NULL) THEN
      RAISE EXCEPTION 'la postulante no es estudiante disponible de la universidad que postula'
        USING ERRCODE = 'insufficient_privilege',
              CONSTRAINT = 'internship_application_estudiante_inscrita';
    END IF;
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
$$;

COMMENT ON FUNCTION vt_internship_application_cada_parte() IS
  'Una postulación a práctica no se reescribe y cada parte sólo hace su transición. '
  'Desde 0132 (D14 A) el INSERT exige student_enrollment disponible con consentimiento '
  'de la universidad postulante. De invocador; cable md5 actualizado en 0132.';

-- El disparador ya existe (0111): misma firma, misma función. No se recrea.
-- Cable trampa: el md5 de 0111 era c54374474dd4822ba0365e3ccfdc9474; el de
-- este cuerpo (medido al escribir 0132) es 0ea84e1a5b2337593ecfa5370ce0d8b3.
DO $post$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_proc p
     WHERE p.pronamespace = 'public'::regnamespace
       AND p.proname = 'vt_internship_application_cada_parte'
       AND p.pronargs = 0 AND p.prorettype = 'trigger'::regtype
       AND p.prolang = (SELECT oid FROM pg_language WHERE lanname = 'plpgsql')
       AND NOT p.prosecdef AND p.proconfig IS NULL
       AND md5(p.prosrc) = '0ea84e1a5b2337593ecfa5370ce0d8b3') THEN
    RAISE EXCEPTION '0132: postcondición: vt_internship_application_cada_parte no es exactamente la escrita (md5 0ea84e1a5b2337593ecfa5370ce0d8b3).';
  END IF;
  IF (SELECT count(*) FROM pg_trigger t
       WHERE t.tgrelid = 'public.internship_application'::regclass AND NOT t.tgisinternal) <> 1
     OR NOT EXISTS (
       SELECT 1 FROM pg_trigger t
        WHERE t.tgrelid = 'public.internship_application'::regclass
          AND t.tgname = 'internship_application_cada_parte_su_transicion'
          AND NOT t.tgisinternal AND t.tgenabled = 'O'
          AND t.tgfoid = 'public.vt_internship_application_cada_parte()'::regprocedure) THEN
    RAISE EXCEPTION '0132: postcondición: el disparador de 0111 no es el único o no apunta a la función.';
  END IF;
END
$post$;

COMMIT;
