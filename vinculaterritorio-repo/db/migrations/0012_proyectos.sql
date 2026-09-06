-- 0012_proyectos.sql — M05 Proyectos y portafolios, cimientos.
--
-- Y VT-REQ-ARCH-001 (P0), «la multiinstitucionalidad debe ser estructural desde
-- V1.0»: estructural quiere decir en el esquema, no en una convención. Esta tabla
-- y sus hermanas de convenios y postulaciones son esa estructura.
--
-- Y VT-BPM-009 (P0), «los procesos deben soportar colaboración interinstitucional
-- explícita», que es lo mismo visto desde el proceso: la colaboración no se
-- deduce de quién creó el proyecto, se declara con su papel.
--
-- Y VT-BPM-006, «pausa, cancelación, cierre o archivo según su ciclo»: el
-- catálogo de estados de abajo trae `suspendido` (la pausa) y `cierre`; cancelar
-- es `rechazada` en invitaciones y entregables; y archivar es `retirado` en el
-- repositorio de conocimiento. Las cuatro existen, cada una donde su objeto la
-- necesita.
--
-- Y VT-DAT-008 (P0), «soportar relaciones multiinstitucionales de forma nativa»:
-- `project_organization` es esa relación, con su papel, y no una columna
-- `organization_id` que obligaría a elegir una sola institución dueña. El mismo
-- patrón está en `agreement_organization` (0017) y `funding_application_party`
-- (0018). Nativa quiere decir eso: tabla de relación, no campo.
--
-- M05 es Core crítico y hasta hoy no tenía una línea de código. Es el módulo que
-- el documento institucional describe con más detalle (§26: «una ficha única
-- acompañará todo el ciclo del proyecto… los estados permitirán conocer si una
-- iniciativa está en revisión, formulación, aprobación, ejecución, observación,
-- suspensión, cierre o evaluación»), y el que convierte la plataforma en algo
-- más que un buzón de necesidades.
--
-- El modelo sigue el de c4a-auditoria, que resolvió este mismo problema en el
-- mismo stack. Lo que se trae es el MODELO, no el código: allí es Prisma y aquí
-- es SQL con RLS. Se dejan fuera sus entidades de consultoría (Quote, Invoice,
-- Expense, Booking, Ticket) porque no están en el DMR y traerlas sería ampliar
-- alcance bajo Scope Freeze.
--
-- Cobertura de esta migración, contra ANX-08:
--   VT-M05-RF-001 crear desde Challenge      -> project.challenge_id
--   VT-M05-RF-002 crear por otras rutas      -> challenge_id NULL permitido
--   VT-M05-RF-003 varias organizaciones      -> project_organization
--   VT-M05-RF-004 responsables y participantes -> project_member
--   VT-M05-RF-005 hitos                      -> milestone
--   VT-M05-RF-006 entregables                -> deliverable
--   VT-M05-RF-007 riesgos                    -> project_risk
--   VT-M05-RF-008 estados según flujo        -> project.status + CHECK
--   VT-M05-RF-009 pausar y reactivar         -> estado 'suspendido'
--   VT-M05-RF-010 cierre formal              -> closed_at + closure_note
-- Fuera de esta migración, con su motivo:
--   RF-011 financiamiento -> depende de M13, que no existe.
--   RF-012 indicadores    -> depende de M10, que es un esbozo.
--   RF-013 portafolios    -> P2, el único de M05 que no es P1.
--
-- RLS desde el primer día, no como añadido: es la lección de que `audit_event`
-- llevaba semanas escribiéndose sin política que lo cubriera.

BEGIN;

-- ------------------------------------------------------------------ proyecto
CREATE TABLE IF NOT EXISTS project (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organization(id),
  -- Nace de un desafío (RF-001) o por otra ruta autorizada (RF-002).
  challenge_id    uuid REFERENCES challenge(id),
  created_by      uuid NOT NULL REFERENCES vt_identity(id),
  title           text NOT NULL,
  summary         text,
  -- El flujo del documento institucional §26, literal. 'evaluacion' es posterior
  -- al cierre: un proyecto cerrado todavía se evalúa.
  status          text NOT NULL DEFAULT 'revision',
  started_on      date,
  deadline        date,
  closed_at       timestamptz,
  closure_note    text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT project_status_check CHECK (status = ANY (ARRAY[
    'revision','formulacion','aprobacion','ejecucion',
    'observacion','suspendido','cierre','evaluacion'])),
  -- RF-010: el cierre es formal o no es. Sin nota no hay cierre, y un proyecto
  -- que no está cerrado no puede tener fecha de cierre.
  CONSTRAINT project_cierre_coherente CHECK (
    (closed_at IS NULL AND closure_note IS NULL)
    OR (closed_at IS NOT NULL AND closure_note IS NOT NULL
        AND char_length(btrim(closure_note)) >= 10)
  )
);
CREATE INDEX IF NOT EXISTS project_org_status_idx ON project (organization_id, status);
CREATE INDEX IF NOT EXISTS project_challenge_idx  ON project (challenge_id);

-- RF-003: varias organizaciones en un proyecto. La dueña es project.organization_id
-- —la que manda para RLS—; aquí van las demás, con el papel que cumplen.
CREATE TABLE IF NOT EXISTS project_organization (
  project_id      uuid NOT NULL REFERENCES project(id) ON DELETE CASCADE,
  organization_id uuid NOT NULL REFERENCES organization(id),
  role            text NOT NULL,
  added_at        timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (project_id, organization_id),
  CONSTRAINT project_organization_role_check CHECK (role = ANY (ARRAY[
    'coejecutora','beneficiaria','financiadora','colaboradora']))
);

-- RF-004. OJO CON LO QUE ESTO **NO** IMPONE: la FK sólo exige que la membresía
-- exista, no que pertenezca a la organización dueña del proyecto ni a una de las
-- co-ejecutoras. La regla correcta -el miembro es de project.organization_id o de
-- alguna fila de project_organization- depende de un conjunto variable y no cabe
-- en una FK; la impone la capa de servicio, y por eso lleva su propia prueba.
-- Se deja escrito aquí para que nadie lea la FK como una garantía que no da.
CREATE TABLE IF NOT EXISTS project_member (
  project_id    uuid NOT NULL REFERENCES project(id) ON DELETE CASCADE,
  membership_id uuid NOT NULL REFERENCES membership(id),
  role          text NOT NULL,
  added_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (project_id, membership_id),
  CONSTRAINT project_member_role_check CHECK (role = ANY (ARRAY[
    'responsable','participante','tutor','contraparte']))
);

-- RF-005. planned_on vs met_on: lo comprometido y lo ocurrido, separados. Es la
-- distinción que hace medible «proyectos con hitos al día» (§34 del documento).
CREATE TABLE IF NOT EXISTS milestone (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id      uuid NOT NULL REFERENCES project(id) ON DELETE CASCADE,
  organization_id uuid NOT NULL REFERENCES organization(id),
  title           text NOT NULL,
  planned_on      date NOT NULL,
  met_on          date,
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS milestone_project_idx ON milestone (project_id, planned_on);

-- RF-006. `evidence_file_id` cuelga de file_asset, que ya existe: un entregable
-- sin evidencia es una afirmación.
CREATE TABLE IF NOT EXISTS deliverable (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id       uuid NOT NULL REFERENCES project(id) ON DELETE CASCADE,
  organization_id  uuid NOT NULL REFERENCES organization(id),
  title            text NOT NULL,
  description      text,
  status           text NOT NULL DEFAULT 'pendiente',
  evidence_file_id uuid REFERENCES file_asset(id),
  delivered_at     timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT deliverable_status_check CHECK (status = ANY (ARRAY[
    'pendiente','en_curso','entregado','rechazado'])),
  CONSTRAINT deliverable_entrega_coherente CHECK (
    (status = 'entregado') = (delivered_at IS NOT NULL)
  )
);
CREATE INDEX IF NOT EXISTS deliverable_project_idx ON deliverable (project_id, status);

-- RF-007.
CREATE TABLE IF NOT EXISTS project_risk (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id      uuid NOT NULL REFERENCES project(id) ON DELETE CASCADE,
  organization_id uuid NOT NULL REFERENCES organization(id),
  description     text NOT NULL,
  likelihood      text NOT NULL,
  impact          text NOT NULL,
  mitigation      text,
  status          text NOT NULL DEFAULT 'abierto',
  created_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT project_risk_likelihood_check CHECK (likelihood = ANY (ARRAY['baja','media','alta'])),
  CONSTRAINT project_risk_impact_check     CHECK (impact     = ANY (ARRAY['bajo','medio','alto'])),
  CONSTRAINT project_risk_status_check     CHECK (status     = ANY (ARRAY['abierto','mitigado','materializado','cerrado']))
);
CREATE INDEX IF NOT EXISTS project_risk_project_idx ON project_risk (project_id, status);

-- ---------------------------------------------------------------------- RLS
-- FORCE también para el dueño de la tabla: sin él, vt_migrator la evade y las
-- pruebas que corren como migrador medirían otra cosa (R2-F1).
ALTER TABLE project              ENABLE ROW LEVEL SECURITY;
ALTER TABLE project              FORCE  ROW LEVEL SECURITY;
ALTER TABLE milestone            ENABLE ROW LEVEL SECURITY;
ALTER TABLE milestone            FORCE  ROW LEVEL SECURITY;
ALTER TABLE deliverable          ENABLE ROW LEVEL SECURITY;
ALTER TABLE deliverable          FORCE  ROW LEVEL SECURITY;
ALTER TABLE project_risk         ENABLE ROW LEVEL SECURITY;
ALTER TABLE project_risk         FORCE  ROW LEVEL SECURITY;

CREATE POLICY project_tenant_isolation ON project
  USING      (organization_id = vt_current_org())
  WITH CHECK (organization_id = vt_current_org());
CREATE POLICY milestone_tenant_isolation ON milestone
  USING      (organization_id = vt_current_org())
  WITH CHECK (organization_id = vt_current_org());
CREATE POLICY deliverable_tenant_isolation ON deliverable
  USING      (organization_id = vt_current_org())
  WITH CHECK (organization_id = vt_current_org());
CREATE POLICY project_risk_tenant_isolation ON project_risk
  USING      (organization_id = vt_current_org())
  WITH CHECK (organization_id = vt_current_org());

-- project_organization y project_member NO llevan organization_id propio: se
-- filtran por el proyecto, que ya está aislado. Una política sobre ellas
-- necesitaría un subselect a project y RLS no lo evalúa recursivamente de forma
-- útil; el aislamiento efectivo viene de que no se puede leer el proyecto.
ALTER TABLE project_organization ENABLE ROW LEVEL SECURITY;
ALTER TABLE project_organization FORCE  ROW LEVEL SECURITY;
ALTER TABLE project_member       ENABLE ROW LEVEL SECURITY;
ALTER TABLE project_member       FORCE  ROW LEVEL SECURITY;

CREATE POLICY project_organization_tenant_isolation ON project_organization
  USING      (EXISTS (SELECT 1 FROM project p WHERE p.id = project_id))
  WITH CHECK (EXISTS (SELECT 1 FROM project p WHERE p.id = project_id));
CREATE POLICY project_member_tenant_isolation ON project_member
  USING      (EXISTS (SELECT 1 FROM project p WHERE p.id = project_id))
  WITH CHECK (EXISTS (SELECT 1 FROM project p WHERE p.id = project_id));

-- ------------------------------------------------------------------- grants
-- Append-only NO aplica aquí: un proyecto se edita. Pero tampoco se borra desde
-- la aplicación: se cierra (RF-010). Sin DELETE, como audit_event.
GRANT SELECT, INSERT, UPDATE ON project, project_organization, project_member,
                                milestone, deliverable, project_risk
  TO vt_app_runtime;

COMMIT;
