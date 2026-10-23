-- =============================================================================
-- 0123 — el alta de need es idempotente por cabecera. Canal territorial
--        (#005, T009; caso de borde de la spec: «un solo borrador, no una
--        ráfaga»).
--
-- QUÉ ES. Una fila por (organización, clave de idempotencia): la clave la
-- genera la página al abrir el formulario y la repite en la cabecera
-- `Idempotency-Key`. Si el mismo envío llega dos veces —doble clic, reintento
-- de red—, el segundo POST devuelve el borrador ya creado con el mismo 201 y
-- la base no gana una necesidad duplicada. Sin cabecera, cada POST crea, como
-- siempre.
--
-- CÓMO SE USA (el servicio): dentro de la misma transacción del alta,
-- `pg_advisory_xact_lock` sobre organización+clave serializa a los
-- concurrentes de la misma clave; con el candado, un SELECT decide entre
-- reenvío (devuelve el original) y alta nueva (crea, audita y registra la
-- fila). El UNIQUE (organization_id, idempotency_key) es la segunda llave.
--
-- RLS de dueña: cada organización ve y escribe sólo las filas que llevan su
-- organization_id, que la política ata al inquilino de la sesión.
--
-- Idempotente: CREATE TABLE IF NOT EXISTS, DROP/CREATE POLICY. Ejecutar como
-- vt_migrator.
-- =============================================================================

BEGIN;

SET LOCAL lock_timeout = '5s';

CREATE TABLE IF NOT EXISTS need_idempotencia (
  organization_id  uuid NOT NULL REFERENCES organization (id),
  idempotency_key  text NOT NULL,
  need_id          uuid NOT NULL REFERENCES need (id),
  created_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, idempotency_key)
);

COMMENT ON TABLE need_idempotencia IS
  'Idempotencia del alta de need (#005, T009): una fila por (organización, clave Idempotency-Key). '
  'El reenvío con la misma clave devuelve el borrador original con el mismo 201; sin cabecera, cada '
  'POST crea. El servicio serializa mismas-clave con pg_advisory_xact_lock y este UNIQUE es la '
  'segunda llave. RLS de dueña: cada organización ve y escribe sólo las suyas.';

ALTER TABLE need_idempotencia ENABLE ROW LEVEL SECURITY;
ALTER TABLE need_idempotencia FORCE  ROW LEVEL SECURITY;

DROP POLICY IF EXISTS need_idempotencia_de_su_organizacion ON need_idempotencia;
CREATE POLICY need_idempotencia_de_su_organizacion ON need_idempotencia
  USING     (organization_id = vt_current_org())
  WITH CHECK (organization_id = vt_current_org());

GRANT INSERT, SELECT ON need_idempotencia TO vt_app_runtime;

-- ------------------------------------------------------------ postcondición
DO $$
BEGIN
  IF to_regclass('public.need_idempotencia') IS NULL THEN
    RAISE EXCEPTION '0123: need_idempotencia no existe';
  END IF;
  IF NOT (SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid = 'public.need_idempotencia'::regclass) THEN
    RAISE EXCEPTION '0123: need_idempotencia no tiene ENABLE y FORCE ROW LEVEL SECURITY';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polrelid = 'public.need_idempotencia'::regclass) THEN
    RAISE EXCEPTION '0123: need_idempotencia no tiene política';
  END IF;
  IF NOT has_table_privilege('vt_app_runtime', 'public.need_idempotencia', 'INSERT')
  OR NOT has_table_privilege('vt_app_runtime', 'public.need_idempotencia', 'SELECT') THEN
    RAISE EXCEPTION '0123: vt_app_runtime no puede INSERT/SELECT en need_idempotencia';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_index
                  WHERE indrelid = 'public.need_idempotencia'::regclass AND indisunique) THEN
    RAISE EXCEPTION '0123: falta el UNIQUE (organization_id, idempotency_key)';
  END IF;
END
$$;

COMMIT;
