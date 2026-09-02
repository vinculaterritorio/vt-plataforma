-- 0004_bff_session_google.sql
-- Sesión BFF server-side y acceso con Google como conexión social de Auth0.
-- ADR-045 (identidad canónica) · ADR-069 (Google vía Auth0) · ADR-026 (tenant no viaja del cliente)
-- Requisitos: VT-INT-IAM-001, VT-IAM-RF-001, VT-IAM-RF-002, VT-IAM-RF-003, VT-SEC-TEN-001
-- Specs: S-001 (login), S-002 (sesión), S-003 (cambio de contexto)
-- Ejecutar como vt_migrator.
--
-- Por qué estas tablas NO llevan RLS: son de identidad e infraestructura de sesión,
-- no de dominio. Una persona con membresías en dos organizaciones tiene UNA sesión;
-- fijarle vt_current_org() la volvería invisible al conmutar contexto. Se alinean con
-- person / vt_identity / membership / authentication_identity del 0001, que tampoco la
-- llevan (0003 sólo protege need, challenge y audit_event). El aislamiento aquí lo dan
-- los GRANT restringidos del final del archivo, no una política.

BEGIN;

-- ------------------------------------------------------ authentication_identity
-- El 0001 ya admitía Google: provider/subject con UNIQUE (provider, subject).
-- Con Auth0 como emisor, provider = 'auth0' y subject = el sub completo
-- ('google-oauth2|1176…'). La conexión concreta se guarda aparte para poder exigir
-- un mecanismo por organización sin volver a parsear el sub.
ALTER TABLE authentication_identity
  ADD COLUMN IF NOT EXISTS connection            text,
  ADD COLUMN IF NOT EXISTS last_authenticated_at timestamptz;

COMMENT ON COLUMN authentication_identity.provider IS
  'Emisor del subject. ''auth0'' cuando el token lo emite el tenant Auth0.';
COMMENT ON COLUMN authentication_identity.connection IS
  'Conexión de Auth0 que autenticó: ''google-oauth2'' | ''Username-Password-Authentication'' | ''samlp-<inst>''.';

-- La vinculación automática sólo procede con correo verificado (ADR-045 §1).
-- El índice es parcial a propósito: un correo no verificado no es llave de nada.
CREATE INDEX IF NOT EXISTS authentication_identity_verified_email_idx
  ON authentication_identity (lower(email)) WHERE email_verified;

-- ------------------------------------------------------- identity_link_request
-- ADR-045 §2: el caso dudoso no se vincula solo. Queda aquí, pendiente de una
-- persona (HITL-3 del DMR §32). Sin esta tabla la regla no tenía dónde ocurrir.
CREATE TABLE IF NOT EXISTS identity_link_request (
  id                       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider                 text NOT NULL,
  subject                  text NOT NULL,
  connection               text,
  email                    text,
  email_verified           boolean NOT NULL DEFAULT false,
  candidate_vt_identity_id uuid REFERENCES vt_identity(id),
  reason                   text NOT NULL
                           CHECK (reason IN ('correo_no_verificado','correo_en_conflicto','sin_membresia')),
  status                   text NOT NULL DEFAULT 'pendiente'
                           CHECK (status IN ('pendiente','aprobada','rechazada')),
  requested_at             timestamptz NOT NULL DEFAULT now(),
  resolved_at              timestamptz,
  resolved_by              uuid REFERENCES vt_identity(id),
  CONSTRAINT identity_link_request_unica_pendiente UNIQUE (provider, subject, status)
);

-- ------------------------------------------------------------------ vt_session
-- Sesión server-side del BFF (S-001). Reemplaza el Map en memoria, que no sobrevive
-- a un despliegue serverless (L-047 CONTRA) ni a un segundo proceso.
--
-- No guarda tokens de Auth0: el flujo no pide offline_access y no vuelve a llamar a
-- Auth0 tras el callback, de modo que no hay refresh token que custodiar. Lo que viaja
-- en la cookie es un identificador opaco; aquí sólo vive su SHA-256, así que una copia
-- de la base no permite suplantar a nadie.
CREATE TABLE IF NOT EXISTS vt_session (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sid_hash             text NOT NULL UNIQUE,
  vt_identity_id       uuid NOT NULL REFERENCES vt_identity(id),
  -- Contexto activo. NULL = sesión autenticada sin contexto elegido todavía (WF-02).
  active_membership_id uuid REFERENCES membership(id),
  organization_id      uuid REFERENCES organization(id),
  connection           text,
  created_at           timestamptz NOT NULL DEFAULT now(),
  last_seen_at         timestamptz NOT NULL DEFAULT now(),
  idle_expires_at      timestamptz NOT NULL,
  absolute_expires_at  timestamptz NOT NULL,
  revoked_at           timestamptz,
  revoked_reason       text
                       CHECK (revoked_reason IN ('logout','rotacion','membresia_revocada','expiracion','admin')),
  -- El contexto activo es coherente o no existe: nunca media membresía.
  CONSTRAINT vt_session_contexto_coherente
    CHECK ((active_membership_id IS NULL) = (organization_id IS NULL))
);

CREATE INDEX IF NOT EXISTS vt_session_identity_idx ON vt_session (vt_identity_id)
  WHERE revoked_at IS NULL;
CREATE INDEX IF NOT EXISTS vt_session_expiracion_idx ON vt_session (absolute_expires_at)
  WHERE revoked_at IS NULL;

-- ------------------------------------------------------------ auth_transaction
-- Transacción de login: el state y el code_verifier de PKCE tienen que sobrevivir al
-- viaje a Auth0 y volver. En serverless no hay memoria de proceso donde dejarlos.
-- Un solo uso: consumed_at convierte el replay del callback en un fallo.
CREATE TABLE IF NOT EXISTS auth_transaction (
  state_hash    text PRIMARY KEY,
  code_verifier text NOT NULL,
  nonce_hash    text NOT NULL,
  connection    text,
  redirect_to   text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  expires_at    timestamptz NOT NULL,
  consumed_at   timestamptz
);

CREATE INDEX IF NOT EXISTS auth_transaction_expiracion_idx ON auth_transaction (expires_at);

-- ----------------------------------------------------------------- auth_event
-- Bitácora de autenticación. Va separada de audit_event a propósito: audit_event
-- exige organization_id NOT NULL y vive bajo RLS por tenant (0002, 0003), y en el
-- login todavía no hay organización. Append-only, igual que la auditoría de negocio.
--
-- Privacidad (data/privacidad.md §2): aquí no entran correo, sub, IP, user-agent ni
-- mensajes libres. Sólo identificadores internos, la conexión y un código VT_* estable.
CREATE TABLE IF NOT EXISTS auth_event (
  id             bigserial PRIMARY KEY,
  event_type     text NOT NULL
                 CHECK (event_type IN ('LoginStarted','LoginSucceeded','LoginFailed',
                                       'IdentityLinked','LinkRequested','ContextSwitched',
                                       'SessionRevoked')),
  vt_identity_id uuid REFERENCES vt_identity(id),
  connection     text,
  outcome_code   text,
  correlation_id text,
  occurred_at    timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS auth_event_identity_idx ON auth_event (vt_identity_id, occurred_at DESC);

-- --------------------------------------------------------------------- grants
-- El BFF crea identidades al vincular y al aprovisionar (ADR-045); el 0001 sólo había
-- concedido SELECT sobre las tablas de identidad.
GRANT INSERT                 ON person, vt_identity          TO vt_app_runtime;
GRANT INSERT, UPDATE         ON authentication_identity      TO vt_app_runtime;
GRANT SELECT, INSERT, UPDATE ON identity_link_request        TO vt_app_runtime;

-- La sesión se revoca marcando revoked_at; el borrado físico es tarea de mantenimiento,
-- no del runtime. Por eso no hay DELETE sobre vt_session.
GRANT SELECT, INSERT, UPDATE ON vt_session                   TO vt_app_runtime;

-- La transacción de login sí se borra: es efímera y no es evidencia de nada.
GRANT SELECT, INSERT, UPDATE, DELETE ON auth_transaction     TO vt_app_runtime;

-- Omisión del 0003: `active_membership` es la fuente declarada de S-003 («GET contexts
-- lista sólo active_membership»), pero el rol de runtime no podía leerla. Una vista
-- necesita su propio GRANT; no hereda el de la tabla que consulta.
GRANT SELECT ON active_membership TO vt_app_runtime;

-- Append-only (VT-SEC-AUD-001).
GRANT SELECT, INSERT ON auth_event TO vt_app_runtime;
GRANT USAGE, SELECT ON SEQUENCE auth_event_id_seq TO vt_app_runtime;

COMMIT;
