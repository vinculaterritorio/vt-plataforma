-- =============================================================================
-- 0020 — Repositorio de conocimiento (M11)
--
-- Requisitos, según ANX-08 hoja 4:
--   VT-M11-RF-001 crear activos de conocimiento        -> knowledge_asset
--   VT-M11-RF-002 relacionar con fuente o proyecto     -> source_type/source_id
--   VT-M11-RF-003 NO publicar automáticamente (P0)     -> ver «PUBLICAR ES UN ACTO»
--   VT-M11-RF-004 definir visibilidad                  -> visibility + políticas
--   VT-M11-RF-005 búsqueda temática                    -> topics + índices GIN
--   VT-M11-RF-006 búsqueda semántica autorizada        -> ver «LO QUE NO ESTÁ»
--   VT-M11-RF-007 registrar aprendizajes               -> knowledge_lesson
--   VT-M11-RF-008 mantener procedencia                 -> permiso de UPDATE por columna
--
-- ------------------------------------------------ PUBLICAR ES UN ACTO (RF-003)
--
-- Es el único P0 del módulo y lo que protege es concreto: los entregables de un
-- proyecto suelen llevar dentro información de la empresa que lo encargó.
-- Publicarlos porque el proyecto terminó la filtra sin que nadie lo haya
-- decidido, y después ya salió.
--
-- La palabra del requisito es «automáticamente», así que el control tiene que
-- estar donde lo automático no llega. Dos barreras, y ninguna es una promesa
-- del código de aplicación:
--
--   1. `status = 'publicado'` EXIGE que existan a la vez una persona
--      (`published_by`), una hora (`published_at`) y una razón escrita de al
--      menos 20 caracteres. Es la misma forma que la lista corta de M04 y la
--      selección de M07. Un proceso que reaccione al cierre de un proyecto
--      tendría que inventar las tres.
--   2. No hay ningún disparador sobre `project`, y la suite lo comprueba contra
--      `pg_trigger` en vez de afirmarlo. Es la diferencia entre «no lo
--      escribimos» y «no hay por dónde».
--
-- Y lo que se publicó no vuelve a borrador: se retira, también con hora y
-- motivo. Fingir que nunca salió es peor que registrar que salió y se retiró.
--
-- ------------------------------------------ LA PROCEDENCIA NO SE EDITA (RF-008)
--
-- «Mantener procedencia» no se cumple guardando una columna: se cumple si esa
-- columna no se puede cambiar después. `source_type` y `source_id` se fijan al
-- crear —el INSERT es de tabla— y NO están en el GRANT UPDATE, que es por
-- columna. Intentar reescribirlos es «permission denied», no una regla que un
-- servicio pueda olvidar aplicar.
--
-- --------------------------------------------------------------- LO QUE NO ESTÁ
--
-- RF-006, «búsqueda semántica autorizada», NO está implementado. Lo que hay es
-- búsqueda temática y léxica (RF-005). Resolver RF-006 con un ILIKE y llamarlo
-- semántico sería declarar cumplido un requisito que no lo está; queda anotado
-- como pendiente. La mitad difícil de RF-006 —«autorizada»— sí está resuelta de
-- antemano —y eso es VT-SEC-SEARCH-001 y VT-UX-SRCH-001, los dos P0 y los dos
-- diciendo lo mismo desde su lado: «aplicar autorización también a
-- resultados y metadatos de búsqueda»—: cualquier búsqueda corre bajo RLS, así que ningún ranking podrá
-- devolver un activo que quien pregunta no puede ver.
--
-- Visibilidad (RF-004): dos niveles, `institucional` y `ecosistema`, los mismos
-- de M02. No hay «público sin sesión»: eso exigiría una superficie sin
-- autenticar que hoy no existe, y añadirla por si acaso es lo contrario de
-- denegar por omisión.
-- =============================================================================
BEGIN;

CREATE TABLE IF NOT EXISTS knowledge_asset (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organization(id),
  kind            text NOT NULL,
  title           text NOT NULL,
  summary         text,
  visibility      text NOT NULL DEFAULT 'institucional',
  status          text NOT NULL DEFAULT 'borrador',
  topics          text[] NOT NULL DEFAULT '{}',

  -- Procedencia — y VT-DAT-001, «registrar procedencia de datos relevantes».
  -- Se fija al crear y no se edita: ver el GRANT del final. No es el único sitio
  -- donde se guarda de dónde salió un dato —`indicator_measurement.source`,
  -- `funding_source.official_url` con su `verified_on`, `funding_application.
  -- result_source_url`— pero sí el que lo nombra.
  source_type     text,
  source_id       uuid,
  source_note     text,

  -- Publicación: persona, hora y razón. Las tres o ninguna.
  published_at    timestamptz,
  published_by    uuid REFERENCES vt_identity(id),
  publication_rationale text,

  -- Retiro: también con hora y motivo.
  retired_at      timestamptz,
  retired_reason  text,

  created_by      uuid REFERENCES vt_identity(id),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT knowledge_asset_kind_check CHECK (kind = ANY (ARRAY[
    'informe','metodologia','dato','leccion','publicacion','otro'])),
  CONSTRAINT knowledge_asset_visibility_check CHECK (visibility = ANY (ARRAY[
    'institucional','ecosistema'])),
  CONSTRAINT knowledge_asset_status_check CHECK (status = ANY (ARRAY[
    'borrador','publicado','retirado'])),
  CONSTRAINT knowledge_asset_titulo_util CHECK (length(btrim(title)) >= 3),

  -- RF-003, barrera 1.
  CONSTRAINT knowledge_asset_publicar_es_un_acto CHECK (
    status <> 'publicado' OR (
      published_at IS NOT NULL
      AND published_by IS NOT NULL
      AND publication_rationale IS NOT NULL
      AND length(btrim(publication_rationale)) >= 20)),

  -- Lo que se publicó no vuelve a ser un borrador.
  CONSTRAINT knowledge_asset_borrador_nunca_se_publico CHECK (
    status <> 'borrador' OR published_at IS NULL),

  CONSTRAINT knowledge_asset_retirar_es_un_acto CHECK (
    (status = 'retirado') = (
      retired_at IS NOT NULL
      AND retired_reason IS NOT NULL
      AND length(btrim(retired_reason)) >= 20)),
  CONSTRAINT knowledge_asset_solo_se_retira_lo_publicado CHECK (
    status <> 'retirado' OR published_at IS NOT NULL),

  CONSTRAINT knowledge_asset_procedencia_coherente CHECK (
    (source_type IS NULL) = (source_id IS NULL)),
  CONSTRAINT knowledge_asset_source_type_check CHECK (
    source_type IS NULL OR source_type = ANY (ARRAY[
      'project','challenge','need','meeting','externo']))
);

CREATE INDEX IF NOT EXISTS knowledge_asset_org_status_idx
  ON knowledge_asset (organization_id, status);
CREATE INDEX IF NOT EXISTS knowledge_asset_procedencia_idx
  ON knowledge_asset (source_type, source_id);
-- RF-005: por tema y por texto. Las dos son GIN porque las dos son de conjunto.
CREATE INDEX IF NOT EXISTS knowledge_asset_topics_idx
  ON knowledge_asset USING gin (topics);
CREATE INDEX IF NOT EXISTS knowledge_asset_texto_idx
  ON knowledge_asset USING gin (
    to_tsvector('spanish', title || ' ' || coalesce(summary, '')));

-- RF-007. Se añade uno nuevo; no se corrige el anterior (no hay UPDATE).
CREATE TABLE IF NOT EXISTS knowledge_lesson (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  asset_id    uuid NOT NULL REFERENCES knowledge_asset(id) ON DELETE CASCADE,
  statement   text NOT NULL,
  context     text,
  recorded_by uuid REFERENCES vt_identity(id),
  recorded_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT knowledge_lesson_dice_algo CHECK (length(btrim(statement)) >= 10)
);
CREATE INDEX IF NOT EXISTS knowledge_lesson_asset_idx
  ON knowledge_lesson (asset_id, recorded_at DESC);

-- --------------------------------------------------------------------- RLS
ALTER TABLE knowledge_asset  ENABLE ROW LEVEL SECURITY;
ALTER TABLE knowledge_asset  FORCE  ROW LEVEL SECURITY;
ALTER TABLE knowledge_lesson ENABLE ROW LEVEL SECURITY;
ALTER TABLE knowledge_lesson FORCE  ROW LEVEL SECURITY;

CREATE POLICY knowledge_asset_propia ON knowledge_asset
  USING      (organization_id = vt_current_org())
  WITH CHECK (organization_id = vt_current_org());

-- Sólo lectura, y sólo de lo publicado: un borrador es de su organización y de
-- nadie más. Sin WITH CHECK a propósito: ver el caso 12 de la suite.
CREATE POLICY knowledge_asset_publicada_lectura ON knowledge_asset
  FOR SELECT
  USING (status = 'publicado'
         AND visibility = 'ecosistema'
         AND organization_id <> vt_current_org());

-- El aprendizaje es de quien es el activo. Que otra organización pueda ver un
-- activo publicado no la hace dueña de lo que se aprendió con él; si algún día
-- se quiere comentario cruzado, es una decisión de producto, no un descuido.
CREATE POLICY knowledge_lesson_de_su_activo ON knowledge_lesson
  USING      (EXISTS (SELECT 1 FROM knowledge_asset a
                       WHERE a.id = asset_id AND a.organization_id = vt_current_org()))
  WITH CHECK (EXISTS (SELECT 1 FROM knowledge_asset a
                       WHERE a.id = asset_id AND a.organization_id = vt_current_org()));

-- ------------------------------------------------------------------- grants
-- El UPDATE es POR COLUMNA y ahí está RF-008: `source_type`, `source_id`,
-- `source_note`, `created_by` y `created_at` no aparecen, así que la procedencia
-- de un activo es la que tuvo al nacer. Tampoco hay DELETE: un activo retirado
-- es justo lo que hay que poder revisar después.
GRANT SELECT, INSERT ON knowledge_asset TO vt_app_runtime;
GRANT UPDATE (title, summary, visibility, status, topics,
              published_at, published_by, publication_rationale,
              retired_at, retired_reason, updated_at)
  ON knowledge_asset TO vt_app_runtime;
GRANT SELECT, INSERT ON knowledge_lesson TO vt_app_runtime;

COMMIT;
