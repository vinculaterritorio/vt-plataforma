-- =============================================================================
-- 0044 — De dónde salió cada campo: máquina o persona.
--
-- VT-M12-RF-010, «distinguir sugerencia de IA de dato validado». Medido y
-- escrito en la declaración de trazabilidad: «ni `need` ni `challenge` tienen
-- columna que marque qué vino de la máquina, y `ai_interaction` registra QUE
-- hubo una interacción sobre un sujeto, no QUÉ dato sugirió».
--
-- El patrón que faltaba ya existe en este repositorio: `funding_prescreen.origin`
-- con CHECK ('manual','ia'), de la migración 0018. Aquí se usa el mismo
-- vocabulario a propósito —dos formas de decir lo mismo en una base son dos
-- consultas distintas para la misma pregunta—.
--
-- --------------------------------------------------- POR QUÉ UNA TABLA Y NO UNA COLUMNA
--
-- Una columna `origin` en `need` diría de dónde vino LA FILA, y eso no es la
-- pregunta. Una necesidad la escribe una persona y luego la IA sugiere su
-- descripción: la fila es mixta, y el requisito pregunta por el DATO, no por el
-- registro. Con una fila por campo, «esta descripción la propuso la máquina y
-- nadie la ha tocado desde entonces» tiene respuesta, y «el título lo escribió
-- una persona» también.
--
-- ------------------------------------------------------------------- LOS TRES ORÍGENES
--
-- 'ia'         la máquina lo propuso y se aplicó tal cual.
-- 'ia_editado' la máquina lo propuso y una persona lo cambió antes de aplicarlo.
-- 'manual'     lo escribió una persona.
--
-- El del medio es el que hace honesta la distinción. Sin él, un texto que la IA
-- propuso y una persona reescribió entero tendría que contarse como una de las
-- dos cosas, y las dos serían mentira. Es la misma lección que
-- `funding_prescreen_criterion`, donde «dudoso» evita que todo criterio inseguro
-- acabe en «cumplido».
--
-- ------------------------------------------------------------- LO QUE ESTO NO HACE
--
-- No guarda el texto sugerido ni el aplicado: eso ya vive en la columna del
-- dominio y en el historial. Guarda de dónde vino lo que hay AHORA, y por eso
-- cada aplicación reemplaza la fila anterior en vez de acumular. El rastro de
-- las aplicaciones sucesivas es `audit_event`, que sigue siendo append-only.
--
-- Ejecutar como vt_migrator.
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS field_origin (
  organization_id uuid NOT NULL REFERENCES organization(id),

  subject_type    text NOT NULL,
  subject_id      uuid NOT NULL,
  field           text NOT NULL,

  origin          text NOT NULL,

  /* Quién lo dejó así. NULL si fue la máquina sin intervención, que hoy no
     ocurre —toda sugerencia la aplica una persona (HITL-2, ADR-006)— pero la
     columna no lo da por hecho. */
  decided_by      uuid REFERENCES vt_identity(id),
  decided_at      timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT field_origin_pk PRIMARY KEY (organization_id, subject_type, subject_id, field),

  -- El mismo vocabulario que funding_prescreen.origin, más el del medio.
  CONSTRAINT field_origin_origen_check
    CHECK (origin = ANY (ARRAY['manual','ia','ia_editado'])),

  CONSTRAINT field_origin_sujeto_check
    CHECK (subject_type = ANY (ARRAY['need','challenge'])),

  -- Un nombre de campo es un identificador de la aplicación, no texto libre.
  CONSTRAINT field_origin_campo_es_identificador
    CHECK (field ~ '^[a-z_]{2,40}$')
);

ALTER TABLE field_origin ENABLE ROW LEVEL SECURITY;
ALTER TABLE field_origin FORCE  ROW LEVEL SECURITY;

DROP POLICY IF EXISTS field_origin_tenant_isolation ON field_origin;
CREATE POLICY field_origin_tenant_isolation ON field_origin
  USING      (organization_id = vt_current_org())
  WITH CHECK (organization_id = vt_current_org());

-- UPDATE sí —una nueva aplicación reemplaza el origen del campo—, DELETE no: que
-- un dato dejara de tener origen registrado sería indistinguible de que nunca lo
-- hubiera tenido, y esa ambigüedad es justo lo que el requisito quiere quitar.
GRANT SELECT, INSERT, UPDATE ON field_origin TO vt_app_runtime;

COMMIT;
