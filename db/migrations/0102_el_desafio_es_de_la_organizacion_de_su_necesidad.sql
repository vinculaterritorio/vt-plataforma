-- =============================================================================
-- 0102 — el desafío nacido de una necesidad es de la organización de esa
-- necesidad, y su `need_id` se fija al crearlo (#335, etapa 2.2, SB-1).
--
-- Origen: diseño `docs/datos/MODELO_REAL_2026-10-03/DISENO_335_SEGUNDA_BARRERA.md`
-- §4.0 y §4.1 (borrador del ensayo `ensayo-335/ddl/0084_…`, renumerado: ese
-- número ya lo tenía otra migración) y acta del concilio del 15-10-2026
-- (`gobernanza/gates/CONCILIO_2026-10-15_ACTA_335.md`, I-25 y §2).
-- Requisitos: VT-M03-RF-002 (la conversión conserva la necesidad y el vínculo),
-- VT-SEC-TEN-001/004 (aislamiento entre organizaciones).
--
-- ─── QUÉ HABÍA ──────────────────────────────────────────────────────────────
-- `challenge.need_id` es una clave foránea LLANA a `need (id)` (0002:47), y la
-- integridad referencial no pasa por RLS. Medido en el ensayo y otra vez en la
-- suite `db/tests/m03-el-desafio-es-de-su-necesidad.sql` sobre las 87
-- migraciones hasta la 0101:
--   · una empresa C cuelga un desafío SUYO de la necesidad de A (F1.o);
--   · la universidad que LEE la necesidad convertida de una empresa de su región
--     (0092/0093) crea un desafío propio sobre ella (F1.q);
--   · la dueña reapunta un desafío ENVIADO a un borrador suyo, y quien revisa la
--     admisibilidad lee ese borrador, porque la lectura de la 0081/0082 sigue a
--     `challenge.need_id` (F1.h, F1.i);
--   · soltar el vínculo o colgar un desafío directo de una necesidad (F1.k, F1.m).
--
-- ─── QUÉ HACE, EN UNA TRANSACCIÓN ───────────────────────────────────────────
--   1. `challenge (need_id, organization_id)` → `need (id, organization_id)`,
--      sin acción al borrar, sobre `need_id_org_unica` (0055). Con `need_id`
--      nulo la clave no se evalúa: el desafío directo (VT-M03-RF-003) no cambia.
--   2. `challenge.need_id` no cambia después del alta, ni de nulo a un valor
--      (condición 2 de §13.5: sin esto, la 0103 no puede llamarse «una
--      conversión por necesidad»). El disparador ata a TODOS los roles, también
--      al propietario: corregir un vínculo exige apagarlo, que es un acto
--      deliberado con su recibo. Lleva SQLSTATE de CHECK (23514) y nombre de
--      restricción `challenge_need_id_inmutable`.
--
-- ─── LAS FILAS QUE YA VIOLAN: SE NOMBRAN Y SE ABORTA (I-25) ─────────────────
-- No se corrige, no se retira y NO se usa `NOT VALID` + `VALIDATE CONSTRAINT`:
-- hecho por `vt_migrator` bajo RLS forzada, la validación ve cero filas y queda
-- `convalidated` sin haber mirado nada (H-1, §6.2 del diseño, W1). La clave se
-- añade validando, dentro de una ventana sin FORCE en la que el propietario sí
-- ve la tabla entera, y antes se cuentan las violadoras CON identificadores.
-- Qué se hace con cada una lo decide el dueño (pregunta 6 de §8). El paso 0 en
-- sólo lectura se mide en producción ANTES de aplicar (acta, I-25).
--
-- ─── LEARN-061 / #339 ───────────────────────────────────────────────────────
--   · `SET LOCAL row_security = off`: una lectura que la RLS filtraría da ERROR
--     en vez de cero filas (el cable trampa);
--   · bloqueo ACCESS EXCLUSIVE de las dos tablas ANTES de mover nada, con
--     `lock_timeout` de 10 s: si alguien las tiene ocupadas, aborta entera;
--   · `NO FORCE` en las dos, recuento, la clave, y `FORCE` otra vez;
--   · postcondición sobre el catálogo que aborta. `convalidated` no se usa como
--     evidencia: la evidencia es el recuento y la validación real del motor.
-- Ninguna otra sesión ve las tablas sin forzar: el cambio de catálogo no está
-- confirmado y el bloqueo exclusivo dura hasta el COMMIT. Mientras corre, NADIE
-- lee ni escribe necesidades ni desafíos: va RETENIDA, en una ventana sin
-- tráfico (`db/migrations/RETENIDAS.txt`).
--
-- ─── LO QUE NO SE HACE ──────────────────────────────────────────────────────
-- Ni SECURITY DEFINER, ni BYPASSRLS, ni `USING (true)`, ni GRANT, ni política.
-- Ninguna tabla nueva: la huella RLS no cambia. La clave llana
-- `challenge_need_id_fkey` y el índice no único de `challenge (need_id)`
-- (0002:78) quedan redundantes; retirarlos es posterior y aparte (§7).
--
-- ─── CÓMO SE REVIERTE (como dueño de las tablas; no se pierde ningún dato) ──
--   DROP TRIGGER IF EXISTS challenge_need_id_inmutable ON challenge;
--   DROP FUNCTION IF EXISTS challenge_need_id_inmutable();
--   ALTER TABLE challenge DROP CONSTRAINT IF EXISTS challenge_need_misma_organizacion;
--
-- Idempotente: DROP … IF EXISTS antes de cada alta; CREATE OR REPLACE.
-- =============================================================================

BEGIN;

SET LOCAL row_security = off;
SET LOCAL lock_timeout = '10s';

-- ---------------------------------------------------------------------------
-- 0. Quien aplica tiene que poder actuar como propietario de las dos tablas.
--    Dicho aquí, con nombre, y no con el error del primer ALTER TABLE (N-2).
-- ---------------------------------------------------------------------------
DO $propietario$
DECLARE
  ajenas text;
  vistas int;
BEGIN
  SELECT count(*),
         string_agg(format('%I (de %I)', c.relname, pg_get_userbyid(c.relowner)), ', ' ORDER BY c.relname)
           FILTER (WHERE NOT (pg_has_role(current_user, c.relowner, 'USAGE')
                              OR (SELECT r.rolsuper FROM pg_roles r WHERE r.rolname = current_user)))
    INTO vistas, ajenas
    FROM pg_class c
   WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r'
     AND c.relname IN ('need', 'challenge');
  IF vistas <> 2 THEN
    RAISE EXCEPTION '0102: faltan tablas: se esperaban need y challenge en public y hay %.', vistas;
  END IF;
  IF ajenas IS NOT NULL THEN
    RAISE EXCEPTION USING
      ERRCODE = 'insufficient_privilege',
      MESSAGE = format('0102: %s no es propietario de: %s.', current_user, ajenas),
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
      MESSAGE = format('0102: %s desafío(s) nombran una necesidad que no es de su organización.', cuantas),
      DETAIL  = cuales,
      HINT    = 'No se corrigen aquí: qué hacer con esas filas lo decide el dueño (I-25). La migración no aplica nada.';
  END IF;
  RAISE NOTICE '0102: % desafío(s) con necesidad, ninguno sobre una necesidad de otra organización',
    (SELECT count(*) FROM challenge WHERE need_id IS NOT NULL);
END
$datos$;

-- ---------------------------------------------------------------------------
-- 2. La clave. Con las dos tablas sin forzar, la validación del motor es real.
--    Validando, nunca NOT VALID (I-25).
-- ---------------------------------------------------------------------------
ALTER TABLE challenge DROP CONSTRAINT IF EXISTS challenge_need_misma_organizacion;
ALTER TABLE challenge ADD CONSTRAINT challenge_need_misma_organizacion
  FOREIGN KEY (need_id, organization_id) REFERENCES need (id, organization_id);

COMMENT ON CONSTRAINT challenge_need_misma_organizacion ON challenge IS
  'El desafío nacido de una necesidad es de la organización de esa necesidad: (need_id, organization_id) '
  'contra need (id, organization_id). Sin ella otra organización colgaba un desafío suyo de una necesidad '
  'ajena (0102, #335 SB-1; VT-M03-RF-002).';

ALTER TABLE need      FORCE ROW LEVEL SECURITY;
ALTER TABLE challenge FORCE ROW LEVEL SECURITY;
-- De aquí al COMMIT nada lee filas de `need` ni de `challenge`.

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

COMMENT ON FUNCTION challenge_need_id_inmutable() IS
  'Rechaza todo cambio de challenge.need_id tras el alta, también de nulo a un valor (0102, #335 SB-1): '
  'sin esto un desafío enviado se reapuntaba a un borrador y quien revisa la admisibilidad lo leía.';

DROP TRIGGER IF EXISTS challenge_need_id_inmutable ON challenge;
CREATE TRIGGER challenge_need_id_inmutable
  BEFORE UPDATE ON challenge
  FOR EACH ROW
  WHEN (NEW.need_id IS DISTINCT FROM OLD.need_id)
  EXECUTE FUNCTION challenge_need_id_inmutable();

-- ---------------------------------------------------------------------------
-- 4. Postcondición. Sólo catálogo: las filas se contaron en el paso 1 y las
--    validó el motor en el 2.
-- ---------------------------------------------------------------------------
DO $post$
DECLARE
  sin_forzar text;
  n          int;
  disparador record;
BEGIN
  SELECT string_agg(c.relname, ', ' ORDER BY c.relname) INTO sin_forzar
    FROM pg_class c
   WHERE c.relnamespace = 'public'::regnamespace AND c.relname IN ('need', 'challenge')
     AND NOT (c.relrowsecurity AND c.relforcerowsecurity);
  IF sin_forzar IS NOT NULL THEN
    RAISE EXCEPTION '0102: postcondición: quedaron sin RLS habilitada y forzada: %.', sin_forzar;
  END IF;

  SELECT count(*) INTO n
    FROM pg_constraint k
   WHERE k.conrelid = 'public.challenge'::regclass
     AND k.conname = 'challenge_need_misma_organizacion'
     AND k.contype = 'f'
     AND k.confrelid = 'public.need'::regclass
     AND k.confdeltype = 'a'
     AND (SELECT array_agg(a.attname::text ORDER BY u.ord)
            FROM unnest(k.conkey) WITH ORDINALITY AS u(attnum, ord)
            JOIN pg_attribute a ON a.attrelid = k.conrelid AND a.attnum = u.attnum)
         = ARRAY['need_id', 'organization_id']
     AND (SELECT array_agg(a.attname::text ORDER BY u.ord)
            FROM unnest(k.confkey) WITH ORDINALITY AS u(attnum, ord)
            JOIN pg_attribute a ON a.attrelid = k.confrelid AND a.attnum = u.attnum)
         = ARRAY['id', 'organization_id'];
  IF n <> 1 THEN
    RAISE EXCEPTION '0102: postcondición: challenge_need_misma_organizacion debería ser (need_id, organization_id) contra need (id, organization_id), sin acción al borrar.';
  END IF;

  SELECT t.tgenabled, t.tgtype, p.proname INTO disparador
    FROM pg_trigger t JOIN pg_proc p ON p.oid = t.tgfoid
   WHERE t.tgrelid = 'public.challenge'::regclass AND t.tgname = 'challenge_need_id_inmutable'
     AND NOT t.tgisinternal;
  -- tgtype 19 = por fila (1) + BEFORE (2) + UPDATE (16).
  IF NOT FOUND OR disparador.tgenabled = 'D' OR disparador.tgtype <> 19
     OR disparador.proname <> 'challenge_need_id_inmutable' THEN
    RAISE EXCEPTION '0102: postcondición: el disparador challenge_need_id_inmutable no existe, está apagado o no es BEFORE UPDATE por fila.';
  END IF;
END
$post$;

COMMIT;
