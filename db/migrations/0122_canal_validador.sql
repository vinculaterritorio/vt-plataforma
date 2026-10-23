-- =============================================================================
-- 0122 — quién valida el canal: la tabla del mandato. Canal territorial
--        (#005, T006, FR-007; Q2=A del 20-10-2026: en el piloto valida sólo
--        UNACH-VCM).
--
-- QUÉ ES. Una fila por organización con mandato de validación sobre los
-- borradores del canal: organization_id PK REFERENCES organization(id),
-- desde (cuándo empezó), vigente. Quien valida (FR-007) es la organización
-- con mandato vigente; cambiar el validador del piloto es cambiar una fila,
-- no el código (constitución III: el mandato es dato, no código).
--
-- POR QUÉ SIN RLS. No lleva organization_id ni PII: es catálogo seguro como
-- need_sector (0119) y comuna (0057): lo lee cualquier sesión con rol de
-- aplicación (GRANT SELECT a vt_app_runtime) y lo escribe sólo el dueño —
-- la plataforma, que da de alta organizaciones por 0113 y es quien firma el
-- mandato en el protocolo del piloto.
--
-- POR QUÉ SIN SEED. La semilla del piloto (Universidad Adventista de Chile)
-- vive en db/seed-dev.sql: sobre la base vacía de la puerta aún no existe
-- ninguna organización cuando corren las migraciones, y en producción el
-- UUID de UNACH es otro. Un INSERT aquí abortaría en la puerta o sembría
-- una mentira en producción.
--
-- Idempotente: CREATE TABLE IF NOT EXISTS. Ejecutar como vt_migrator.
-- =============================================================================

BEGIN;

SET LOCAL lock_timeout = '5s';

CREATE TABLE IF NOT EXISTS canal_validador (
  organization_id uuid PRIMARY KEY REFERENCES organization (id),
  desde           timestamptz NOT NULL DEFAULT now(),
  vigente         boolean NOT NULL DEFAULT true
);

COMMENT ON TABLE canal_validador IS
  'Mandato de validación del canal territorial (#005, FR-007, Q2=A): la organización con fila '
  'vigente valida los borradores del canal —admitir, pedir antecedentes, archivar y fijar la '
  'visibilidad—. El mandato es dato: cambiar el validador del piloto es cambiar una fila, no el '
  'código. Catálogo seguro patrón 0057/0119: lectura para el rol de aplicación, escritura sólo '
  'de la plataforma. El seed del piloto (Universidad Adventista de Chile) vive en seed-dev: en '
  'la base vacía de la puerta aún no existe la organización y en producción su UUID es otro.';

GRANT SELECT ON canal_validador TO vt_app_runtime;

-- ------------------------------------------------------------ postcondición
DO $$
BEGIN
  IF to_regclass('public.canal_validador') IS NULL THEN
    RAISE EXCEPTION '0122: canal_validador no existe';
  END IF;
  IF NOT has_table_privilege('vt_app_runtime', 'public.canal_validador', 'SELECT') THEN
    RAISE EXCEPTION '0122: vt_app_runtime no puede leer canal_validador';
  END IF;
  IF has_table_privilege('vt_app_runtime', 'public.canal_validador', 'INSERT')
  OR has_table_privilege('vt_app_runtime', 'public.canal_validador', 'UPDATE') THEN
    RAISE EXCEPTION '0122: vt_app_runtime no debe escribir canal_validador: el mandato lo firma la plataforma';
  END IF;
END
$$;

COMMIT;
