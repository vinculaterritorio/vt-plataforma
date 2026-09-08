-- =============================================================================
-- 0021 — Formación continua (M08)
--
-- Requisitos, según ANX-08 hoja 4:
--   VT-M08-RF-001 registrar brecha formativa            -> training_gap
--   VT-M08-RF-002 relacionar con empresa/sector/territorio -> ver «UN ÁMBITO ES UNO»
--   VT-M08-RF-003 agregar brechas de varias organizaciones -> ver «AGRUPAR NO ES REVELAR»
--   VT-M08-RF-004 buscar oferta formativa existente     -> training_offer + índices
--   VT-M08-RF-005 relacionar oferta con brecha          -> training_offer_gap
--   VT-M08-RF-006 registrar nueva oferta                -> training_offer
--   VT-M08-RF-007 gestionar participación               -> training_enrollment
--   VT-M08-RF-008 registrar finalización y resultados   -> ver «FINALIZADA CON RESULTADO»
--
-- ------------------------------------------- AGRUPAR NO ES REVELAR (RF-003)
--
-- El requisito pide «agregar brechas compatibles de VARIAS organizaciones», y
-- eso choca de frente con el aislamiento por organización: agrupar la brecha de
-- una empresa con la de otra revela que ambas tienen ese hueco. Puede ser
-- información comercial —quién no sabe hacer qué— y no la decide quien agrupa.
--
-- La respuesta es la de M02: la dueña marca su brecha como `ecosistema`, o no la
-- marca. Y no se pide por favor:
--
--   clusterable  boolean GENERATED ALWAYS AS (visibility = 'ecosistema') STORED
--
-- y `training_gap_cluster_member` la referencia con una clave foránea compuesta
-- contra `(id, clusterable)`, con su propia columna fijada a `true`. Da igual
-- que la comprobación de claves foráneas se salte RLS —que se la salta, está
-- medido en este repositorio más de una vez—: lo que se comprueba aquí no es si
-- la fila se ve, es cuánto vale su columna. Misma técnica que 0011, 0014, 0015 y
-- 0019.
--
-- Lo que esto NO resuelve: quien agrupa ve el título de la brecha ajena, porque
-- para eso la compartieron. Si algún día hace falta agregación ciega —contar sin
-- ver— eso es otra cosa y necesita otro diseño; fingir que esto ya lo hace sería
-- peor que no tenerlo.
--
-- ------------------------------------------------ UN ÁMBITO ES UNO (RF-002)
--
-- «Empresa, sector o territorio» son tres cosas distintas y una brecha tiene
-- una. `empresa` exige la organización y prohíbe la etiqueta; `sector` y
-- `territorio` exigen la etiqueta y prohíben la organización. Sin el CHECK cabe
-- una brecha «de la empresa Agroindustria», que no es ni una cosa ni la otra y
-- no se puede agrupar con nada.
--
-- --------------------------------------- FINALIZADA CON RESULTADO (RF-008)
--
-- «Registrar finalización y resultados», en singular las dos: `finalizada`
-- EQUIVALE a tener fecha y resultado. Una participación marcada como terminada
-- sin decir cómo terminó ocupa el lugar de un dato y no es uno.
-- =============================================================================
BEGIN;

CREATE TABLE IF NOT EXISTS training_gap (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organization(id),
  title           text NOT NULL,
  description     text,

  -- RF-002. Uno de los tres, y sólo uno.
  scope_type      text NOT NULL DEFAULT 'empresa',
  scope_organization_id uuid REFERENCES organization(id),
  scope_label     text,

  headcount       integer NOT NULL DEFAULT 1,
  priority        text NOT NULL DEFAULT 'media',
  visibility      text NOT NULL DEFAULT 'institucional',
  status          text NOT NULL DEFAULT 'abierta',

  -- RF-003. Generada: no se puede poner a mano ni olvidar de actualizar.
  clusterable     boolean GENERATED ALWAYS AS (visibility = 'ecosistema') STORED,

  created_by      uuid REFERENCES vt_identity(id),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT training_gap_titulo_util CHECK (length(btrim(title)) >= 3),
  CONSTRAINT training_gap_scope_type_check CHECK (scope_type = ANY (ARRAY[
    'empresa','sector','territorio'])),
  CONSTRAINT training_gap_priority_check CHECK (priority = ANY (ARRAY[
    'baja','media','alta'])),
  CONSTRAINT training_gap_visibility_check CHECK (visibility = ANY (ARRAY[
    'institucional','ecosistema'])),
  CONSTRAINT training_gap_status_check CHECK (status = ANY (ARRAY[
    'abierta','en_curso','cubierta','cerrada'])),
  CONSTRAINT training_gap_headcount_positivo CHECK (headcount >= 1),

  -- RF-002: o la organización, o la etiqueta. Nunca las dos, nunca ninguna.
  CONSTRAINT training_gap_ambito_es_uno CHECK (
    (scope_type = 'empresa'
       AND scope_organization_id IS NOT NULL AND scope_label IS NULL)
    OR (scope_type IN ('sector','territorio')
       AND scope_label IS NOT NULL AND scope_organization_id IS NULL)),

  -- La clave que hace posible la foránea compuesta de los miembros del grupo.
  CONSTRAINT training_gap_agrupable_uk UNIQUE (id, clusterable)
);

CREATE INDEX IF NOT EXISTS training_gap_org_status_idx
  ON training_gap (organization_id, status);
CREATE INDEX IF NOT EXISTS training_gap_ambito_idx
  ON training_gap (scope_type, scope_label);

-- RF-003. El grupo es de quien lo arma; sus miembros pueden ser de cualquiera
-- que haya compartido.
CREATE TABLE IF NOT EXISTS training_gap_cluster (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organization(id),
  title           text NOT NULL,
  rationale       text,
  created_by      uuid REFERENCES vt_identity(id),
  created_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT training_gap_cluster_titulo_util CHECK (length(btrim(title)) >= 3)
);

CREATE TABLE IF NOT EXISTS training_gap_cluster_member (
  cluster_id      uuid NOT NULL REFERENCES training_gap_cluster(id) ON DELETE CASCADE,
  gap_id          uuid NOT NULL,
  -- Fijada a `true` y comparada contra la columna generada de la brecha.
  gap_clusterable boolean NOT NULL DEFAULT true,
  added_at        timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (cluster_id, gap_id),
  CONSTRAINT training_gap_cluster_member_solo_compartidas CHECK (gap_clusterable),
  CONSTRAINT training_gap_cluster_member_brecha_compartida
    FOREIGN KEY (gap_id, gap_clusterable)
    REFERENCES training_gap (id, clusterable)
);

-- RF-004 y RF-006.
CREATE TABLE IF NOT EXISTS training_offer (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organization(id),
  title           text NOT NULL,
  description     text,
  modality        text NOT NULL DEFAULT 'presencial',
  hours           integer,
  level           text,
  starts_on       date,
  ends_on         date,
  visibility      text NOT NULL DEFAULT 'ecosistema',
  status          text NOT NULL DEFAULT 'borrador',
  created_by      uuid REFERENCES vt_identity(id),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT training_offer_titulo_util CHECK (length(btrim(title)) >= 3),
  CONSTRAINT training_offer_modality_check CHECK (modality = ANY (ARRAY[
    'presencial','online','mixta'])),
  CONSTRAINT training_offer_visibility_check CHECK (visibility = ANY (ARRAY[
    'institucional','ecosistema'])),
  CONSTRAINT training_offer_status_check CHECK (status = ANY (ARRAY[
    'borrador','vigente','cerrada'])),
  CONSTRAINT training_offer_horas_positivas CHECK (hours IS NULL OR hours >= 1),
  CONSTRAINT training_offer_fechas_coherentes CHECK (
    starts_on IS NULL OR ends_on IS NULL OR ends_on >= starts_on)
);

CREATE INDEX IF NOT EXISTS training_offer_org_status_idx
  ON training_offer (organization_id, status);
CREATE INDEX IF NOT EXISTS training_offer_texto_idx
  ON training_offer USING gin (
    to_tsvector('spanish', title || ' ' || coalesce(description, '')));

-- RF-005.
CREATE TABLE IF NOT EXISTS training_offer_gap (
  offer_id  uuid NOT NULL REFERENCES training_offer(id) ON DELETE CASCADE,
  gap_id    uuid NOT NULL REFERENCES training_gap(id) ON DELETE CASCADE,
  linked_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (offer_id, gap_id)
);

-- RF-007 y RF-008.
--
-- `person_label` y no `person_id`: hoy no existe el rol de estudiante —lo mismo
-- que bloqueó RF-005 de M07— y quien se forma casi nunca tiene membresía. Se
-- guarda a quién inscribió la institución, no se inventa una identidad que la
-- plataforma no puede autenticar. Cuando exista el rol, esta tabla admite la
-- columna sin tocar lo demás.
CREATE TABLE IF NOT EXISTS training_enrollment (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  offer_id        uuid NOT NULL REFERENCES training_offer(id) ON DELETE CASCADE,
  organization_id uuid NOT NULL REFERENCES organization(id),
  person_label    text NOT NULL,
  person_id       uuid REFERENCES person(id),
  status          text NOT NULL DEFAULT 'inscrita',
  completed_on    date,
  result          text,
  result_note     text,
  created_by      uuid REFERENCES vt_identity(id),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT training_enrollment_persona_dicha CHECK (length(btrim(person_label)) >= 2),
  CONSTRAINT training_enrollment_status_check CHECK (status = ANY (ARRAY[
    'inscrita','cursando','abandonada','finalizada'])),
  CONSTRAINT training_enrollment_result_check CHECK (result IS NULL OR result = ANY (ARRAY[
    'aprobada','reprobada','sin_evaluacion'])),
  -- RF-008: finalizada EQUIVALE a fecha y resultado.
  CONSTRAINT training_enrollment_finalizada_con_resultado CHECK (
    (status = 'finalizada') = (completed_on IS NOT NULL AND result IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS training_enrollment_offer_idx
  ON training_enrollment (offer_id, status);

-- --------------------------------------------------------------------- RLS
ALTER TABLE training_gap                 ENABLE ROW LEVEL SECURITY;
ALTER TABLE training_gap                 FORCE  ROW LEVEL SECURITY;
ALTER TABLE training_gap_cluster         ENABLE ROW LEVEL SECURITY;
ALTER TABLE training_gap_cluster         FORCE  ROW LEVEL SECURITY;
ALTER TABLE training_gap_cluster_member  ENABLE ROW LEVEL SECURITY;
ALTER TABLE training_gap_cluster_member  FORCE  ROW LEVEL SECURITY;
ALTER TABLE training_offer               ENABLE ROW LEVEL SECURITY;
ALTER TABLE training_offer               FORCE  ROW LEVEL SECURITY;
ALTER TABLE training_offer_gap           ENABLE ROW LEVEL SECURITY;
ALTER TABLE training_offer_gap           FORCE  ROW LEVEL SECURITY;
ALTER TABLE training_enrollment          ENABLE ROW LEVEL SECURITY;
ALTER TABLE training_enrollment          FORCE  ROW LEVEL SECURITY;

CREATE POLICY training_gap_propia ON training_gap
  USING      (organization_id = vt_current_org())
  WITH CHECK (organization_id = vt_current_org());

CREATE POLICY training_gap_compartida_lectura ON training_gap
  FOR SELECT
  USING (visibility = 'ecosistema' AND organization_id <> vt_current_org());

CREATE POLICY training_gap_cluster_propio ON training_gap_cluster
  USING      (organization_id = vt_current_org())
  WITH CHECK (organization_id = vt_current_org());

CREATE POLICY training_gap_cluster_member_del_grupo ON training_gap_cluster_member
  USING      (EXISTS (SELECT 1 FROM training_gap_cluster c
                       WHERE c.id = cluster_id AND c.organization_id = vt_current_org()))
  WITH CHECK (EXISTS (SELECT 1 FROM training_gap_cluster c
                       WHERE c.id = cluster_id AND c.organization_id = vt_current_org()));

CREATE POLICY training_offer_propia ON training_offer
  USING      (organization_id = vt_current_org())
  WITH CHECK (organization_id = vt_current_org());

-- RF-004, «buscar oferta formativa existente»: buscar entre las propias no es
-- buscar. Una oferta vigente y de ecosistema la ve el ecosistema.
CREATE POLICY training_offer_vigente_lectura ON training_offer
  FOR SELECT
  USING (status = 'vigente'
         AND visibility = 'ecosistema'
         AND organization_id <> vt_current_org());

CREATE POLICY training_offer_gap_de_su_oferta ON training_offer_gap
  USING      (EXISTS (SELECT 1 FROM training_offer o
                       WHERE o.id = offer_id AND o.organization_id = vt_current_org()))
  WITH CHECK (EXISTS (SELECT 1 FROM training_offer o
                       WHERE o.id = offer_id AND o.organization_id = vt_current_org()));

-- Quién se formó es de la organización que inscribió, y de nadie más: es dato
-- de personas identificables. Que la oferta sea pública no hace pública su lista.
CREATE POLICY training_enrollment_propia ON training_enrollment
  USING      (organization_id = vt_current_org())
  WITH CHECK (organization_id = vt_current_org());

-- ------------------------------------------------------------------- grants
-- Sin DELETE en las brechas ni en las participaciones: una brecha cerrada y una
-- participación abandonada son justo lo que hay que poder mirar después. Los
-- vínculos sí se deshacen —agrupar mal es un error corriente y no deja huella
-- que valga la pena conservar—.
GRANT SELECT, INSERT, UPDATE ON training_gap, training_offer, training_enrollment
  TO vt_app_runtime;
GRANT SELECT, INSERT, UPDATE ON training_gap_cluster TO vt_app_runtime;
GRANT SELECT, INSERT, DELETE ON training_gap_cluster_member, training_offer_gap
  TO vt_app_runtime;

COMMIT;
