-- 0076_platform_admin_quien_otorgo.sql
-- Quién otorgó la capacidad de plataforma, y un evento que lo diga (#295, H-295-01).
--
-- POR QUÉ
-- Decisión del dueño del 01-10-2026: otorgar la capacidad de plataforma debe
-- dejar registrado QUIÉN la otorgó y un evento. Hasta aquí quedaba cuándo y a
-- quién, no quién:
--   · `platform_admin_pendiente` (0052) no tenía columna de actor;
--   · `platform_admin` (0009) sólo guardaba `granted_at`;
--   · el ingreso consumía el pendiente sin emitir nada, y el reclamo del primer
--     administrador tampoco.
--
-- QUÉ AÑADE
-- 1. `platform_admin_pendiente.registrada_por`: la identidad que dejó el
--    otorgamiento. NULL en las filas anteriores a esta migración y cuando no hay
--    nadie antes (el primer administrador de una base nueva).
-- 2. `platform_admin.granted_by` y `platform_admin.origen`: quién la otorgó y por
--    qué vía. Catálogo cerrado: `pendiente` (consumo de un otorgamiento en el
--    ingreso) o `reclamo` (primer administrador, `POST /admin/platform/actions/
--    claim`). En el reclamo quien otorga es la propia identidad, y la base lo
--    exige: así NULL significa una sola cosa, «no hay registro».
-- 3. `auth_event.actor_identity` y un noveno tipo, `PlatformAdminGranted`.
--    Va en `auth_event` y no en `audit_event` por lo mismo que la 0074: la
--    capacidad de plataforma no pertenece a ninguna organización y
--    `audit_event.organization_id` es NOT NULL bajo FORCE RLS. La fila lleva a
--    quién (`vt_identity_id`), quién (`actor_identity`) y la vía en
--    `outcome_code`. Identificadores y un código: ni correo ni texto libre
--    (data/privacidad.md §2). La columna nueva sólo la usa ese tipo.
--
-- QUÉ NO CAMBIA
-- - Ningún GRANT. `vt_app_runtime` sigue SIN `INSERT` sobre
--   `platform_admin_pendiente` (lo escribe operación, 0052) y su `UPDATE` sigue
--   limitado a (`concedida_a`, `concedida_en`): no puede reescribir
--   `registrada_por`. Tampoco tiene `UPDATE` sobre `platform_admin`, así que
--   `granted_by` y `origen` se escriben una vez, al otorgar. `auth_event` sigue
--   append-only (INSERT y SELECT).
-- - Las filas existentes quedan con NULL en las columnas nuevas: no se inventa
--   un actor para lo que se otorgó antes de poder registrarlo.
-- - Los ocho tipos de `auth_event` de antes siguen siendo válidos.
--
-- ORDEN DE DESPLIEGUE
-- Esta migración ANTES que el API. El código viejo sobre el esquema nuevo
-- funciona igual que hoy (inserta sin las columnas nuevas, que quedan NULL). El
-- código nuevo sobre el esquema viejo no: la concesión del ingreso falla (la
-- persona entra sin la capacidad, con `PlatformGrantNotApplied` y su aviso, y se
-- reintenta en el siguiente ingreso) y el reclamo responde con error.
--
-- Idempotente: ADD COLUMN IF NOT EXISTS y DROP CONSTRAINT IF EXISTS + ADD.
BEGIN;

-- 1. Quién dejó el otorgamiento pendiente.
ALTER TABLE platform_admin_pendiente
  ADD COLUMN IF NOT EXISTS registrada_por uuid REFERENCES vt_identity(id);

COMMENT ON COLUMN platform_admin_pendiente.registrada_por IS
  'Identidad que registró el otorgamiento (0076). NULL: anterior a 0076, o sin nadie antes (primer administrador).';

-- 2. Quién otorgó la capacidad vigente, y por qué vía.
ALTER TABLE platform_admin
  ADD COLUMN IF NOT EXISTS granted_by uuid REFERENCES vt_identity(id),
  ADD COLUMN IF NOT EXISTS origen text;

ALTER TABLE platform_admin DROP CONSTRAINT IF EXISTS platform_admin_origen_check;
ALTER TABLE platform_admin ADD CONSTRAINT platform_admin_origen_check
  CHECK (origen IN ('pendiente', 'reclamo'));

-- Un actor sin vía no dice nada: quien escribe `granted_by` dice también cómo.
ALTER TABLE platform_admin DROP CONSTRAINT IF EXISTS platform_admin_granted_by_con_origen;
ALTER TABLE platform_admin ADD CONSTRAINT platform_admin_granted_by_con_origen
  CHECK (granted_by IS NULL OR origen IS NOT NULL);

-- El reclamo es un acto propio: nadie más lo otorga.
ALTER TABLE platform_admin DROP CONSTRAINT IF EXISTS platform_admin_reclamo_es_propio;
ALTER TABLE platform_admin ADD CONSTRAINT platform_admin_reclamo_es_propio
  CHECK (origen IS DISTINCT FROM 'reclamo' OR granted_by = vt_identity_id);

COMMENT ON COLUMN platform_admin.granted_by IS
  'Identidad que otorgó la capacidad (0076). En un reclamo, la propia. NULL: sin registro (anterior a 0076, o pendiente registrado sin actor).';
COMMENT ON COLUMN platform_admin.origen IS
  'Vía por la que se obtuvo (0076): pendiente | reclamo. NULL: anterior a 0076.';

-- 3. El evento.
ALTER TABLE auth_event
  ADD COLUMN IF NOT EXISTS actor_identity uuid REFERENCES vt_identity(id);

COMMENT ON COLUMN auth_event.actor_identity IS
  'Quién otorgó, en PlatformAdminGranted (0076). NULL en los demás tipos y cuando no hay registro de quién.';

ALTER TABLE auth_event DROP CONSTRAINT IF EXISTS auth_event_event_type_check;
ALTER TABLE auth_event ADD CONSTRAINT auth_event_event_type_check
  CHECK (event_type IN ('LoginStarted','LoginSucceeded','LoginFailed',
                        'IdentityLinked','LinkRequested','ContextSwitched',
                        'SessionRevoked','PlatformGrantNotApplied',
                        'PlatformAdminGranted'));

-- La columna nueva no es un cajón: sólo la lleva el tipo que la necesita.
ALTER TABLE auth_event DROP CONSTRAINT IF EXISTS auth_event_actor_solo_en_otorgamiento;
ALTER TABLE auth_event ADD CONSTRAINT auth_event_actor_solo_en_otorgamiento
  CHECK (actor_identity IS NULL OR event_type = 'PlatformAdminGranted');

COMMIT;
