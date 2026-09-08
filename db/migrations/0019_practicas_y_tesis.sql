-- =============================================================================
-- 0019 — Prácticas, tesis y empleabilidad (M07)
--
-- Requisitos, según ANX-08 hoja 4:
--   VT-M07-RF-001 crear oportunidades de práctica o tesis -> internship_opportunity
--   VT-M07-RF-002 relacionar con empresa o institución    -> organization_id + host
--   VT-M07-RF-003 relacionar con Challenge o Project      -> subject_type/subject_id
--   VT-M07-RF-004 requisitos de elegibilidad              -> internship_requirement
--   VT-M07-RF-005 postulación o interés                   -> internship_application
--   VT-M07-RF-006 selección HUMANA                        -> ver «LA SELECCIÓN ES DE ALGUIEN»
--   VT-M07-RF-007 registrar asignación                    -> internship_assignment
--   VT-M07-RF-008 seguimiento y evaluación                -> internship_checkpoint
--   VT-M07-RF-009 restringir información sensible         -> ver «QUIÉN VE QUÉ»
--
-- --------------------------------------------------- NO EXISTE EL ROL ESTUDIANTE
--
-- Medido el 05-09-2026: el catálogo de roles de membresía tiene **tres** —
-- `gestor_institucional`, `gestor_regional`, `representante_empresarial`— y lo
-- impone un CHECK (migración 0004). `data/roles.md` no menciona «estudiante» en
-- ninguna parte.
--
-- Consecuencia directa sobre RF-005: **una estudiante no puede entrar a la
-- plataforma y postular por sí misma**, porque no puede tener membresía. Lo que
-- sí se puede hacer hoy es que su institución registre la postulación a su
-- nombre, y eso es lo que este esquema modela: la postulante es una `person`
-- —el plano de identidad global, que existe para cualquiera— y se guarda además
-- QUIÉN la registró.
--
-- El día que se añada el rol, la misma tabla sirve sin cambios: la estudiante
-- registraría la suya. Añadirlo es una decisión del dueño y pasa por CR, porque
-- toca un catálogo congelado. Queda anotado en
-- gobernanza/DECISIONES_PENDIENTES_2026-09-05.md.
--
-- ------------------------------------------ LA SELECCIÓN ES DE ALGUIEN (RF-006)
--
-- «Gestionar selección humana». Igual que la lista corta de M04: pasar a
-- `seleccionada` EQUIVALE a tener `selected_by` y `selected_at`, por CHECK. No
-- hay selección sin una persona y una hora, y una asignación sólo puede colgar
-- de una postulación seleccionada —clave foránea compuesta contra una columna
-- generada, la misma técnica de 0011 y 0014—.
--
-- ------------------------------------------------------- QUIÉN VE QUÉ (RF-009)
--
-- Una postulación lleva datos de una persona identificada: quién es, dónde
-- estudia y qué le contestaron. Eso lo pueden ver DOS organizaciones y no más:
--
--   1. la que publicó la oportunidad, porque tiene que poder seleccionar;
--   2. la que registró a la postulante, porque la acompaña.
--
-- Ninguna otra, ni siquiera con contexto activo. La política RLS lo dice con un
-- OR de esas dos condiciones, no con «pertenece a mi organización».
--
-- Y el seguimiento (`internship_checkpoint`) hereda esa misma visibilidad: una
-- evaluación de desempeño es más sensible que la postulación que la originó.
-- =============================================================================

BEGIN;

-- ------------------------------------------------------------ oportunidades
CREATE TABLE IF NOT EXISTS internship_opportunity (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Quien la publica y la gobierna. RF-002.
  organization_id uuid NOT NULL REFERENCES organization(id),

  kind  text NOT NULL,
  title text NOT NULL,
  description text,

  -- RF-003. Opcional: hay prácticas que no cuelgan de ningún proyecto.
  subject_type text,
  subject_id   uuid,

  vacancies  integer NOT NULL DEFAULT 1,
  starts_on  date,
  ends_on    date,
  applications_close_on date,

  status text NOT NULL DEFAULT 'borrador',

  created_by uuid REFERENCES vt_identity(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT internship_opportunity_kind_check
    CHECK (kind = ANY (ARRAY['practica','tesis','memoria','pasantia'])),
  CONSTRAINT internship_opportunity_status_check
    CHECK (status = ANY (ARRAY['borrador','publicada','cerrada'])),
  CONSTRAINT internship_opportunity_subject_check
    CHECK (subject_type IS NULL OR subject_type = ANY (ARRAY['challenge','project'])),
  CONSTRAINT internship_opportunity_subject_coherente
    CHECK ((subject_type IS NULL) = (subject_id IS NULL)),
  CONSTRAINT internship_opportunity_vacantes CHECK (vacancies >= 1),
  CONSTRAINT internship_opportunity_fechas
    CHECK (ends_on IS NULL OR starts_on IS NULL OR ends_on >= starts_on),
  -- Publicar sin decir hasta cuándo se postula deja a la gente esperando.
  CONSTRAINT internship_opportunity_publicada_con_plazo
    CHECK (status <> 'publicada' OR applications_close_on IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS internship_opportunity_org_idx
  ON internship_opportunity (organization_id, status);
CREATE INDEX IF NOT EXISTS internship_opportunity_abiertas_idx
  ON internship_opportunity (applications_close_on)
  WHERE status = 'publicada';

-- RF-004. Requisitos como filas y no como texto libre: así se pueden contrastar
-- uno a uno con la postulación, que es lo que RF-006 necesita para seleccionar
-- con criterio en vez de por corazonada.
CREATE TABLE IF NOT EXISTS internship_requirement (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  opportunity_id uuid NOT NULL REFERENCES internship_opportunity(id) ON DELETE CASCADE,
  label     text NOT NULL,
  mandatory boolean NOT NULL DEFAULT true,
  CONSTRAINT internship_requirement_label CHECK (length(btrim(label)) >= 3)
);

-- ------------------------------------------------------------ postulaciones
CREATE TABLE IF NOT EXISTS internship_application (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  opportunity_id uuid NOT NULL REFERENCES internship_opportunity(id) ON DELETE CASCADE,

  -- La postulante. Se referencia a `person`, NO se copia su nombre: es CL-2.
  applicant_person_id uuid NOT NULL REFERENCES person(id),
  -- La institución que la registra y la acompaña. Ver «NO EXISTE EL ROL».
  applicant_organization_id uuid NOT NULL REFERENCES organization(id),
  registered_by uuid REFERENCES vt_identity(id),

  motivation text,
  status     text NOT NULL DEFAULT 'postulada',

  -- RF-006: el sello humano. Sin persona y hora no hay selección.
  selected_by uuid REFERENCES vt_identity(id),
  selected_at timestamptz,
  -- Columna GENERADA: sostiene la clave foránea de la asignación.
  assignable boolean GENERATED ALWAYS AS (status = 'seleccionada') STORED,

  rejected_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT internship_application_status_check
    CHECK (status = ANY (ARRAY['postulada','seleccionada','descartada','retirada'])),

  -- RF-006, primera mitad. Equivalencia, no implicación: así tampoco queda un
  -- sello colgando en una postulación que se descartó después.
  CONSTRAINT internship_application_seleccion_humana CHECK (
    (status = 'seleccionada') = (selected_by IS NOT NULL AND selected_at IS NOT NULL)
  ),
  -- Descartar sin decir por qué deja a alguien sin saber qué mejorar.
  CONSTRAINT internship_application_descarte_con_motivo CHECK (
    (status = 'descartada') = (rejected_reason IS NOT NULL)
  ),
  -- Una persona no postula dos veces a la misma oportunidad.
  CONSTRAINT internship_application_unica UNIQUE (opportunity_id, applicant_person_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS internship_application_id_assignable_uq
  ON internship_application (id, assignable);
CREATE INDEX IF NOT EXISTS internship_application_oportunidad_idx
  ON internship_application (opportunity_id, status);

-- ------------------------------------------------------------- asignaciones
CREATE TABLE IF NOT EXISTS internship_assignment (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL,
  -- Siempre `true` por CHECK; la clave foránea compuesta la contrasta contra
  -- `internship_application.assignable`. No se asigna a quien no fue
  -- seleccionado, y seleccionar exige sello humano.
  application_assignable boolean NOT NULL DEFAULT true,

  tutor_membership_id uuid REFERENCES membership(id),
  starts_on date NOT NULL,
  ends_on   date,
  status    text NOT NULL DEFAULT 'en_curso',
  closing_note text,

  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT internship_assignment_status_check
    CHECK (status = ANY (ARRAY['en_curso','completada','interrumpida'])),
  CONSTRAINT internship_assignment_fechas
    CHECK (ends_on IS NULL OR ends_on >= starts_on),
  CONSTRAINT internship_assignment_assignable CHECK (application_assignable),
  -- Cerrar una asignación, de la forma que sea, exige decir cómo terminó.
  CONSTRAINT internship_assignment_cierre_coherente CHECK (
    (status IN ('completada','interrumpida'))
    = (length(btrim(coalesce(closing_note,''))) >= 10)
  ),
  CONSTRAINT internship_assignment_de_seleccionada
    FOREIGN KEY (application_id, application_assignable)
    REFERENCES internship_application (id, assignable),
  -- Una postulación produce una asignación, no varias.
  CONSTRAINT internship_assignment_unica UNIQUE (application_id)
);

-- RF-008. Seguimiento y evaluación. Append-only: una evaluación corregida
-- encima borra lo que se dijo, que es justo lo que hay que poder revisar.
CREATE TABLE IF NOT EXISTS internship_checkpoint (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id uuid NOT NULL REFERENCES internship_assignment(id) ON DELETE CASCADE,
  occurred_on   date NOT NULL,
  kind    text NOT NULL DEFAULT 'seguimiento',
  summary text NOT NULL,
  -- Nulable: hay seguimientos que no puntúan.
  score   integer,
  author  uuid REFERENCES vt_identity(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT internship_checkpoint_kind_check
    CHECK (kind = ANY (ARRAY['seguimiento','evaluacion_intermedia','evaluacion_final'])),
  CONSTRAINT internship_checkpoint_resumen CHECK (length(btrim(summary)) >= 10),
  CONSTRAINT internship_checkpoint_score CHECK (score IS NULL OR (score >= 1 AND score <= 7))
);

CREATE INDEX IF NOT EXISTS internship_checkpoint_idx
  ON internship_checkpoint (assignment_id, occurred_on);

-- ---------------------------------------------------------------------- RLS
ALTER TABLE internship_opportunity  ENABLE ROW LEVEL SECURITY;
ALTER TABLE internship_opportunity  FORCE  ROW LEVEL SECURITY;
ALTER TABLE internship_requirement  ENABLE ROW LEVEL SECURITY;
ALTER TABLE internship_requirement  FORCE  ROW LEVEL SECURITY;
ALTER TABLE internship_application  ENABLE ROW LEVEL SECURITY;
ALTER TABLE internship_application  FORCE  ROW LEVEL SECURITY;
ALTER TABLE internship_assignment   ENABLE ROW LEVEL SECURITY;
ALTER TABLE internship_assignment   FORCE  ROW LEVEL SECURITY;
ALTER TABLE internship_checkpoint   ENABLE ROW LEVEL SECURITY;
ALTER TABLE internship_checkpoint   FORCE  ROW LEVEL SECURITY;

-- La oportunidad la gobierna quien la publica...
CREATE POLICY internship_opportunity_propia ON internship_opportunity
  USING      (organization_id = vt_current_org())
  WITH CHECK (organization_id = vt_current_org());

-- ...y las PUBLICADAS las lee cualquiera: una práctica que no se puede
-- encontrar no se puede postular. FOR SELECT: nadie edita la de otra.
CREATE POLICY internship_opportunity_publicada_lectura ON internship_opportunity
  FOR SELECT
  USING (status = 'publicada' AND organization_id <> vt_current_org());

CREATE POLICY internship_requirement_tenant_isolation ON internship_requirement
  USING      (EXISTS (SELECT 1 FROM internship_opportunity o WHERE o.id = opportunity_id))
  WITH CHECK (EXISTS (SELECT 1 FROM internship_opportunity o
                       WHERE o.id = opportunity_id AND o.organization_id = vt_current_org()));

-- RF-009. DOS organizaciones y no más. Ver «QUIÉN VE QUÉ».
CREATE POLICY internship_application_partes ON internship_application
  USING (
    applicant_organization_id = vt_current_org()
    OR EXISTS (SELECT 1 FROM internship_opportunity o
                WHERE o.id = opportunity_id AND o.organization_id = vt_current_org())
  )
  WITH CHECK (
    applicant_organization_id = vt_current_org()
    OR EXISTS (SELECT 1 FROM internship_opportunity o
                WHERE o.id = opportunity_id AND o.organization_id = vt_current_org())
  );

-- La asignación y el seguimiento heredan la visibilidad de su postulación: una
-- evaluación de desempeño es más sensible que la postulación que la originó.
CREATE POLICY internship_assignment_partes ON internship_assignment
  USING      (EXISTS (SELECT 1 FROM internship_application a WHERE a.id = application_id))
  WITH CHECK (EXISTS (SELECT 1 FROM internship_application a WHERE a.id = application_id));

CREATE POLICY internship_checkpoint_partes ON internship_checkpoint
  USING      (EXISTS (SELECT 1 FROM internship_assignment s WHERE s.id = assignment_id))
  WITH CHECK (EXISTS (SELECT 1 FROM internship_assignment s WHERE s.id = assignment_id));

-- ------------------------------------------------------------------- grants
-- Sin DELETE en ninguna: una postulación descartada, una asignación
-- interrumpida y una evaluación son justo lo que hay que poder revisar después.
-- `internship_checkpoint` tampoco lleva UPDATE: se corrige emitiendo otro.
GRANT SELECT, INSERT, UPDATE ON internship_opportunity, internship_application,
                                internship_assignment TO vt_app_runtime;
GRANT SELECT, INSERT, DELETE ON internship_requirement TO vt_app_runtime;
GRANT SELECT, INSERT ON internship_checkpoint TO vt_app_runtime;

COMMIT;
