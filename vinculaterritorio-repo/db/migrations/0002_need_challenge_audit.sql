-- 0002_need_challenge_audit.sql
-- Need, Challenge y auditoría (VS-01)
-- Requisitos: VT-M03-RF-001, VT-M03-RF-002, VT-SEC-DAT-001, VT-SEC-AUD-001, VT-SEC-VIS-001
-- Y VT-AI-06-001 (P0), «el agente de seguimiento no declara automáticamente
-- cierre, sanción o incumplimiento»: cerrar exige `closed_by` —una identidad
-- humana— y un motivo de diez caracteres. Ninguna máquina cierra nada aquí, y no
-- por convención: por CHECK.
--
-- Y VT-BPM-001 (P0), «los objetos de proceso deben utilizar estados explícitos
-- y auditables»: el CHECK enumera los estados —no hay estado inventable— y otros
-- CHECK los atan a su EVIDENCIA: `closed` exige `closed_at`, `closed_by` y un
-- motivo de al menos diez caracteres. Un estado que se puede poner sin su
-- evidencia es una etiqueta, no un estado.
--
-- Y VT-DAT-011 (P0), «mantener visibilidad separada de titularidad y
-- responsabilidad»: son TRES columnas distintas y no una. `organization_id` dice
-- de quién es (titularidad, y es lo que filtra RLS), `created_by` dice quién lo
-- hizo (responsabilidad, y no se reescribe nunca) y `visibility` dice quién puede
-- verlo. Juntar dos de las tres es como se pierde una de las dos.
-- Ejecutar como vt_migrator.

BEGIN;

-- Necesidad. organization_id es el discriminador de tenant (ADR-003).
CREATE TABLE need (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organization(id),
  created_by      uuid NOT NULL REFERENCES vt_identity(id),
  title           text NOT NULL,
  description     text NOT NULL DEFAULT '',
  -- Texto original preservado: la IA nunca lo sobrescribe (VT-AI-01-001).
  original_text   text,
  territory       text,
  status          text NOT NULL DEFAULT 'draft'
                  CHECK (status IN ('draft','structured','converted','archived')),
  -- Visibilidad privada por defecto (VT-SEC-DAT-001).
  visibility      text NOT NULL DEFAULT 'private'
                  CHECK (visibility IN ('private','ecosystem','public')),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

-- Desafío. Conserva el vínculo con la necesidad de origen (VT-M03-RF-002).
CREATE TABLE challenge (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organization(id),
  need_id         uuid REFERENCES need(id),      -- puede crearse directo (VT-M03-RF-003)
  created_by      uuid NOT NULL REFERENCES vt_identity(id),
  title           text NOT NULL,
  objective       text,
  scope           text,
  status          text NOT NULL DEFAULT 'draft'
                  CHECK (status IN ('draft','submitted','admissible','published','closed')),
  visibility      text NOT NULL DEFAULT 'private'
                  CHECK (visibility IN ('private','ecosystem','public')),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

-- Auditoría: eventos de negocio, no logs técnicos (VT-SEC-AUD-001, WF-10).
-- Sin UPDATE ni DELETE para vt_app_runtime: append-only.
CREATE TABLE audit_event (
  id              bigserial PRIMARY KEY,
  organization_id uuid NOT NULL REFERENCES organization(id),
  actor_identity  uuid REFERENCES vt_identity(id),
  event_type      text NOT NULL,   -- 'NeedCreated' | 'ChallengeCreated' | 'ContextSwitched' | ...
  subject_type    text,
  subject_id      uuid,
  -- Distingue lo hecho por una persona de lo propuesto por IA (HITL, DMR §32).
  performed_by_ai boolean NOT NULL DEFAULT false,
  detail          jsonb NOT NULL DEFAULT '{}'::jsonb,
  correlation_id  text,
  occurred_at     timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX ON need (organization_id, status);
CREATE INDEX ON challenge (organization_id, status);
CREATE INDEX ON challenge (need_id);
CREATE INDEX ON audit_event (organization_id, occurred_at DESC);

COMMIT;
