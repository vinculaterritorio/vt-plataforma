-- 0086 — AI-01: versión de prompt v2.
--
-- La instrucción del asistente cambió (apps/api/src/modules/ai/gemini.adapter.ts):
-- la clase «Síntesis del problema» deja de ser un resumen y pasa a ser una
-- redacción mejorada de la descripción, con el mismo contenido. El código de la
-- clase no cambia, así que lo único que distingue en el linaje las sugerencias
-- de antes y de después es `ai_interaction.prompt_version`, que se copia de esta
-- fila en cada llamada (VT-AI-GOV-002).
--
-- No toca `ai_interaction` ni `ai_suggestion`: lo ya registrado se emitió con v1
-- y así se queda.
--
-- rls-no-aplica: `ai_agent` es catálogo de plataforma, sin RLS (medido en local: relrowsecurity = f).

BEGIN;

UPDATE ai_agent SET prompt_version = 'v2' WHERE code = 'AI-01' AND prompt_version = 'v1';

-- Postcondición: si la fila no quedó en v2 (no existía, o alguien la había
-- movido a otra versión), se aborta en vez de dejar un recibo que no dice nada.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM ai_agent WHERE code = 'AI-01' AND prompt_version = 'v2') THEN
    RAISE EXCEPTION '0086: AI-01 no quedó en prompt_version v2';
  END IF;
END
$$;

COMMIT;
