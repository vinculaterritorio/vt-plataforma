-- MUTACIÓN DE CONTROL (#335, ensayo de la fase 2). SÓLO para una base desechable.
-- Qué rompe a propósito: se retira la clave compuesta de challenge; queda la clave simple de siempre.
-- Qué casos de casos-335-fase2.sql tienen que cambiar de signo: F1.o y F1.q (desafío de una organización sobre la necesidad de otra) pasan de RECHAZA a ACEPTA.
-- Si no cambian, esos casos no sostienen la línea que dicen sostener.
ALTER TABLE challenge DROP CONSTRAINT challenge_need_misma_organizacion;
