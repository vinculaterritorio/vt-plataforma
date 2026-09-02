-- 0008_session_store.sql
-- Sesión BFF durable en PostgreSQL (R-4/T-10) + grants de provisioning S-002.
-- Requisitos: VT-INT-IAM-001, VT-SEC-API-001 (S-001); VT-IAM-RF-001 (S-002).
-- Ejecutar como vt_migrator.
--
-- GD1a-H1 (renumeración): este archivo nació como 0006_session_store.sql y se
-- APLICÓ en vt_dev con ese nombre (2026-09-01; los objetos ya existen: tabla
-- session, índice, grants). Se renumera a 0008 para ceder 0006 a
-- identity_jit_grants y 0007 a file_asset. NO re-ejecutar sobre vt_dev.
-- El GRANT INSERT sobre la tríada de identidad puede duplicar el de
-- 0006_identity_jit_grants: GRANT es idempotente, sin efecto adverso.
--
-- SIN RLS, deliberadamente: la sesión es infraestructura de autenticación
-- PRE-contexto — existe ANTES de que haya organización activa que aislar,
-- exactamente como las tablas de identidad (patrón 0003:20: grants directos a
-- vt_app_runtime sin políticas). El aislamiento de dominio sigue viviendo en
-- need/challenge/audit_event (0003) y se activa recién con organization_id.
--
-- Minimización (CB-2 / data/privacidad.md §1): NI email NI display_name se
-- persisten aquí. El nombre visible se resuelve de person.full_name al leer
-- la sesión; ningún claim del IdP queda en esta tabla.

BEGIN;

CREATE TABLE session (
  sid             uuid PRIMARY KEY,
  vt_identity_id  uuid NOT NULL REFERENCES vt_identity(id),
  -- Contexto activo (S-003): NULL hasta que la persona activa una membresía.
  -- Se rellenan SIEMPRE server-side desde active_membership (ADR-026).
  organization_id uuid,
  membership_id   uuid,
  role            text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  expires_at      timestamptz NOT NULL,
  last_seen_at    timestamptz
);

-- Expiración: lookup barato para el borrado perezoso / limpieza periódica.
CREATE INDEX session_expires_at_idx ON session (expires_at);

-- El runtime crea, lee, conmuta contexto y destruye SOLO sesiones.
GRANT SELECT, INSERT, UPDATE, DELETE ON session TO vt_app_runtime;

-- S-002 (VT-IAM-RF-001; DDL 0001:19-37; ADR-045): el provisioning del primer
-- login lo ejecuta el runtime en UNA transacción → necesita INSERT sobre la
-- tríada de identidad. Sin UPDATE ni DELETE: el linking/merge de identidades
-- sigue siendo proceso controlado, jamás del runtime (spec S-002).
GRANT INSERT ON person, vt_identity, authentication_identity TO vt_app_runtime;

COMMIT;
