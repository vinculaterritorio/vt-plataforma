-- MUTACIÓN DE CONTROL (#335, ensayo de la fase 2). SÓLO para una base desechable.
-- Qué rompe a propósito: el disparador de ai_interaction deja de eximir el id nulo (variante descartada en la fase 1).
-- Qué casos de casos-335-fase2.sql tienen que cambiar de signo: F4.2c (uso de IA de tipo need sin id) pasa de ACEPTA a RECHAZA.
-- Si no cambian, esos casos no sostienen la línea que dicen sostener.
DROP TRIGGER ai_interaction_sujeto_need_valido ON ai_interaction;
CREATE TRIGGER ai_interaction_sujeto_need_valido
  BEFORE INSERT OR UPDATE OF subject_type, subject_id, organization_id ON ai_interaction
  FOR EACH ROW WHEN (NEW.subject_type = 'need') EXECUTE FUNCTION vt_sujeto_need_valido();
