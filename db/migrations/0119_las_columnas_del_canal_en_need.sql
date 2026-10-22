-- =============================================================================
-- 0119 — las columnas del canal en need. Canal territorial (#005; FR-001,
--        FR-003, FR-004, FR-012; specs/005-canal-territorial/data-model.md).
--
-- QUÉ HACE.
--   1. Tabla `need_sector`: catálogo del sector del problema (code PK, name).
--      Mismo patrón que el catálogo CUT de 0057: catálogo sin RLS, lectura
--      para `vt_app_runtime`, escritura sólo del dueño (la plataforma). El
--      SEED de sus valores es T005 — esta migración sólo crea la tabla, que
--      `need.sector_code` referencia.
--   2. Cinco columnas nuevas en `need`:
--        origin                text NOT NULL DEFAULT 'plataforma'
--                              CHECK ('plataforma','canal_formulario',
--                                     'canal_archivo') — de dónde nace el
--                              borrador; SC-002 lo usa para medir el canal.
--                              Las filas existentes quedan 'plataforma'.
--        desired_visibility    text NULL CHECK contra los valores de
--                              `need.visibility` — el DESEO del gestor (FR-003);
--                              nunca gobierna: `visibility` sigue cerrada.
--        sector_code           text NULL REFERENCES need_sector(code) — sector
--                              del problema (FR-001); clave de la
--                              deduplicación del archivo (Q3=A).
--        contact_email         text NULL — correo de la organización (FR-001);
--                              el formato se valida en servicio, no en DDL.
--        estimated_beneficiaries integer NULL CHECK (>= 0) — estimación de
--                              afectados; ausente = NULL, nunca 0 (FR-012).
--   3. Grants columnares a `vt_app_runtime` (patrón 0106): INSERT en las
--      cinco — el alta del canal las escribe de una vez — y UPDATE en las
--      cuatro de datos del formulario: `origin` es procedencia, no se
--      actualiza. No toca los grants que la 0106 fijó.
--   4. Postcondición: columnas y restricciones instaladas, los grants
--      efectivos (has_column_privilege, LEARN-061), `need` sigue con RLS
--      habilitada y FORZADA, y las filas existentes tienen
--      origin='plataforma' y las cuatro del canal en NULL.
--
-- QUÉ NO HACE, Y ES A PROPÓSITO. No siembra sectores (T005). No abre
-- `visibility` ni `status` (I-26; la admisión que fija visibilidad es otra
-- pieza). No relaja nada de la RLS. No corrige filas: no hay ninguna del
-- canal que corregir.
--
-- Idempotente: ADD COLUMN IF NOT EXISTS, DROP/ADD CONSTRAINT IF EXISTS,
-- CREATE TABLE IF NOT EXISTS. Ejecutar como vt_migrator.
-- =============================================================================

BEGIN;

SET LOCAL lock_timeout = '5s';

-- ------------------------------------------------- catálogo del sector (vacío)
CREATE TABLE IF NOT EXISTS need_sector (
  code text PRIMARY KEY,
  name text NOT NULL
);

COMMENT ON TABLE need_sector IS
  'Catálogo del sector del problema de una necesidad (canal territorial, #005, data-model.md). '
  'Catálogo sin RLS, patrón 0057: lo lee cualquier sesión con rol de aplicación; lo escribe '
  'sólo la plataforma. Los valores semilla los trae T005; una ampliación del catálogo es '
  'dato, no migración.';

GRANT SELECT ON need_sector TO vt_app_runtime;

-- --------------------------------------------------------- columnas del canal
ALTER TABLE need ADD COLUMN IF NOT EXISTS origin text NOT NULL DEFAULT 'plataforma';
ALTER TABLE need DROP CONSTRAINT IF EXISTS need_origin_check;
ALTER TABLE need ADD CONSTRAINT need_origin_check
  CHECK (origin IN ('plataforma', 'canal_formulario', 'canal_archivo'));

ALTER TABLE need ADD COLUMN IF NOT EXISTS desired_visibility text;
ALTER TABLE need DROP CONSTRAINT IF EXISTS need_desired_visibility_check;
ALTER TABLE need ADD CONSTRAINT need_desired_visibility_check
  CHECK (desired_visibility IS NULL OR desired_visibility IN ('private', 'ecosystem', 'public'));

ALTER TABLE need ADD COLUMN IF NOT EXISTS sector_code text;
ALTER TABLE need DROP CONSTRAINT IF EXISTS need_sector_code_fkey;
-- #339: el migrador, bajo RLS forzada, validaría la clave sin ver filas.
-- need_sector es catálogo sin RLS; se apaga igual, en esta transacción.
SET LOCAL row_security = off;
ALTER TABLE need ADD CONSTRAINT need_sector_code_fkey
  FOREIGN KEY (sector_code) REFERENCES need_sector (code);

ALTER TABLE need ADD COLUMN IF NOT EXISTS contact_email text;

ALTER TABLE need ADD COLUMN IF NOT EXISTS estimated_beneficiaries integer;
ALTER TABLE need DROP CONSTRAINT IF EXISTS need_estimated_beneficiaries_check;
ALTER TABLE need ADD CONSTRAINT need_estimated_beneficiaries_check
  CHECK (estimated_beneficiaries IS NULL OR estimated_beneficiaries >= 0);

-- Grants columnares (patrón 0106): alta del canal en cinco, edición en cuatro.
GRANT INSERT (origin, desired_visibility, sector_code, contact_email, estimated_beneficiaries)
  ON need TO vt_app_runtime;
GRANT UPDATE (desired_visibility, sector_code, contact_email, estimated_beneficiaries)
  ON need TO vt_app_runtime;

-- ------------------------------------------------------------ postcondición
DO $$
DECLARE
  n int;
BEGIN
  -- Las cinco columnas existen con su tipo.
  SELECT count(*) INTO n
    FROM information_schema.columns
   WHERE table_schema = 'public' AND table_name = 'need'
     AND ((column_name = 'origin'                       AND data_type = 'text' AND is_nullable = 'NO')
       OR (column_name = 'desired_visibility'           AND data_type = 'text' AND is_nullable = 'YES')
       OR (column_name = 'sector_code'                  AND data_type = 'text' AND is_nullable = 'YES')
       OR (column_name = 'contact_email'                AND data_type = 'text' AND is_nullable = 'YES')
       OR (column_name = 'estimated_beneficiaries'      AND data_type = 'integer' AND is_nullable = 'YES'));
  IF n <> 5 THEN
    RAISE EXCEPTION '0119: las cinco columnas del canal no quedaron en need (%)', n;
  END IF;

  -- Las restricciones están instaladas.
  SELECT count(*) INTO n FROM pg_constraint
   WHERE conrelid = 'public.need'::regclass
     AND conname IN ('need_origin_check', 'need_desired_visibility_check',
                     'need_estimated_beneficiaries_check', 'need_sector_code_fkey');
  IF n <> 4 THEN
    RAISE EXCEPTION '0119: faltan restricciones de las columnas del canal (%)', n;
  END IF;

  -- El catálogo existe y el rol de la aplicación lo lee.
  IF to_regclass('public.need_sector') IS NULL THEN
    RAISE EXCEPTION '0119: need_sector no existe';
  END IF;
  IF NOT has_table_privilege('vt_app_runtime', 'public.need_sector', 'SELECT') THEN
    RAISE EXCEPTION '0119: vt_app_runtime no puede leer need_sector';
  END IF;

  -- Los grants columnares son efectivos en las cinco (INSERT) y en las cuatro
  -- de edición (UPDATE); origin no se puede actualizar.
  IF NOT (has_column_privilege('vt_app_runtime', 'public.need', 'origin', 'INSERT')
      AND has_column_privilege('vt_app_runtime', 'public.need', 'desired_visibility', 'INSERT')
      AND has_column_privilege('vt_app_runtime', 'public.need', 'sector_code', 'INSERT')
      AND has_column_privilege('vt_app_runtime', 'public.need', 'contact_email', 'INSERT')
      AND has_column_privilege('vt_app_runtime', 'public.need', 'estimated_beneficiaries', 'INSERT')) THEN
    RAISE EXCEPTION '0119: falta un INSERT columnar del canal en need para vt_app_runtime';
  END IF;
  IF NOT (has_column_privilege('vt_app_runtime', 'public.need', 'desired_visibility', 'UPDATE')
      AND has_column_privilege('vt_app_runtime', 'public.need', 'sector_code', 'UPDATE')
      AND has_column_privilege('vt_app_runtime', 'public.need', 'contact_email', 'UPDATE')
      AND has_column_privilege('vt_app_runtime', 'public.need', 'estimated_beneficiaries', 'UPDATE')) THEN
    RAISE EXCEPTION '0119: falta un UPDATE columnar del canal en need para vt_app_runtime';
  END IF;
  IF has_column_privilege('vt_app_runtime', 'public.need', 'origin', 'UPDATE') THEN
    RAISE EXCEPTION '0119: origin no debe ser actualizable por vt_app_runtime';
  END IF;

  -- La RLS de need sigue habilitada y forzada.
  IF NOT (SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid = 'public.need'::regclass) THEN
    RAISE EXCEPTION '0119: need no tiene ENABLE y FORCE ROW LEVEL SECURITY';
  END IF;

  -- Las filas existentes: nacidas en plataforma y sin datos del canal.
  SELECT count(*) INTO n FROM need WHERE origin <> 'plataforma';
  IF n <> 0 THEN
    RAISE EXCEPTION '0119: % necesidades existentes quedaron con origin distinto de plataforma', n;
  END IF;
  SELECT count(*) INTO n FROM need
   WHERE desired_visibility IS NOT NULL OR sector_code IS NOT NULL
      OR contact_email IS NOT NULL OR estimated_beneficiaries IS NOT NULL;
  IF n <> 0 THEN
    RAISE EXCEPTION '0119: % necesidades existentes quedaron con datos del canal', n;
  END IF;
END
$$;

COMMIT;
