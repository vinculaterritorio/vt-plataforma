-- 0011_organization_r3.sql
-- R-3: Alta de organizaciones con esquema extendido
-- Requisitos: VT-TST-VS01-026, P-26 mitigation, ADR-026 multi-tenancy
-- Ejecutar como vt_migrator.

BEGIN;

-- Agregar columnas nuevas si no existen
-- name: duplicado de legal_name, para compatibilidad API R-3
-- abbreviation: ID corto (2-4 chars), ej: "UNBL" para Universidad de Ñuble
-- region: geografía de operación (Ñuble, Biobío, Valparaíso, Santiago, ...)
-- description: narrativa opcional
-- updated_at: timestamp de última modificación

ALTER TABLE organization
  ADD COLUMN IF NOT EXISTS name TEXT,
  ADD COLUMN IF NOT EXISTS abbreviation TEXT,
  ADD COLUMN IF NOT EXISTS region TEXT,
  ADD COLUMN IF NOT EXISTS description TEXT,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP NOT NULL DEFAULT NOW();

-- Poblar `name` con `legal_name` donde sea NULL (sin sobrescribir)
UPDATE organization
  SET name = legal_name
  WHERE name IS NULL AND legal_name IS NOT NULL;

-- Constraints de validación
ALTER TABLE organization
  DROP CONSTRAINT IF EXISTS organization_name_not_empty,
  DROP CONSTRAINT IF EXISTS organization_abbreviation_length,
  ADD CONSTRAINT organization_name_not_empty CHECK (length(COALESCE(name, '')) > 0),
  ADD CONSTRAINT organization_abbreviation_length CHECK (
    abbreviation IS NULL OR (length(abbreviation) BETWEEN 2 AND 4)
  );

-- Uniqueness: name y abbreviation son opcionales en migración (algunos registros pueden existir sin ellos)
-- pero cuando se usan deben ser únicos
CREATE UNIQUE INDEX IF NOT EXISTS idx_organization_name_unique
  ON organization (name) WHERE name IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_organization_abbreviation_unique
  ON organization (abbreviation) WHERE abbreviation IS NOT NULL;

-- Índice por región para filtros
CREATE INDEX IF NOT EXISTS idx_organization_region ON organization (region);

-- RLS: TBD — organizaciones son tabla de plataforma (no multi-tenant).
-- El control de acceso (admin-only) se ejerce por PolicyGuard en controller.
-- RLS se deja deshabilitada en VS-01 para simplicidad; política es "admin is authorized".
-- Si futuro requiere visibilidad por org (gestor_regional ve solo su región), activar RLS.

-- Por ahora: grant permisos a vt_app_runtime sin RLS específica
GRANT SELECT, INSERT, UPDATE ON organization TO vt_app_runtime;

COMMIT;
