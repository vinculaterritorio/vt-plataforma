-- 0074_auth_event_otorgamiento_no_aplicado.sql
-- Un octavo tipo en `auth_event`: PlatformGrantNotApplied (#267).
--
-- POR QUÉ
-- En el ingreso, `concederPlataformaPendiente` (0052) iba dentro de un `catch`
-- que sólo escribía el código del error por consola. Si fallaba, la persona
-- entraba SIN su capacidad de plataforma y nadie se enteraba: ni ella ni
-- operación. Es el mismo defecto que #253 corrigió para las invitaciones.
--
-- #253 deja constancia en `audit_event`, en la organización que invitó. Aquí no
-- hay organización: la capacidad de plataforma no es una membresía (roles.md §1)
-- y `audit_event.organization_id` es NOT NULL bajo FORCE RLS. La bitácora sin
-- organización del ingreso es `auth_event` (0004: «en el login todavía no hay
-- organización»), pero su CHECK admite siete tipos y ninguno dice esto. Reusar
-- `LoginSucceeded` con un `outcome_code` convertiría el primer contador de
-- ingresos que alguien escriba sobre esta tabla en un contador de fallos: el
-- camino vivo NO escribe `LoginSucceeded` (auth.service.ts no tiene consumidor).
--
-- QUÉ NO CAMBIA
-- - Ninguna columna nueva: la fila lleva `vt_identity_id` y `outcome_code`
--   (VT_PLATFORM_GRANT_NOT_APPLIED o VT_PLATFORM_GRANT_UNCHECKED). Ni correo ni
--   mensaje de error (data/privacidad.md §2).
-- - Append-only y los GRANT de la 0004, intactos.
-- - Los siete tipos de antes siguen siendo válidos: el ADD valida las filas
--   existentes y todas son de esos siete.
--
-- ORDEN DE DESPLIEGUE
-- Si el API sale antes que esta migración, el INSERT del tipo nuevo choca con el
-- CHECK viejo; `registrarAuthEvent` no rechaza nunca, así que el ingreso sigue y
-- el fallo queda en el log (con el aviso a la persona igual). Nada se cae.
--
-- Idempotente: DROP ... IF EXISTS y ADD con el mismo nombre que Postgres le dio
-- al CHECK en línea de la 0004 (`auth_event_event_type_check`, medido).
BEGIN;

ALTER TABLE auth_event DROP CONSTRAINT IF EXISTS auth_event_event_type_check;
ALTER TABLE auth_event ADD CONSTRAINT auth_event_event_type_check
  CHECK (event_type IN ('LoginStarted','LoginSucceeded','LoginFailed',
                        'IdentityLinked','LinkRequested','ContextSwitched',
                        'SessionRevoked','PlatformGrantNotApplied'));

COMMIT;
