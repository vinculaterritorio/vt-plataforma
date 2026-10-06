-- MUTACIÓN DE CONTROL (#335, ensayo de la fase 2). SÓLO para una base desechable.
-- Qué rompe a propósito: se retira la clave compuesta de file_asset; queda la clave simple de siempre.
-- Qué casos de casos-335-fase2.sql tienen que cambiar de signo: F3.d y F3.e (documento de una organización sobre la necesidad de otra) pasan de RECHAZA a ACEPTA.
-- Si no cambian, esos casos no sostienen la línea que dicen sostener.
ALTER TABLE file_asset DROP CONSTRAINT file_asset_need_misma_organizacion;
