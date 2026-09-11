-- =============================================================================
-- 0016 — Reuniones, acuerdos y evidencia (M09)
--
-- Requisitos, según ANX-08 hoja 4:
--   VT-M09-RF-001 registrar Meeting                 -> meeting
--   VT-M09-RF-002 relacionar con objetos del dominio-> subject_type/subject_id
--   VT-M09-RF-003 registrar participantes           -> meeting_participant
--   VT-M09-RF-004 acuerdos y ActionItems            -> meeting_agreement
--   VT-M09-RF-005 adjuntar Document o FileAsset     -> ver «EL ARCHIVO HUÉRFANO»
--   VT-M09-RF-006 registrar Evidence                -> lo mismo
--   VT-M09-RF-007 controlar visibilidad             -> visibility + RLS
--   VT-M09-RF-008 versiones cuando corresponda      -> meeting_minutes
--   VT-M09-RF-009 trazabilidad de acuerdos          -> el acuerdo cuelga de su reunión
--
-- --------------------------------------------------------- EL ARCHIVO HUÉRFANO
--
-- RF-005 pide adjuntar un archivo a una reunión, y hoy **no se puede**:
-- `file_asset.need_id` es NOT NULL, así que todo archivo del sistema tiene que
-- colgar de una necesidad. Medido el 05-09-2026.
--
-- Eso ya estaba causando una rareza silenciosa en M05: la evidencia de un
-- entregable apunta a `file_asset`, de modo que hoy la única evidencia posible
-- de un entregable es un archivo que alguien subió a una necesidad. Nadie lo
-- había notado porque el flujo nunca se recorrió con un archivo de verdad.
--
-- Se generaliza: `need_id` pasa a NULLABLE y se añade un dueño polimórfico. Un
-- CHECK exige que el archivo tenga EXACTAMENTE un dueño —la necesidad de
-- siempre, o un objeto del dominio— porque un archivo sin dueño no lo ve nadie
-- y con dos dueños no se sabe a quién sigue cuando uno se borra.
--
-- Las filas existentes no se tocan: llevan `need_id` y ningún sujeto, que es
-- justo lo que el CHECK permite.
--
-- ------------------------------------------------------------------ SUJETOS
--
-- `subject_type` es texto con CHECK y no una clave foránea, igual que en
-- `audit_event`: una relación polimórfica no se puede hacer con FK sin una tabla
-- por tipo. Lo que SÍ se impone es que el objeto sea visible al crear, y eso
-- vive en el servicio: las comprobaciones de integridad referencial de
-- PostgreSQL no atraviesan RLS —medido con la evidencia de entregables— así que
-- una FK tampoco habría ayudado.
--
-- ---------------------------------------------------------------- PRIVACIDAD
--
-- `meeting_participant` NO guarda nombres de personas de la plataforma: guarda
-- `membership_id`. `person.full_name` es CL-2 y `membership.*` revela afiliación
-- laboral (`data/privacidad.md`). Para quien NO tiene cuenta —una contraparte
-- municipal, un dirigente— hay `external_label`, texto libre, porque el acta
-- tiene que poder decir quién estuvo. Uno u otro, nunca los dos: dos nombres
-- para la misma persona es cómo se duplican los registros.
-- =============================================================================

BEGIN;

-- ------------------------------------------------- generalizar el file_asset
ALTER TABLE file_asset ALTER COLUMN need_id DROP NOT NULL;
ALTER TABLE file_asset ADD COLUMN IF NOT EXISTS subject_type text;
ALTER TABLE file_asset ADD COLUMN IF NOT EXISTS subject_id   uuid;

ALTER TABLE file_asset DROP CONSTRAINT IF EXISTS file_asset_subject_type_check;
ALTER TABLE file_asset ADD CONSTRAINT file_asset_subject_type_check
  CHECK (subject_type IS NULL OR subject_type = ANY (ARRAY['meeting','project','challenge']));

ALTER TABLE file_asset DROP CONSTRAINT IF EXISTS file_asset_un_solo_dueno;
ALTER TABLE file_asset ADD CONSTRAINT file_asset_un_solo_dueno CHECK (
  -- Exactamente uno. Sin dueño no lo ve nadie; con dos no se sabe a quién sigue.
  (need_id IS NOT NULL AND subject_type IS NULL AND subject_id IS NULL)
  OR
  (need_id IS NULL AND subject_type IS NOT NULL AND subject_id IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS file_asset_subject_idx
  ON file_asset (subject_type, subject_id)
  WHERE subject_type IS NOT NULL;

-- ----------------------------------------------------------------- reuniones
CREATE TABLE IF NOT EXISTS meeting (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organization(id),

  title    text NOT NULL,
  -- Cuándo ocurrió, no cuándo se registró. Una reunión se puede minutar días
  -- después, y `created_at` no sirve para ordenar el historial de un proyecto.
  held_at  timestamptz NOT NULL,
  modality text NOT NULL DEFAULT 'presencial',
  place    text,

  -- RF-002. Nulables: una reunión puede no colgar de nada todavía.
  subject_type text,
  subject_id   uuid,

  -- RF-007.
  visibility text NOT NULL DEFAULT 'institucional',

  created_by uuid REFERENCES vt_identity(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT meeting_modality_check
    CHECK (modality = ANY (ARRAY['presencial','remota','mixta'])),
  CONSTRAINT meeting_subject_check
    CHECK (subject_type IS NULL OR subject_type = ANY (ARRAY['need','challenge','project'])),
  CONSTRAINT meeting_subject_coherente
    CHECK ((subject_type IS NULL) = (subject_id IS NULL)),
  -- Los mismos dos niveles de 0013, y por el mismo motivo: no hay modelo de
  -- región. Ver la cabecera de 0013 y gobernanza/DECISIONES_PENDIENTES.
  CONSTRAINT meeting_visibility_check
    CHECK (visibility = ANY (ARRAY['institucional','participantes']))
);

CREATE INDEX IF NOT EXISTS meeting_subject_idx ON meeting (subject_type, subject_id)
  WHERE subject_type IS NOT NULL;
CREATE INDEX IF NOT EXISTS meeting_org_fecha_idx ON meeting (organization_id, held_at DESC);

-- ------------------------------------------------------------- participantes
CREATE TABLE IF NOT EXISTS meeting_participant (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  meeting_id uuid NOT NULL REFERENCES meeting(id) ON DELETE CASCADE,

  -- Quien tiene cuenta se referencia; NO se copia su nombre. Ver PRIVACIDAD.
  membership_id  uuid REFERENCES membership(id),
  -- Quien no la tiene se nombra: el acta tiene que poder decir quién estuvo.
  external_label text,

  role     text NOT NULL DEFAULT 'asistente',
  attended boolean NOT NULL DEFAULT true,
  added_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT meeting_participant_role_check
    CHECK (role = ANY (ARRAY['convoca','asistente','invitado','contraparte'])),

  -- Uno u otro, nunca los dos ni ninguno.
  CONSTRAINT meeting_participant_identificado CHECK (
    (membership_id IS NOT NULL AND external_label IS NULL)
    OR (membership_id IS NULL AND length(btrim(coalesce(external_label,''))) >= 2)
  ),

  -- La misma persona no asiste dos veces a la misma reunión.
  CONSTRAINT meeting_participant_unico UNIQUE (meeting_id, membership_id)
);

CREATE INDEX IF NOT EXISTS meeting_participant_meeting_idx
  ON meeting_participant (meeting_id);

-- ------------------------------------------------------ acuerdos / ActionItems
CREATE TABLE IF NOT EXISTS meeting_agreement (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organization(id),
  -- RF-009: la trazabilidad es esto. Un acuerdo SIEMPRE sabe de qué reunión
  -- salió; sin eso, «quedamos en X» no se puede reconstruir seis meses después.
  meeting_id uuid NOT NULL REFERENCES meeting(id) ON DELETE CASCADE,

  description text NOT NULL,
  -- Quién responde. Nulable: hay acuerdos institucionales sin persona asignada,
  -- y forzar una haría que se pusiera cualquiera.
  assignee_membership_id uuid REFERENCES membership(id),
  due_on date,

  status text NOT NULL DEFAULT 'abierto',
  completed_at timestamptz,
  completion_note text,

  created_by uuid REFERENCES vt_identity(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT meeting_agreement_status_check
    CHECK (status = ANY (ARRAY['abierto','cumplido','incumplido','cancelado'])),

  -- Un acuerdo sin enunciar no se puede exigir.
  CONSTRAINT meeting_agreement_descripcion CHECK (length(btrim(description)) >= 10),

  -- Cumplir e incumplir son cierres: llevan fecha. «Abierto» y «cancelado» no.
  CONSTRAINT meeting_agreement_cierre_coherente CHECK (
    (status IN ('cumplido','incumplido')) = (completed_at IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS meeting_agreement_meeting_idx
  ON meeting_agreement (meeting_id, status);
-- Los que vencen y siguen abiertos: es la consulta que sostiene el seguimiento.
CREATE INDEX IF NOT EXISTS meeting_agreement_pendientes_idx
  ON meeting_agreement (due_on)
  WHERE status = 'abierto';

-- ---------------------------------------------------------------- actas (RF-008)
--
-- Versionadas y append-only: un acta no se corrige encima, se emite otra
-- versión. Reescribir un acta ya distribuida es reescribir lo que se acordó, y
-- ese es exactamente el registro que M09 existe para proteger.
CREATE TABLE IF NOT EXISTS meeting_minutes (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  meeting_id uuid NOT NULL REFERENCES meeting(id) ON DELETE CASCADE,
  version    integer NOT NULL,
  content    text NOT NULL,
  author     uuid REFERENCES vt_identity(id),
  created_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT meeting_minutes_version_positiva CHECK (version >= 1),
  CONSTRAINT meeting_minutes_contenido CHECK (length(btrim(content)) >= 10),
  CONSTRAINT meeting_minutes_unica UNIQUE (meeting_id, version)
);

-- ---------------------------------------------------------------------- RLS
ALTER TABLE meeting             ENABLE ROW LEVEL SECURITY;
ALTER TABLE meeting             FORCE  ROW LEVEL SECURITY;
ALTER TABLE meeting_agreement   ENABLE ROW LEVEL SECURITY;
ALTER TABLE meeting_agreement   FORCE  ROW LEVEL SECURITY;
ALTER TABLE meeting_participant ENABLE ROW LEVEL SECURITY;
ALTER TABLE meeting_participant FORCE  ROW LEVEL SECURITY;
ALTER TABLE meeting_minutes     ENABLE ROW LEVEL SECURITY;
ALTER TABLE meeting_minutes     FORCE  ROW LEVEL SECURITY;

CREATE POLICY meeting_tenant_isolation ON meeting
  USING      (organization_id = vt_current_org())
  WITH CHECK (organization_id = vt_current_org());

CREATE POLICY meeting_agreement_tenant_isolation ON meeting_agreement
  USING      (organization_id = vt_current_org())
  WITH CHECK (organization_id = vt_current_org());

-- Participantes y actas no llevan `organization_id` propio: se filtran por su
-- reunión, que ya está aislada. Mismo patrón que `project_member` en 0012.
CREATE POLICY meeting_participant_tenant_isolation ON meeting_participant
  USING      (EXISTS (SELECT 1 FROM meeting m WHERE m.id = meeting_id))
  WITH CHECK (EXISTS (SELECT 1 FROM meeting m WHERE m.id = meeting_id));

CREATE POLICY meeting_minutes_tenant_isolation ON meeting_minutes
  USING      (EXISTS (SELECT 1 FROM meeting m WHERE m.id = meeting_id))
  WITH CHECK (EXISTS (SELECT 1 FROM meeting m WHERE m.id = meeting_id));

-- ------------------------------------------------------------------- grants
-- `meeting_minutes` NO lleva UPDATE: una versión emitida no se toca. Corregir
-- es emitir la siguiente.
GRANT SELECT, INSERT, UPDATE ON meeting, meeting_participant, meeting_agreement
  TO vt_app_runtime;
GRANT SELECT, INSERT ON meeting_minutes TO vt_app_runtime;
-- `file_asset` ya tenía SELECT e INSERT; el UPDATE sigue sin concederse.

COMMIT;
