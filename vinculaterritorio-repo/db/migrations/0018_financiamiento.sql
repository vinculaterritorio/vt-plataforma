-- =============================================================================
-- 0018 — Financiamiento y fomento (M13)
--
-- Requisitos, según ANX-08 hoja 4:
--   VT-M13-RF-001 fuentes de financiamiento        -> funding_source
--   VT-M13-RF-002 instrumento ≠ convocatoria       -> funding_instrument / funding_call
--   VT-M13-RF-003 fuente oficial y fecha de verif. -> official_url + verified_on
--   VT-M13-RF-004 buscar convocatorias             -> índices + servicio
--   VT-M13-RF-005 matching con empresas/proyectos  -> funding_prescreen
--   VT-M13-RF-006 P0 toda pre-evaluación NO VINCULANTE  -> ver «LOS DOS P0»
--   VT-AI-10-002 P0 la IA no presenta inferencias como decisiones oficiales de
--                    elegibilidad o adjudicación -> el mismo `outcome`: la base
--                    no admite «aprobado» ni «rechazado», así que no hay forma
--                    de escribir una decisión aunque se quisiera
--   VT-BPM-FUND-001 P0 lo mismo dicho desde el proceso: la pre-evaluación se
--                    presenta como preliminar y no vinculante. Es el mismo
--                    control -> la columna outcome, sin «aprobado» ni «rechazado»
--   VT-M13-RF-007 criterios cumplidos/faltantes/dudosos -> funding_prescreen_criterion
--   VT-M13-RF-008 workspace de preparación         -> funding_application
--   VT-M05-RF-011 proyecto <-> financiamiento      -> funding_application.project_id
--   VT-M13-RF-009 checklist y documentos           -> funding_application_item
--   VT-M13-RF-010 registrar presentación externa   -> submitted_on + submission_ref
--   VT-M13-RF-011 registrar resultado oficial      -> official_result + su fuente
--   VT-M13-RF-012 P0 no presentar la recomendación de IA como decisión oficial
--                    -> funding_prescreen.origin, ver la columna
--   VT-M13-RF-013 roles beneficiario/asesor/...    -> funding_application_party
--
-- --------------------------------------------------------------- LOS DOS P0
--
-- RF-006 y RF-012 son los dos únicos P0 del módulo y dicen casi lo mismo: una
-- pre-evaluación —la haga una persona o la IA— **no es una decisión**. Aquí no
-- se imponen con un aviso en la pantalla, que se puede quitar, sino con el
-- VOCABULARIO: los dos conjuntos de palabras son disjuntos y la base no deja
-- cruzarlos.
--
--   Una pre-evaluación sólo puede concluir  `probable`, `improbable` o
--   `requiere_revision`.  NO existe «aprobado» ni «rechazado» en su CHECK: no es
--   que esté desaconsejado, es que no se puede escribir.
--
--   Un resultado oficial sólo puede ser  `adjudicado`, `no_adjudicado` o
--   `desistido`, y **exige la fuente y la fecha en que se verificó**. Una
--   recomendación de IA jamás puede rellenar esos dos campos, porque hablan de
--   un documento externo que alguien fue a mirar.
--
-- El efecto es que ningún camino —ni un bug, ni un script, ni una IA— puede
-- convertir una estimación en una adjudicación: tendría que inventarse una URL y
-- una fecha de verificación, y eso ya no es un error, es una falsificación.
--
-- ------------------------------------------------------- LA FUENTE ES OBLIGATORIA
--
-- RF-003, y VT-AI-10-001 (P0) —«toda recomendación de financiamiento mantiene
-- fuente oficial, convocatoria y fecha de verificación»—, y VT-INT-FUND-001 (P0)
-- —«conservar organismo, fuente, referencia,
-- fecha y vigencia de convocatorias»— más VT-INT-DAT-002 —«registrar frescura y
-- fecha de fuente»—: son estas dos columnas, y `verified_on` es NOT NULL en las
-- tres tablas del catálogo. Una convocatoria sin `official_url` y sin
-- `verified_on` es un rumor.
-- El corpus de este proyecto ya tiene una lección al respecto: un fixture
-- generado no es un oráculo, sólo lo es uno recibido. Aquí se traduce en que
-- toda fuente, instrumento y convocatoria llevan de dónde salieron y cuándo se
-- comprobó por última vez.
-- =============================================================================

BEGIN;

-- ---------------------------------------------------------------- las fuentes
-- Catálogo COMPARTIDO, sin RLS: que CORFO exista no es información de nadie, y
-- una copia por organización haría imposible comparar convocatorias. Igual que
-- `capability_taxonomy` y `indicator_definition`.
CREATE TABLE IF NOT EXISTS funding_source (
  id   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  kind text NOT NULL,
  -- RF-003: sin esto es un rumor.
  official_url text NOT NULL,
  verified_on  date NOT NULL,
  verified_by  uuid REFERENCES vt_identity(id),
  created_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT funding_source_kind_check
    CHECK (kind = ANY (ARRAY['estado','regional','internacional','privado','universidad'])),
  CONSTRAINT funding_source_url_check CHECK (official_url ~ '^https?://')
);

-- RF-002. Un INSTRUMENTO es la figura permanente («Voucher de Innovación»); una
-- CONVOCATORIA es una apertura concreta con sus fechas. Confundirlos hace que
-- «postulamos al Voucher» no diga a cuál de las cinco aperturas.
CREATE TABLE IF NOT EXISTS funding_instrument (
  id        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_id uuid NOT NULL REFERENCES funding_source(id),
  name      text NOT NULL,
  description  text,
  official_url text NOT NULL,
  verified_on  date NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT funding_instrument_url_check CHECK (official_url ~ '^https?://'),
  CONSTRAINT funding_instrument_unico UNIQUE (source_id, name)
);

CREATE TABLE IF NOT EXISTS funding_call (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  instrument_id uuid NOT NULL REFERENCES funding_instrument(id),
  name        text NOT NULL,
  opens_on    date,
  closes_on   date,
  amount_max  numeric(14,2),
  currency    text NOT NULL DEFAULT 'CLP',
  official_url text NOT NULL,
  verified_on  date NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT funding_call_url_check CHECK (official_url ~ '^https?://'),
  CONSTRAINT funding_call_ventana_ordenada
    CHECK (closes_on IS NULL OR opens_on IS NULL OR closes_on >= opens_on),
  CONSTRAINT funding_call_monto_positivo CHECK (amount_max IS NULL OR amount_max > 0)
);

CREATE INDEX IF NOT EXISTS funding_call_cierre_idx ON funding_call (closes_on);
CREATE INDEX IF NOT EXISTS funding_call_instrumento_idx ON funding_call (instrument_id);

-- -------------------------------------------------- pre-evaluación (RF-005..007)
CREATE TABLE IF NOT EXISTS funding_prescreen (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organization(id),
  call_id         uuid NOT NULL REFERENCES funding_call(id),

  -- Qué se está pre-evaluando.
  subject_type text NOT NULL,
  subject_id   uuid NOT NULL,

  -- VT-M13-RF-012, y es P0: distinguir el origen es lo que permite auditar
  -- después cuántas estimaciones puso la máquina y cuántas sobrevivieron a una
  -- persona. El identificador va entero porque escrito «RF-012» no lo encuentra
  -- ningún barrido: figuró como no citado estando hecho y probado.
  origin text NOT NULL,

  -- RF-006, EL P0. Fíjate en lo que NO está: «aprobado» y «rechazado». No es que
  -- estén desaconsejados; es que la base no los admite.
  outcome text NOT NULL,
  rationale text NOT NULL,

  created_by uuid REFERENCES vt_identity(id),
  created_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT funding_prescreen_subject_check
    CHECK (subject_type = ANY (ARRAY['project','challenge','organization'])),
  CONSTRAINT funding_prescreen_origin_check
    CHECK (origin = ANY (ARRAY['manual','ia'])),
  CONSTRAINT funding_prescreen_outcome_check
    CHECK (outcome = ANY (ARRAY['probable','improbable','requiere_revision'])),
  -- Una estimación sin fundamento no se puede discutir, y lo que no se puede
  -- discutir no se puede corregir.
  CONSTRAINT funding_prescreen_fundamento CHECK (length(btrim(rationale)) >= 20)
);

CREATE INDEX IF NOT EXISTS funding_prescreen_sujeto_idx
  ON funding_prescreen (subject_type, subject_id);

-- RF-007. Cumplidos, faltantes y dudosos: los tres, y «dudoso» es el que hace
-- honesta la lista. Sin él, todo criterio inseguro acabaría en «cumplido».
CREATE TABLE IF NOT EXISTS funding_prescreen_criterion (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  prescreen_id uuid NOT NULL REFERENCES funding_prescreen(id) ON DELETE CASCADE,
  label  text NOT NULL,
  status text NOT NULL,
  note   text,
  CONSTRAINT funding_prescreen_criterion_status_check
    CHECK (status = ANY (ARRAY['cumplido','faltante','dudoso'])),
  CONSTRAINT funding_prescreen_criterion_label CHECK (length(btrim(label)) >= 3)
);

CREATE INDEX IF NOT EXISTS funding_prescreen_criterion_idx
  ON funding_prescreen_criterion (prescreen_id, status);

-- --------------------------------------------- preparación y resultado (RF-008..011)
CREATE TABLE IF NOT EXISTS funding_application (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organization(id),
  call_id         uuid NOT NULL REFERENCES funding_call(id),
  project_id      uuid REFERENCES project(id),

  title  text NOT NULL,
  status text NOT NULL DEFAULT 'preparacion',

  -- RF-010. La presentación ocurre FUERA: esto registra que ocurrió y con qué
  -- folio, no la sustituye.
  submitted_on   date,
  submission_ref text,

  -- RF-011, la otra mitad del P0. Un resultado oficial exige de dónde salió y
  -- cuándo se verificó: una recomendación de IA no puede rellenar eso porque
  -- habla de un documento externo que alguien fue a mirar.
  official_result     text,
  result_source_url   text,
  result_verified_on  date,

  created_by uuid REFERENCES vt_identity(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT funding_application_status_check
    CHECK (status = ANY (ARRAY['preparacion','presentada','cerrada'])),

  -- Vocabulario DISJUNTO del de la pre-evaluación. Ver «LOS DOS P0».
  CONSTRAINT funding_application_result_check
    CHECK (official_result IS NULL
           OR official_result = ANY (ARRAY['adjudicado','no_adjudicado','desistido'])),

  -- El P0 con dientes: no hay resultado oficial sin fuente verificable y fecha.
  CONSTRAINT funding_application_resultado_verificado CHECK (
    (official_result IS NOT NULL)
    = (result_source_url IS NOT NULL AND result_verified_on IS NOT NULL)
  ),
  CONSTRAINT funding_application_result_url_check
    CHECK (result_source_url IS NULL OR result_source_url ~ '^https?://'),

  -- Presentada exige fecha; en preparación no la lleva.
  CONSTRAINT funding_application_presentacion_coherente
    CHECK ((status IN ('presentada','cerrada')) = (submitted_on IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS funding_application_org_idx
  ON funding_application (organization_id, status);

-- RF-009. Checklist con documento opcional: hay ítems que son un papel y otros
-- que son un hecho («la empresa tiene inicio de actividades»).
CREATE TABLE IF NOT EXISTS funding_application_item (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL REFERENCES funding_application(id) ON DELETE CASCADE,
  label     text NOT NULL,
  required  boolean NOT NULL DEFAULT true,
  done      boolean NOT NULL DEFAULT false,
  file_id   uuid REFERENCES file_asset(id),
  note      text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT funding_application_item_label CHECK (length(btrim(label)) >= 3)
);

CREATE INDEX IF NOT EXISTS funding_application_item_idx
  ON funding_application_item (application_id, done);

-- RF-013. Quién es qué en esta postulación.
CREATE TABLE IF NOT EXISTS funding_application_party (
  application_id  uuid NOT NULL REFERENCES funding_application(id) ON DELETE CASCADE,
  organization_id uuid NOT NULL REFERENCES organization(id),
  role      text NOT NULL,
  added_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (application_id, organization_id, role),
  CONSTRAINT funding_application_party_role_check
    CHECK (role = ANY (ARRAY['beneficiario','asesor','operador','financiador']))
);

-- ---------------------------------------------------------------------- RLS
-- El catálogo (fuentes, instrumentos, convocatorias) NO lleva RLS: es común.
-- Lo que una organización piensa o prepara, sí.
ALTER TABLE funding_prescreen           ENABLE ROW LEVEL SECURITY;
ALTER TABLE funding_prescreen           FORCE  ROW LEVEL SECURITY;
ALTER TABLE funding_prescreen_criterion ENABLE ROW LEVEL SECURITY;
ALTER TABLE funding_prescreen_criterion FORCE  ROW LEVEL SECURITY;
ALTER TABLE funding_application         ENABLE ROW LEVEL SECURITY;
ALTER TABLE funding_application         FORCE  ROW LEVEL SECURITY;
ALTER TABLE funding_application_item    ENABLE ROW LEVEL SECURITY;
ALTER TABLE funding_application_item    FORCE  ROW LEVEL SECURITY;
ALTER TABLE funding_application_party   ENABLE ROW LEVEL SECURITY;
ALTER TABLE funding_application_party   FORCE  ROW LEVEL SECURITY;

CREATE POLICY funding_prescreen_tenant_isolation ON funding_prescreen
  USING      (organization_id = vt_current_org())
  WITH CHECK (organization_id = vt_current_org());

CREATE POLICY funding_application_tenant_isolation ON funding_application
  USING      (organization_id = vt_current_org())
  WITH CHECK (organization_id = vt_current_org());

CREATE POLICY funding_prescreen_criterion_tenant_isolation ON funding_prescreen_criterion
  USING      (EXISTS (SELECT 1 FROM funding_prescreen p WHERE p.id = prescreen_id))
  WITH CHECK (EXISTS (SELECT 1 FROM funding_prescreen p WHERE p.id = prescreen_id));

CREATE POLICY funding_application_item_tenant_isolation ON funding_application_item
  USING      (EXISTS (SELECT 1 FROM funding_application a WHERE a.id = application_id))
  WITH CHECK (EXISTS (SELECT 1 FROM funding_application a WHERE a.id = application_id));

CREATE POLICY funding_application_party_tenant_isolation ON funding_application_party
  USING      (EXISTS (SELECT 1 FROM funding_application a WHERE a.id = application_id))
  WITH CHECK (EXISTS (SELECT 1 FROM funding_application a WHERE a.id = application_id));

-- ------------------------------------------------------------------- grants
-- El catálogo se lee, no se escribe desde una organización: mantenerlo es de
-- plataforma, como la taxonomía de capacidades. Que cada institución pudiera
-- añadir su propia versión de «Voucher de Innovación» rompería RF-004.
GRANT SELECT ON funding_source, funding_instrument, funding_call TO vt_app_runtime;

-- Sin DELETE en la pre-evaluación: si se estimó algo y luego se falló, esa
-- estimación es justo lo que hay que poder revisar.
GRANT SELECT, INSERT ON funding_prescreen, funding_prescreen_criterion
  TO vt_app_runtime;
GRANT SELECT, INSERT, UPDATE ON funding_application, funding_application_item
  TO vt_app_runtime;
GRANT SELECT, INSERT, DELETE ON funding_application_party TO vt_app_runtime;

COMMIT;
