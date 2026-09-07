-- 0011_auth_event_session_started.sql
-- Bitácora de login separada de audit_event, con SessionStarted para MAU.
-- Ejecutar como vt_migrator.

BEGIN;

CREATE TABLE IF NOT EXISTS auth_event (
  id             bigserial PRIMARY KEY,
  event_type     text NOT NULL
                 CHECK (event_type IN ('LoginStarted','LoginSucceeded','LoginFailed',
                                       'IdentityLinked','LinkRequested','ContextSwitched',
                                       'SessionRevoked','SessionStarted')),
  vt_identity_id uuid REFERENCES vt_identity(id),
  connection     text,
  outcome_code   text,
  correlation_id text,
  occurred_at    timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE auth_event
  DROP CONSTRAINT IF EXISTS auth_event_event_type_check;

ALTER TABLE auth_event
  ADD CONSTRAINT auth_event_event_type_check
  CHECK (event_type IN ('LoginStarted','LoginSucceeded','LoginFailed',
                        'IdentityLinked','LinkRequested','ContextSwitched',
                        'SessionRevoked','SessionStarted'));

CREATE INDEX IF NOT EXISTS auth_event_identity_idx
  ON auth_event (vt_identity_id, occurred_at DESC);

GRANT SELECT, INSERT ON auth_event TO vt_app_runtime;
GRANT USAGE, SELECT ON SEQUENCE auth_event_id_seq TO vt_app_runtime;

COMMIT;
