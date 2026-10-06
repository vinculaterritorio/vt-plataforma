-- MUTACIÓN DE CONTROL (#335, ensayo de la fase 2). SÓLO para una base desechable.
-- Qué rompe a propósito: el índice único deja de excluir los desafíos cerrados (la forma de la fase 1).
-- Qué casos de casos-335-fase2.sql tienen que cambiar de signo: F2.d (desafío nuevo con el anterior cerrado) pasa de ACEPTA a RECHAZA.
-- Si no cambian, esos casos no sostienen la línea que dicen sostener.
DROP INDEX challenge_un_desafio_vivo_por_necesidad;
CREATE UNIQUE INDEX challenge_un_desafio_vivo_por_necesidad ON challenge (need_id) WHERE need_id IS NOT NULL;
