-- MUTACIÓN DE CONTROL (#335, ensayo de la fase 2). SÓLO para una base desechable.
-- Qué rompe a propósito: el disparador de field_origin vuelve a ser sólo de INSERT (la forma de la fase 1).
-- Qué casos de casos-335-fase2.sql tienen que cambiar de signo: F4.7a y F4.7d (UPDATE del sujeto hacia una necesidad inexistente) pasan de RECHAZA a ACEPTA.
-- Si no cambian, esos casos no sostienen la línea que dicen sostener.
DROP TRIGGER field_origin_sujeto_need_valido ON field_origin;
CREATE TRIGGER field_origin_sujeto_need_valido BEFORE INSERT ON field_origin
  FOR EACH ROW WHEN (NEW.subject_type = 'need') EXECUTE FUNCTION vt_sujeto_need_valido();
