-- 0001_identity_core.sql
-- Identidad canónica, organizaciones y membresías (ADR-045, ADR-003)
-- Requisitos: VT-IAM-RF-001, VT-IAM-RF-002, VT-IAM-RF-003, VT-M01-RF-003, VT-DAT-003
-- Ejecutar como vt_migrator.

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Persona real. Identificador interno estable (VT-DAT-003).
CREATE TABLE person (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name     text        NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  deactivated_at timestamptz
);

-- Identidad canónica dentro de la plataforma. Una por persona (VT-IAM-RF-001).
CREATE TABLE vt_identity (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  person_id  uuid NOT NULL UNIQUE REFERENCES person(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Mecanismos externos de acceso. Varios por identidad canónica.
CREATE TABLE authentication_identity (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vt_identity_id uuid NOT NULL REFERENCES vt_identity(id),
  provider       text NOT NULL,               -- 'auth0' | 'google' | 'saml:<inst>'
  subject        text NOT NULL,               -- 'sub' del proveedor
  email          text,
  email_verified boolean NOT NULL DEFAULT false,
  linked_at      timestamptz NOT NULL DEFAULT now(),
  -- Un mismo subject no puede pertenecer a dos identidades: impide duplicados
  -- silenciosos. Eso es VT-DAT-007, «detectar y gestionar duplicados de
  -- entidades relevantes», por el lado de impedirlos; gestionarlos cuando ya
  -- existen es `identity_link_request` (migración 0004).
  --
  -- Y VT-DAT-014 junto con VT-INT-DAT-001, que dicen lo mismo desde el modelo y
  -- desde las integraciones: «mantener referencias externas sin sustituir identificadores
  -- internos»: el `subject` del proveedor vive aquí y NUNCA es la clave de la
  -- persona. La identidad interna es `vt_identity.id`, y cambiar de proveedor no
  -- obliga a reescribir una sola clave foránea del producto.
  CONSTRAINT authentication_identity_provider_subject_key UNIQUE (provider, subject)
);

CREATE TABLE organization (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  legal_name   text NOT NULL,
  kind         text NOT NULL,                 -- 'universidad' | 'empresa' | 'estado' | 'operador'
  ecosystem_id uuid,
  created_at   timestamptz NOT NULL DEFAULT now()
);

-- Membresía con ciclo de vida y vigencia explícitos (VT-IAM-RF-003).
CREATE TABLE membership (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vt_identity_id  uuid NOT NULL REFERENCES vt_identity(id),
  organization_id uuid NOT NULL REFERENCES organization(id),
  role            text NOT NULL,              -- 'gestor_institucional' | 'gestor_regional' | ...
  status          text NOT NULL DEFAULT 'active'
                  CHECK (status IN ('active','suspended','revoked')),
  valid_from      timestamptz NOT NULL DEFAULT now(),
  valid_until     timestamptz,
  CONSTRAINT membership_unique UNIQUE (vt_identity_id, organization_id, role)
);

-- Sólo las membresías activas y vigentes habilitan un contexto (VT-IAM-RF-010).
CREATE VIEW active_membership AS
  SELECT * FROM membership
   WHERE status = 'active'
     AND valid_from <= now()
     AND (valid_until IS NULL OR valid_until > now());

CREATE INDEX ON membership (vt_identity_id, status);
CREATE INDEX ON authentication_identity (vt_identity_id);

COMMIT;
