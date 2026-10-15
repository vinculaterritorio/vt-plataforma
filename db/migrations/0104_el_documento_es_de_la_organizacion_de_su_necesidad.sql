-- =============================================================================
-- 0104 — el documento de una necesidad es de la organización de esa necesidad
-- (#335, etapa 2.2, SB-3).
--
-- Origen: diseño `docs/datos/MODELO_REAL_2026-10-03/DISENO_335_SEGUNDA_BARRERA.md`
-- §4.0 y §4.3 (borrador del ensayo `ensayo-335/ddl/0086_…`, renumerado: ese
-- número ya lo tenía otra migración) y acta del concilio del 15-10-2026
-- (`gobernanza/gates/CONCILIO_2026-10-15_ACTA_335.md`, I-20, I-25 y §2).
-- Requisitos: VT-SEC-TEN-001/004 (aislamiento entre organizaciones); GD-1a,
-- orden del dueño del 01-09 (`0007_file_asset.sql`: los documentos del proyecto
-- se adjuntan a la necesidad).
--
-- ─── QUÉ HABÍA ──────────────────────────────────────────────────────────────
-- `file_asset.need_id` es una clave foránea LLANA a `need (id)` (0007), y la
-- política `file_asset_tenant_isolation` sólo mira `organization_id`. La
-- integridad referencial no pasa por RLS. Medido en la suite
-- `db/tests/m03-el-documento-es-de-su-necesidad.sql` sobre las 89 migraciones
-- hasta la 0103, todo ACEPTADO:
--   · la empresa C cuelga un documento SUYO de la necesidad de A (F3.d);
--   · la universidad que LEE la necesidad convertida de una empresa de su región
--     (0083/0092/0093) sube un documento propio a ella (F3.e);
--   · el operador que la lee al revisar la admisibilidad, igual (F3.f);
--   · el propietario de las tablas, con inquilino, reapunta un documento a una
--     necesidad de otra organización (F3.k).
-- Un documento así queda «de la necesidad de A» en el listado de quien lo subió
-- y fuera del de la dueña: la necesidad tiene documentos que su organización no
-- ve, y la estructuración con IA de la dueña no los lee.
--
-- ─── QUÉ HACE, EN UNA TRANSACCIÓN ───────────────────────────────────────────
-- `file_asset (need_id, organization_id)` → `need (id, organization_id)`, sin
-- acción al borrar (I-20: ninguna cascada), sobre `need_id_org_unica` (0055).
-- Con `need_id` nulo la clave no se evalúa: los documentos de reunión,
-- proyecto, desafío, convenio y postulación no cambian. El CHECK
-- `file_asset_un_solo_dueno` (0016) no cambia. Sin disparador: `file_asset` es
-- de sólo alta para la aplicación (0007: SELECT e INSERT), así que la clave
-- basta; la clave ata además al propietario en un UPDATE.
--
-- ─── LAS FILAS QUE YA VIOLAN: SE NOMBRAN Y SE ABORTA (I-25) ─────────────────
-- `file_asset` es evidencia de sólo alta: si existe un documento cruzado, esta
-- migración NO lo corrige ni lo borra. Aborta y lo nombra; qué hacer con él lo
-- decide el dueño (pregunta 6 de §8). No se usa `NOT VALID` + `VALIDATE
-- CONSTRAINT`: hecho por `vt_migrator` bajo RLS forzada, la validación ve cero
-- filas y queda `convalidated` sin haber mirado nada (H-1, §6.2 del diseño,
-- V4/W1). La clave se añade validando, dentro de una ventana sin FORCE en la
-- que el propietario sí ve las dos tablas enteras, y antes se cuentan las
-- violadoras CON identificadores. El paso 0 en sólo lectura (D3 de §6.1) se
-- mide en producción ANTES de aplicar.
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
-- lee ni escribe necesidades ni documentos: va RETENIDA, en una ventana sin
-- tráfico y junto a la 0102 y la 0103 (`db/migrations/RETENIDAS.txt`).
--
-- ─── LO QUE NO SE HACE ──────────────────────────────────────────────────────
-- Ni SECURITY DEFINER, ni BYPASSRLS, ni `USING (true)`, ni GRANT, ni política,
-- ni disparador. Ninguna tabla nueva: la huella RLS no cambia. La clave llana
-- `file_asset_need_id_fkey` queda redundante; retirarla es posterior y aparte
-- (§7 del diseño).
--
-- ─── CÓMO SE REVIERTE (como dueño de las tablas; no se pierde ningún dato) ──
--   ALTER TABLE file_asset DROP CONSTRAINT IF EXISTS file_asset_need_misma_organizacion;
--
-- Idempotente: DROP CONSTRAINT IF EXISTS antes del alta.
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
     AND c.relname IN ('need', 'file_asset');
  IF vistas <> 2 THEN
    RAISE EXCEPTION '0104: faltan tablas: se esperaban need y file_asset en public y hay %.', vistas;
  END IF;
  IF ajenas IS NOT NULL THEN
    RAISE EXCEPTION USING
      ERRCODE = 'insufficient_privilege',
      MESSAGE = format('0104: %s no es propietario de: %s.', current_user, ajenas),
      HINT    = 'Esta migración quita y repone el forzado de RLS: la aplica el propietario de las '
                'tablas o un superusuario, a mano y con su recibo (runbook de migraciones, §4.2).';
  END IF;
  -- Sin la clave única (id, organization_id) de need no hay a qué apuntar.
  IF NOT EXISTS (SELECT 1 FROM pg_constraint k
                  WHERE k.conrelid = 'public.need'::regclass AND k.conname = 'need_id_org_unica'
                    AND k.contype = 'u') THEN
    RAISE EXCEPTION '0104: falta la clave única need_id_org_unica (0055) de need (id, organization_id).';
  END IF;
END
$propietario$;

LOCK TABLE need, file_asset IN ACCESS EXCLUSIVE MODE;

ALTER TABLE need       NO FORCE ROW LEVEL SECURITY;
ALTER TABLE file_asset NO FORCE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------------------
-- 1. Los datos, mirados de verdad. Sin el forzado el propietario ve las dos
--    tablas enteras; con `row_security = off`, si no las viera sería un error.
--    Sólo identificadores: `file_name` puede llevar datos personales (0007) y
--    no sale en el mensaje.
-- ---------------------------------------------------------------------------
DO $datos$
DECLARE
  cuantas int;
  cuales  text;
BEGIN
  SELECT count(*),
         string_agg(format('documento %s (organización %s) → necesidad %s', v.id, v.organization_id, v.need_id),
                    '; ' ORDER BY v.id) FILTER (WHERE v.n <= 20)
    INTO cuantas, cuales
    FROM (SELECT f.id, f.organization_id, f.need_id, row_number() OVER (ORDER BY f.id) AS n
            FROM file_asset f
           WHERE f.need_id IS NOT NULL
             AND NOT EXISTS (SELECT 1 FROM need n
                              WHERE n.id = f.need_id AND n.organization_id = f.organization_id)) v;
  IF cuantas > 0 THEN
    RAISE EXCEPTION USING
      ERRCODE = 'foreign_key_violation',
      MESSAGE = format('0104: %s documento(s) nombran una necesidad que no es de su organización.', cuantas),
      DETAIL  = cuales,
      HINT    = 'file_asset es evidencia de sólo alta: no se corrigen ni se borran aquí. Qué hacer con '
                'esas filas lo decide el dueño (I-25). La migración no aplica nada.';
  END IF;
  RAISE NOTICE '0104: % documento(s) de necesidad, ninguno sobre una necesidad de otra organización',
    (SELECT count(*) FROM file_asset WHERE need_id IS NOT NULL);
END
$datos$;

-- ---------------------------------------------------------------------------
-- 2. La clave. Con las dos tablas sin forzar, la validación del motor es real.
--    Validando, nunca NOT VALID (I-25).
-- ---------------------------------------------------------------------------
ALTER TABLE file_asset DROP CONSTRAINT IF EXISTS file_asset_need_misma_organizacion;
ALTER TABLE file_asset ADD CONSTRAINT file_asset_need_misma_organizacion
  FOREIGN KEY (need_id, organization_id) REFERENCES need (id, organization_id);

COMMENT ON CONSTRAINT file_asset_need_misma_organizacion ON file_asset IS
  'El documento de una necesidad es de la organización de esa necesidad: (need_id, organization_id) '
  'contra need (id, organization_id). Sin ella otra organización colgaba un documento suyo de una '
  'necesidad ajena que podía leer (0104, #335 SB-3; VT-SEC-TEN-001).';

ALTER TABLE need       FORCE ROW LEVEL SECURITY;
ALTER TABLE file_asset FORCE ROW LEVEL SECURITY;
-- De aquí al COMMIT nada lee filas de `need` ni de `file_asset`.

-- ---------------------------------------------------------------------------
-- 3. Postcondición. Sólo catálogo: las filas se contaron en el paso 1 y las
--    validó el motor en el 2.
-- ---------------------------------------------------------------------------
DO $post$
DECLARE
  sin_forzar text;
  n          int;
BEGIN
  SELECT string_agg(c.relname, ', ' ORDER BY c.relname) INTO sin_forzar
    FROM pg_class c
   WHERE c.relnamespace = 'public'::regnamespace AND c.relname IN ('need', 'file_asset')
     AND NOT (c.relrowsecurity AND c.relforcerowsecurity);
  IF sin_forzar IS NOT NULL THEN
    RAISE EXCEPTION '0104: postcondición: quedaron sin RLS habilitada y forzada: %.', sin_forzar;
  END IF;

  SELECT count(*) INTO n
    FROM pg_constraint k
   WHERE k.conrelid = 'public.file_asset'::regclass
     AND k.conname = 'file_asset_need_misma_organizacion'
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
    RAISE EXCEPTION '0104: postcondición: file_asset_need_misma_organizacion debería ser (need_id, organization_id) contra need (id, organization_id), sin acción al borrar.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint k
                  WHERE k.conrelid = 'public.file_asset'::regclass AND k.conname = 'file_asset_un_solo_dueno'
                    AND k.contype = 'c') THEN
    RAISE EXCEPTION '0104: postcondición: falta el CHECK file_asset_un_solo_dueno (0016).';
  END IF;
END
$post$;

COMMIT;
