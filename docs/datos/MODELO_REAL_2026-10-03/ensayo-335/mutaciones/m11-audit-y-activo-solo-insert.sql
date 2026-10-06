-- MUTACIÓN DE CONTROL (#335, ensayo de la fase 2). SÓLO para una base desechable.
-- Qué rompe a propósito: los disparadores de audit_event y knowledge_asset vuelven a ser sólo de INSERT.
-- Qué casos de casos-335-fase2.sql tienen que cambiar de signo: F4.7l y F4.7n (el propietario mueve el sujeto a una necesidad inexistente) pasan de RECHAZA a ACEPTA.
-- Si no cambian, esos casos no sostienen la línea que dicen sostener.
DROP TRIGGER audit_event_sujeto_need_valido ON audit_event;
CREATE TRIGGER audit_event_sujeto_need_valido BEFORE INSERT ON audit_event
  FOR EACH ROW WHEN (NEW.subject_type = 'need') EXECUTE FUNCTION vt_sujeto_need_valido();
DROP TRIGGER knowledge_asset_procedencia_need_valida ON knowledge_asset;
CREATE TRIGGER knowledge_asset_procedencia_need_valida BEFORE INSERT ON knowledge_asset
  FOR EACH ROW WHEN (NEW.source_type = 'need') EXECUTE FUNCTION vt_procedencia_need_valida();
