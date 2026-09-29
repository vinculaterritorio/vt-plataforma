-- Migración 0065: neutralizada. vt_session NO lleva unicidad por persona y contexto.
--
-- La versión mezclada el 22-09-2026 (#202, PR #207) añadía
--
--   UNIQUE (vt_identity_id, active_membership_id)
--
-- y antes comprobaba, en un bloque DO, que no hubiera duplicados: si los había,
-- abortaba con RAISE EXCEPTION. #250 retiró la restricción con la 0070, que
-- sigue siendo la migración que la quita, y documenta por qué era un error.
--
-- Por qué además se reescribe ésta (#257):
--
--  1. Nunca se selló, y la puerta no sale verde con una migración sin sello.
--  2. Sellarla tal cual bloqueaba producción. Según la cabecera de la 0070,
--     producción (`vt`) y `vt_dev` NO la tienen aplicada. Al desplegar, 0065 va
--     antes que 0070, y su bloque DO aborta en cuanto una persona tiene dos
--     sesiones en el mismo contexto —lo normal: las sesiones revocadas
--     conservan su fila y su active_membership_id—. El despliegue se detendría
--     antes de llegar al arreglo.
--  3. Las bases que la puerta construye desde cero sí la tenían, y la 0070 la
--     quitaba justo después. Con esta versión, la restricción nunca llega a
--     crearse y la 0070 no encuentra nada que quitar.
--
-- Queda idempotente: donde la restricción exista, la retira; donde no, no hace
-- nada.

BEGIN;

ALTER TABLE vt_session DROP CONSTRAINT IF EXISTS vt_session_identity_context_unique;

COMMIT;
