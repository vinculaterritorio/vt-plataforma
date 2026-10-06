-- 0084_challenge_need_misma_organizacion.sql
-- BORRADOR DEL ENSAYO (#335, etapa 2.1). No está sellado ni vive en db/migrations.
--
-- Qué hace, en una transacción:
--   1. `challenge (need_id, organization_id)` → `need (id, organization_id)`:
--      el desafío nacido de una necesidad es de la organización de esa necesidad.
--      Sin acción al borrar. Con `need_id` nulo no se evalúa: el desafío directo
--      no cambia.
--   2. `challenge.need_id` no cambia después del alta, ni siquiera de nulo a un
--      valor: un desafío ya enviado reapuntado a una necesidad en borrador se la
--      abriría a quien revisa la admisibilidad (la lectura de la 0081 sigue a
--      `challenge.need_id`).
--
-- Por qué la forma (LEARN-061): `need` y `challenge` llevan RLS FORZADA y quien
-- migra es su propietario sin inquilino: ve 0 filas. La validación de una clave
-- foránea es una consulta y pasa por las políticas, así que añadida sin más
-- queda «validada» con filas que la violan. Por eso:
--   · `SET LOCAL row_security = off`: cualquier lectura que la RLS filtraría da
--     ERROR en vez de cero filas;
--   · bloqueo exclusivo de las dos tablas ANTES de mover nada;
--   · `NO FORCE` en las dos, recuento de violaciones con identificadores,
--     la clave, y `FORCE` otra vez;
--   · postcondición que aborta. Si algo falla, el ROLLBACK deja las dos tablas
--     forzadas y sin clave ni disparador, como estaban.
-- Ninguna otra sesión ve las tablas sin forzar: el cambio de catálogo no está
-- confirmado y el bloqueo exclusivo dura hasta el COMMIT.
--
-- Idempotente: DROP … IF EXISTS antes de cada alta; CREATE OR REPLACE.
--
-- Cómo se revierte (no se pierde ningún dato):
--   DROP TRIGGER IF EXISTS challenge_need_id_inmutable ON challenge;
--   DROP FUNCTION IF EXISTS challenge_need_id_inmutable();
--   ALTER TABLE challenge DROP CONSTRAINT IF EXISTS challenge_need_misma_organizacion;

BEGIN;

SET LOCAL row_security = off;
SET LOCAL lock_timeout = '10s';

-- ---------------------------------------------------------------------------
-- 0. Quien aplica tiene que poder actuar como propietario de las dos tablas.
--    Dicho aquí, con nombre, y no con el error del primer ALTER TABLE.
-- ---------------------------------------------------------------------------
DO $propietario$
DECLARE
  ajenas text;
  vistas int;
BEGIN
  SELECT count(*),
         string_agg(format('%I (de %I)', c.relname, pg_get_userbyid(c.relowner)), ', ' ORDER BY c.relname)
           FILTER (WHERE NOT pg_has_role(current_user, c.relowner, 'USAGE'))
    INTO vistas, ajenas
    FROM pg_class c
   WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r'
     AND c.relname IN ('need', 'challenge');
  IF vistas <> 2 THEN
    RAISE EXCEPTION '0084: faltan tablas: se esperaban need y challenge en public y hay %.', vistas;
  END IF;
  IF ajenas IS NOT NULL THEN
    RAISE EXCEPTION USING
      ERRCODE = 'insufficient_privilege',
      MESSAGE = format('0084: %s no es propietario de: %s.', current_user, ajenas),
      HINT    = 'Esta migración quita y repone el forzado de RLS: la aplica el propietario de las '
                'tablas o un superusuario, a mano y con su recibo (runbook de migraciones, §4.2).';
  END IF;
END
$propietario$;

LOCK TABLE need, challenge IN ACCESS EXCLUSIVE MODE;

ALTER TABLE need      NO FORCE ROW LEVEL SECURITY;
ALTER TABLE challenge NO FORCE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------------------
-- 1. Los datos, mirados de verdad. Sin el forzado el propietario ve la tabla
--    entera; con `row_security = off`, si no la viera esto sería un error.
-- ---------------------------------------------------------------------------
DO $datos$
DECLARE
  cuantas int;
  cuales  text;
BEGIN
  SELECT count(*),
         string_agg(format('desafío %s (organización %s) → necesidad %s', v.id, v.organization_id, v.need_id),
                    '; ' ORDER BY v.id) FILTER (WHERE v.n <= 20)
    INTO cuantas, cuales
    FROM (SELECT c.id, c.organization_id, c.need_id, row_number() OVER (ORDER BY c.id) AS n
            FROM challenge c
           WHERE c.need_id IS NOT NULL
             AND NOT EXISTS (SELECT 1 FROM need n
                              WHERE n.id = c.need_id AND n.organization_id = c.organization_id)) v;
  IF cuantas > 0 THEN
    RAISE EXCEPTION USING
      ERRCODE = 'foreign_key_violation',
      MESSAGE = format('0084: %s desafío(s) nombran una necesidad que no es de su organización.', cuantas),
      DETAIL  = cuales,
      HINT    = 'No se corrigen aquí: qué hacer con esas filas lo decide el dueño. La migración no aplica nada.';
  END IF;
END
$datos$;

-- ---------------------------------------------------------------------------
-- 2. La clave. Con las dos tablas sin forzar, la validación del motor es real.
-- ---------------------------------------------------------------------------
ALTER TABLE challenge DROP CONSTRAINT IF EXISTS challenge_need_misma_organizacion;
ALTER TABLE challenge ADD CONSTRAINT challenge_need_misma_organizacion
  FOREIGN KEY (need_id, organization_id) REFERENCES need (id, organization_id);

ALTER TABLE need      FORCE ROW LEVEL SECURITY;
ALTER TABLE challenge FORCE ROW LEVEL SECURITY;
-- De aquí al COMMIT nada lee filas de `need` ni de `challenge`: daría error por
-- el `row_security = off` de arriba, que es lo que se quiere.

-- ---------------------------------------------------------------------------
-- 3. `need_id` es del alta. Ata a todos los roles, también al propietario.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION challenge_need_id_inmutable() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION
    'El vínculo de un desafío con su necesidad de origen se fija al crearlo y no se cambia.'
    USING ERRCODE = 'check_violation',
          TABLE = TG_TABLE_NAME,
          CONSTRAINT = 'challenge_need_id_inmutable';
END
$$;

DROP TRIGGER IF EXISTS challenge_need_id_inmutable ON challenge;
CREATE TRIGGER challenge_need_id_inmutable
  BEFORE UPDATE ON challenge
  FOR EACH ROW
  WHEN (NEW.need_id IS DISTINCT FROM OLD.need_id)
  EXECUTE FUNCTION challenge_need_id_inmutable();

-- ---------------------------------------------------------------------------
-- 4. Postcondición. Sólo catálogo. `convalidated` no se usa como evidencia de
--    los datos: la evidencia es el recuento del paso 1 y la validación del 2.
-- ---------------------------------------------------------------------------
DO $post$
DECLARE
  sin_forzar text;
  clave      text;
  disparador record;
BEGIN
  SELECT string_agg(c.relname, ', ' ORDER BY c.relname) INTO sin_forzar
    FROM pg_class c
   WHERE c.relnamespace = 'public'::regnamespace AND c.relname IN ('need', 'challenge')
     AND NOT (c.relrowsecurity AND c.relforcerowsecurity);
  IF sin_forzar IS NOT NULL THEN
    RAISE EXCEPTION '0084: postcondición: quedaron sin RLS habilitada y forzada: %.', sin_forzar;
  END IF;

  SELECT pg_get_constraintdef(k.oid) INTO clave
    FROM pg_constraint k
   WHERE k.conrelid = 'public.challenge'::regclass AND k.conname = 'challenge_need_misma_organizacion';
  IF clave IS DISTINCT FROM 'FOREIGN KEY (need_id, organization_id) REFERENCES need(id, organization_id)' THEN
    RAISE EXCEPTION '0084: postcondición: la clave no es la esperada: %.', COALESCE(clave, '(no existe)');
  END IF;

  SELECT t.tgenabled, t.tgtype, p.proname INTO disparador
    FROM pg_trigger t JOIN pg_proc p ON p.oid = t.tgfoid
   WHERE t.tgrelid = 'public.challenge'::regclass AND t.tgname = 'challenge_need_id_inmutable'
     AND NOT t.tgisinternal;
  -- tgtype 19 = por fila (1) + BEFORE (2) + UPDATE (16).
  IF NOT FOUND OR disparador.tgenabled = 'D' OR disparador.tgtype <> 19
     OR disparador.proname <> 'challenge_need_id_inmutable' THEN
    RAISE EXCEPTION '0084: postcondición: el disparador challenge_need_id_inmutable no existe, está apagado o no es BEFORE UPDATE por fila.';
  END IF;
END
$post$;

COMMIT;
