-- 0052_platform_admin_varios.sql
-- Varias identidades con capacidad de plataforma (súper administración) y
-- otorgamiento pendiente por correo verificado.
--
-- POR QUÉ
-- La 0010 creó `platform_admin_singleton ON platform_admin ((true))`: una sola
-- fila posible. El 11-09-2026 el dueño ordenó el privilegio de plataforma para
-- tres cuentas. Ese índice lo impide; la 0010 está sellada: se corrige aquí.
--
-- Dos de esas cuentas no han iniciado sesión nunca, así que no tienen
-- vt_identity a la que otorgar (platform_admin referencia vt_identity). Crear la
-- identidad desde el correo duplicaría a la persona en su primer ingreso, porque
-- la identidad se resuelve por (provider, subject), no por correo (ADR-045).
-- De ahí `platform_admin_pendiente`: operación registra el correo; en el login,
-- si el IdP afirma ese correo VERIFICADO, la identidad resuelta recibe la
-- capacidad y la fila queda marcada como consumida (quién y cuándo).
--
-- QUÉ NO CAMBIA
-- - El reclamo de primer ingreso (`POST /admin/platform/actions/claim`) sigue
--   sirviendo SOLO con la tabla vacía (`WHERE NOT EXISTS` bajo advisory lock).
-- - No es un rol de membresía (data/roles.md §1).
-- - Revocar sigue siendo deshabilitar a la persona (isPlatformAdmin cruza con
--   person.deactivated_at) o borrar su fila de platform_admin.
-- - Los correos NO viven en el código: los escribe operación con el rol migrador.
BEGIN;

DROP INDEX IF EXISTS platform_admin_singleton;

COMMENT ON TABLE platform_admin IS
  'Capacidad de plataforma, no un rol de membresía. Puede haber varias identidades (0052). El reclamo de primer ingreso solo aplica con la tabla vacía. Cero PII.';

CREATE TABLE IF NOT EXISTS platform_admin_pendiente (
  email         text PRIMARY KEY
                CONSTRAINT platform_admin_pendiente_email_forma
                CHECK (email = lower(btrim(email)) AND email ~ '^[^@[:space:]]+@[^@[:space:]]+$'),
  creado_en     timestamptz NOT NULL DEFAULT now(),
  concedida_a   uuid REFERENCES vt_identity(id),
  concedida_en  timestamptz,
  CONSTRAINT platform_admin_pendiente_consumo
    CHECK ((concedida_a IS NULL) = (concedida_en IS NULL))
);

COMMENT ON TABLE platform_admin_pendiente IS
  'Otorgamiento de capacidad de plataforma a un correo aún sin identidad. Lo escribe operación (migrador); el login con correo verificado lo consume. Sin tenant: se resuelve antes de cualquier contexto.';

-- El runtime lee y marca el consumo; no crea ni borra otorgamientos.
GRANT SELECT ON platform_admin_pendiente TO vt_app_runtime;
GRANT UPDATE (concedida_a, concedida_en) ON platform_admin_pendiente TO vt_app_runtime;

COMMIT;
