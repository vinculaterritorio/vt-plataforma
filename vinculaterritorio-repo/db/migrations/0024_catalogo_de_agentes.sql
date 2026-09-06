-- =============================================================================
-- 0024 — Catálogo de agentes de IA (M12, VT-M12-RF-003)
--
-- Requisito, según ANX-08 hoja 4:
--   VT-M12-RF-003 (P1) «Configurar agentes por función»
--
-- Tres requisitos de la familia de IA son estas columnas:
--   VT-AI-ARCH-004  agentes especializados y limitados por función -> `purpose`,
--                   y `code` restringido al catálogo de ANX-09 por CHECK: no se
--                   inventa un agente, se elige de una lista congelada
--   VT-AI-GOV-002   versionar prompts e instrucciones -> `prompt_version`, que
--                   viaja también a cada `ai_interaction`: se puede reconstruir
--                   con qué versión se produjo una salida pasada
--   VT-AI-BPM-001   la autorización humana definida -> `hitl_level`, que es POR
--                   AGENTE y no una regla global
--
-- Y ADR-006 §5: «cualquier agente, modelo, integración o tool puede
-- deshabilitarse en caliente ante un incidente». Hasta ahora el kill switch era
-- UNO GLOBAL (`AI_KILL_SWITCH`): apagar la estructuración de necesidades
-- apagaba también todo lo demás. Un interruptor por agente es lo que el ADR
-- pide, y `ai_agent.enabled` es ese interruptor.
--
-- ------------------------------------------------------------- LOS CÓDIGOS
--
-- 'AI-01'..'AI-11' NO se inventan aquí: son los de ANX-09 hoja 3
-- (Catalogo_Agentes_IA, columna «Agent ID»), y el nombre, el output y el nivel
-- HITL de cada fila salen literalmente de esa hoja. El CHECK sobre `code` es la
-- copia de esa lista en el motor: un 'AI-12' o un 'ai-01' no entran.
--
-- --------------------------------------------------- POR QUÉ EL CHECK IMPORTA
--
-- `ai_interaction.purpose` aceptaba CUALQUIER cadena. La tabla no tiene UPDATE
-- ni DELETE —a propósito, 0022—, así que un error de tecleo en el código del
-- agente se guardaba para siempre y ninguna suma por agente volvía a cuadrar.
-- Ahora `purpose` está atado al catálogo y `agent_code` lleva clave foránea.
--
-- El CHECK de `purpose` va NOT VALID **a propósito**: las filas ya escritas
-- dicen 'estructurar_necesidad' y no se pueden corregir (append-only). NOT VALID
-- ata lo que se escriba de aquí en adelante y deja en paz lo ya escrito. Es lo
-- mismo que hacen `agent_code` y `prompt_version` siendo NULL-ables.
--
-- COSTE, dicho antes de que ocurra: con el CHECK estricto, una llamada con un
-- código no catalogado deja de registrarse —el INSERT falla— y el registro de
-- consumo pierde esa fila. Por eso el INSERT del registro sigue sin tumbar la
-- petición (usage.service / needs.controller lo capturan y avisan): se pierde
-- la anotación, nunca la ayuda que alguien pidió.
--
-- ------------------------------------------------------------------ GLOBAL
--
-- `ai_agent` NO lleva `organization_id` y por eso NO lleva RLS: es un catálogo
-- de plataforma, igual que `capability_taxonomy`. El día que un tenant quiera
-- su propia configuración de agentes, eso es otra tabla —con `organization_id`
-- y con RLS—, no una columna aquí.
--
-- Escritura sólo por migración, mismo criterio que `ai_interaction`: al rol de
-- la aplicación se le da SELECT y nada más.
-- =============================================================================
BEGIN;

CREATE TABLE IF NOT EXISTS ai_agent (
  -- El código ES la clave: es lo que ANX-09 usa para nombrar al agente y lo que
  -- queda escrito en cada fila del registro de consumo.
  code           text PRIMARY KEY,
  name           text NOT NULL,
  -- Qué produce el agente (columna «Outputs» de ANX-09). No es texto de venta:
  -- es lo que alguien lee para decidir si este agente es el que necesita.
  purpose        text NOT NULL,

  -- ADR-006 §5, por agente. `false` es el interruptor: el registro se niega a
  -- construirlo y quien lo pidió recibe «no disponible», que el producto ya
  -- sabe traducir a «puedes seguir trabajando y guardar con normalidad».
  enabled        boolean NOT NULL DEFAULT true,

  -- NULL = hereda del entorno (AI_PROVIDER / GEMINI_MODEL). Un valor aquí manda
  -- sobre el entorno: es la forma de tener un agente barato y otro caro sin dos
  -- despliegues. Se guarda ya normalizado —minúsculas y sin espacios— porque
  -- ' Gemini ' no coincidiría con 'gemini' y el registro elegiría el mock sin
  -- decir nada.
  provider       text,
  model          text,

  -- Nivel de confirmación humana de ANX-09. Es dato del catálogo: hoy no lo
  -- consume el código, y decirlo es más honesto que fingir que lo aplica.
  hitl_level     text NOT NULL,
  -- Versión del prompt con el que corre. NULL = todavía no hay prompt escrito
  -- para este agente.
  prompt_version text,

  created_at     timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT ai_agent_code_de_anx09 CHECK (code = ANY (ARRAY[
    'AI-01','AI-02','AI-03','AI-04','AI-05','AI-06',
    'AI-07','AI-08','AI-09','AI-10','AI-11'])),
  CONSTRAINT ai_agent_hitl_de_anx09 CHECK (hitl_level = ANY (ARRAY[
    'HITL-1','HITL-1/2','HITL-2','HITL-2/3'])),
  -- Ni cadena vacía ni mayúsculas ni espacios: una variante que no coincide con
  -- lo que el registro compara es peor que un NULL, porque NULL sí significa
  -- «hereda» y ' Gemini ' significa «no encontré ese proveedor».
  CONSTRAINT ai_agent_provider_normalizado CHECK (
    provider IS NULL OR (length(btrim(provider)) >= 1 AND provider = lower(btrim(provider)))),
  CONSTRAINT ai_agent_model_dicho CHECK (
    model IS NULL OR length(btrim(model)) >= 1),
  CONSTRAINT ai_agent_nombre_dicho CHECK (
    length(btrim(name)) >= 1 AND length(btrim(purpose)) >= 1)
);

-- ----------------------------------------------------------------- semilla
--
-- Los once de ANX-09 hoja 3, literal. `enabled` dice si se puede INVOCAR, y
-- sólo AI-01 tiene implementación (modules/ai + needs.controller): los otros
-- diez entran deshabilitados para que el catálogo no prometa lo que no existe.
-- Encenderlos sin escribir el agente no enciende nada.
INSERT INTO ai_agent (code, name, purpose, enabled, hitl_level, prompt_version) VALUES
  ('AI-01', 'Estructuración de necesidades/desafíos',
   'Need/Challenge estructurado; faltantes; categorías; duplicados sugeridos',
   true,  'HITL-1/2', 'v1'),
  ('AI-02', 'Admisibilidad',
   'Chequeo de completitud; inconsistencias; preguntas; sugerencia preliminar',
   false, 'HITL-2/3', NULL),
  ('AI-03', 'Matching',
   'Candidatos; fit; explicación; factores; limitaciones',
   false, 'HITL-2',   NULL),
  ('AI-04', 'Formulación de proyectos',
   'Objetivos; alcance; actividades; hitos; entregables; riesgos; indicadores borrador',
   false, 'HITL-2',   NULL),
  ('AI-05', 'Reuniones',
   'Resumen; acuerdos; acciones; responsables; fechas',
   false, 'HITL-2',   NULL),
  ('AI-06', 'Monitoreo de proyectos',
   'Alertas; retrasos; pendientes; riesgos sugeridos',
   false, 'HITL-1/2', NULL),
  ('AI-07', 'Indicadores',
   'Explicación; anomalías; tendencias; narrativa',
   false, 'HITL-1/2', NULL),
  ('AI-08', 'Repositorio y conocimiento',
   'Búsqueda semántica; resumen; casos similares; lecciones',
   false, 'HITL-1',   NULL),
  ('AI-09', 'Formación continua',
   'Clusters; recomendaciones; capacidades; borradores de contenido',
   false, 'HITL-1/2', NULL),
  ('AI-10', 'Financiamiento y fomento',
   'Comparación; match; pre-evaluación no vinculante; checklist; borradores',
   false, 'HITL-2/3', NULL),
  ('AI-11', 'Copiloto Secretaría Técnica',
   'Resumen operativo; prioridades; matching; reportes',
   false, 'HITL-1/2', NULL)
ON CONFLICT (code) DO NOTHING;

-- ------------------------------------------- el registro apunta al catálogo
ALTER TABLE ai_interaction ADD COLUMN IF NOT EXISTS agent_code     text;
ALTER TABLE ai_interaction ADD COLUMN IF NOT EXISTS prompt_version text;

DO $migracion$
BEGIN
  -- Clave foránea y no CHECK: la lista de agentes vive en `ai_agent`, y una
  -- copia de esa lista dentro de otro CHECK se queda vieja sin avisar.
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ai_interaction_agente_del_catalogo') THEN
    ALTER TABLE ai_interaction
      ADD CONSTRAINT ai_interaction_agente_del_catalogo
      FOREIGN KEY (agent_code) REFERENCES ai_agent(code);
  END IF;

  -- NOT VALID: ata lo nuevo, respeta lo ya escrito (ver cabecera).
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ai_interaction_purpose_catalogado') THEN
    ALTER TABLE ai_interaction
      ADD CONSTRAINT ai_interaction_purpose_catalogado
      CHECK (purpose = ANY (ARRAY[
        'AI-01','AI-02','AI-03','AI-04','AI-05','AI-06',
        'AI-07','AI-08','AI-09','AI-10','AI-11'])) NOT VALID;
  END IF;
END
$migracion$;

CREATE INDEX IF NOT EXISTS ai_interaction_agente_idx
  ON ai_interaction (agent_code, created_at DESC);

-- Lectura y nada más: el catálogo se cambia con una migración revisada, no en
-- caliente por la aplicación. Mismo criterio que `ai_interaction`.
GRANT SELECT ON ai_agent TO vt_app_runtime;

COMMIT;
