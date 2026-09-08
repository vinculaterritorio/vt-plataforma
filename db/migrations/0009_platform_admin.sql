-- 0009_platform_admin.sql
-- Capacidad de plataforma (súper administrador SaaS). NO es membership.role
-- (data/roles.md: cero roles nuevos; C-12: admin:true del prototipo no es DDL).
-- Orden del dueño 2026-09-01: operar el SaaS (menú, mantenedores, alta/baja
-- de persona, cambio de rol). organizationId sigue siendo server-side (ADR-026).
-- Ejecutar como vt_migrator.

BEGIN;

CREATE TABLE platform_admin (
  vt_identity_id uuid PRIMARY KEY REFERENCES vt_identity(id),
  granted_at     timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE platform_admin IS
  'Capacidad de plataforma, no un rol de membresía. Quién opera el SaaS (menú, personas, roles). Cero PII.';

GRANT SELECT, INSERT, DELETE ON platform_admin TO vt_app_runtime;
GRANT UPDATE ON person TO vt_app_runtime;
GRANT SELECT ON organization TO vt_app_runtime;

COMMIT;
