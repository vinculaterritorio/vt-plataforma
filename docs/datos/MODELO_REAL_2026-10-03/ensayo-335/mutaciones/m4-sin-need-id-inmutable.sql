-- MUTACIÓN DE CONTROL (#335, ensayo de la fase 2). SÓLO para una base desechable.
-- Qué rompe a propósito: se retira el disparador que hace inmutable challenge.need_id.
-- Qué casos de casos-335-fase2.sql tienen que cambiar de signo: F1.h, F1.k, F1.m y F1.t pasan de RECHAZA a ACEPTA, y F1.i de 0 a 1 fila: quien revisa lee un borrador.
-- Si no cambian, esos casos no sostienen la línea que dicen sostener.
DROP TRIGGER challenge_need_id_inmutable ON challenge;
