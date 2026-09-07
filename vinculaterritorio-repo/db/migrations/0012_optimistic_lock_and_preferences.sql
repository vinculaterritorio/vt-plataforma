-- 0012_optimistic_lock_and_preferences.sql
-- Cierre de brechas B-04 y B-06: persistencia último contexto + optimistic lock.
-- Requisitos: VT-ES-0006 (optimista concurrency), WF-02 (memoria último contexto),
-- B3 §50, B3 §33 (versioning).
-- Ejecutar como vt_migrator.

BEGIN;

-- ========================================================================
-- B-04: Persistencia último contexto utilizado
-- ========================================================================
-- Agregamos last_organization_id a membership: cuando un usuario activa
-- un contexto, se registra; al reabrirse la app, se recupera.

ALTER TABLE membership
  ADD COLUMN last_organization_id uuid REFERENCES organization(id),
  ADD COLUMN last_used_at timestamptz;

CREATE INDEX membership_vt_identity_last_org_idx
  ON membership (vt_identity_id, last_organization_id, last_used_at DESC)
  WHERE last_organization_id IS NOT NULL;

-- ========================================================================
-- B-06: Optimistic lock (version + updated_at trigger)
-- ========================================================================
-- Agregamos columna version a need y challenge; trigger mantiene updated_at.

ALTER TABLE need
  ADD COLUMN version integer NOT NULL DEFAULT 0;

ALTER TABLE challenge
  ADD COLUMN version integer NOT NULL DEFAULT 0;

-- Trigger para actualizar updated_at automáticamente en need
CREATE OR REPLACE FUNCTION update_need_timestamp()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER need_update_timestamp
  BEFORE UPDATE ON need
  FOR EACH ROW
  WHEN (OLD.* IS DISTINCT FROM NEW.*)
  EXECUTE FUNCTION update_need_timestamp();

-- Trigger para actualizar updated_at automáticamente en challenge
CREATE OR REPLACE FUNCTION update_challenge_timestamp()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER challenge_update_timestamp
  BEFORE UPDATE ON challenge
  FOR EACH ROW
  WHEN (OLD.* IS DISTINCT FROM NEW.*)
  EXECUTE FUNCTION update_challenge_timestamp();

COMMIT;
