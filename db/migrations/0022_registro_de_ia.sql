-- =============================================================================
-- 0022 — Registro de uso de IA (M12, RF-004 y RF-005)
--
-- Requisitos, según ANX-08 hoja 4:
--   VT-M12-RF-004 registrar interacciones relevantes         -> ai_interaction
--   VT-M12-RF-005 registrar proveedor, modelo y CONSUMO      -> las tres columnas
--   VT-AI-COST-001 atribuir consumo por cliente, agente, módulo y proveedor o
--                  modelo -> las cuatro dimensiones están: `organization_id` es
--                  el cliente, `agent_code` el agente, `purpose` el módulo, y
--                  `provider`/`model` el proveedor. Sin las cuatro, «cuánto nos
--                  cuesta la IA» no se puede responder por ninguna de ellas
--   VT-M12-RF-003 configurar agentes por función             -> `purpose` (parcial)
--
-- ------------------------------------------------------ LO QUE FALTABA (RF-005)
--
-- El requisito pide tres cosas: proveedor, modelo y consumo. Las dos primeras ya
-- se anotaban en el historial de auditoría desde el principio. La tercera no, y
-- sin ella el registro no sirve para lo único que sirve un registro de consumo:
-- decidir. «Usamos Gemini flash-lite» no responde a si conviene seguir usándolo.
--
-- Los tokens admiten NULL, y es deliberado: **ausente significa «no lo sabemos»,
-- no «no consumió»**. El adaptador mock no gasta nada y un proveedor puede no
-- declararlo; poner cero en esos casos convertiría una laguna en un dato falso
-- que después alguien suma.
--
-- ------------------------------------------------------------- NO SE CORRIGE
--
-- Sin UPDATE y sin DELETE. Un registro de gasto que se puede editar no es un
-- registro de gasto: si una llamada salió cara, eso es exactamente lo que hay
-- que poder mirar en tres meses. Se corrige añadiendo, como los aprendizajes de
-- M11 y las evaluaciones de M07.
-- =============================================================================
BEGIN;

CREATE TABLE IF NOT EXISTS ai_interaction (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organization(id),
  requested_by    uuid REFERENCES vt_identity(id),

  -- RF-003, en la medida en que hoy se puede: qué función pidió la ayuda. Con
  -- una sola función registrada esto todavía no configura nada, pero permite
  -- separar el consumo por uso el día que haya más de una.
  purpose         text NOT NULL,
  subject_type    text NOT NULL,
  subject_id      uuid,

  provider        text NOT NULL,
  model           text NOT NULL,
  outcome         text NOT NULL,

  prompt_tokens   integer,
  output_tokens   integer,
  total_tokens    integer,
  latency_ms      integer,

  created_at      timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT ai_interaction_outcome_check CHECK (outcome = ANY (ARRAY[
    'ok','no_disponible'])),
  -- Nulos sí; negativos no. Un consumo negativo es un error de lectura del
  -- proveedor y guardarlo contamina cualquier suma posterior.
  CONSTRAINT ai_interaction_consumo_no_negativo CHECK (
    (prompt_tokens IS NULL OR prompt_tokens >= 0)
    AND (output_tokens IS NULL OR output_tokens >= 0)
    AND (total_tokens IS NULL OR total_tokens >= 0)
    AND (latency_ms IS NULL OR latency_ms >= 0)),
  CONSTRAINT ai_interaction_proveedor_dicho CHECK (
    length(btrim(provider)) >= 1 AND length(btrim(model)) >= 1)
);

CREATE INDEX IF NOT EXISTS ai_interaction_org_fecha_idx
  ON ai_interaction (organization_id, created_at DESC);
CREATE INDEX IF NOT EXISTS ai_interaction_proveedor_idx
  ON ai_interaction (provider, model, created_at DESC);

ALTER TABLE ai_interaction ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_interaction FORCE  ROW LEVEL SECURITY;

CREATE POLICY ai_interaction_propia ON ai_interaction
  USING      (organization_id = vt_current_org())
  WITH CHECK (organization_id = vt_current_org());

-- Ni UPDATE ni DELETE: ver «NO SE CORRIGE».
GRANT SELECT, INSERT ON ai_interaction TO vt_app_runtime;

COMMIT;
