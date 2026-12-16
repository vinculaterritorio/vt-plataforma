-- =============================================================================
-- 0135 — AI-06 como borrador de informe de práctica (M07, B4).
-- Requisitos: D23 (sólo borrador por sección; nunca nota ni firma; HITL).
-- QUÉ HABÍA: AI-06 en catálogo deshabilitado («Monitoreo de proyectos»).
-- CÓMO SE CIERRA: se habilita AI-06 interino para borrador de informe; sin
--   tablas nuevas (usa internship_report.ai_assisted / ai_interaction_id).
-- LO QUE NO SE HACE: puente colaborativo (B5); secreto de proveedor en repo.
-- CÓMO SE REVIERTE: UPDATE ai_agent SET enabled=false WHERE code='AI-06'.
-- =============================================================================
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL row_security = off;

-- rls-no-aplica: ai_agent es catálogo de plataforma, sin RLS.
UPDATE ai_agent
   SET name = 'Borrador de informe de práctica',
       purpose = 'Proponer borrador por sección de un informe de práctica a partir de seguimientos y plantilla, sin identidades ni nota ni firma (D23).',
       enabled = true,
       hitl_level = 'HITL-2',
       prompt_version = 'v1-m07-b4'
 WHERE code = 'AI-06';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM ai_agent WHERE code = 'AI-06' AND enabled = true
  ) THEN
    RAISE EXCEPTION '0135: postcondición: AI-06 debe quedar habilitado.';
  END IF;
END
$$;

COMMIT;
