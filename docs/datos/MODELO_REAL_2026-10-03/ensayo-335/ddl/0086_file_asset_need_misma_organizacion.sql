-- 0086_file_asset_need_misma_organizacion.sql
-- BORRADOR DEL ENSAYO (#335, etapa 2.1). No está sellado ni vive en db/migrations.
--
-- Qué hace: `file_asset (need_id, organization_id)` → `need (id, organization_id)`.
-- El documento de una necesidad es de la organización de esa necesidad. Sin
-- acción al borrar. Con `need_id` nulo no se evalúa: los documentos de reunión,
-- proyecto, desafío, convenio y postulación no cambian.
--
-- La forma es la de la 0084 y por el mismo motivo (LEARN-061): RLS forzada en
-- las dos tablas, así que la clave se valida con el forzado quitado dentro de
-- la transacción, bajo bloqueo exclusivo, con `row_security = off` como cable
-- trampa, recuento previo con identificadores y postcondición que aborta.
--
-- `file_asset` es evidencia de sólo alta: si el recuento encuentra un documento
-- cruzado, la migración NO lo corrige ni lo borra. Aborta y lo nombra; qué hacer
-- con él es del dueño (pregunta 6 de §8 del diseño).
--
-- Idempotente: DROP CONSTRAINT IF EXISTS antes del alta.
--
-- Cómo se revierte:
--   ALTER TABLE file_asset DROP CONSTRAINT IF EXISTS file_asset_need_misma_organizacion;

BEGIN;

SET LOCAL row_security = off;
SET LOCAL lock_timeout = '10s';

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
     AND c.relname IN ('need', 'file_asset');
  IF vistas <> 2 THEN
    RAISE EXCEPTION '0086: faltan tablas: se esperaban need y file_asset en public y hay %.', vistas;
  END IF;
  IF ajenas IS NOT NULL THEN
    RAISE EXCEPTION USING
      ERRCODE = 'insufficient_privilege',
      MESSAGE = format('0086: %s no es propietario de: %s.', current_user, ajenas),
      HINT    = 'Esta migración quita y repone el forzado de RLS: la aplica el propietario de las '
                'tablas o un superusuario, a mano y con su recibo (runbook de migraciones, §4.2).';
  END IF;
END
$propietario$;

LOCK TABLE need, file_asset IN ACCESS EXCLUSIVE MODE;

ALTER TABLE need       NO FORCE ROW LEVEL SECURITY;
ALTER TABLE file_asset NO FORCE ROW LEVEL SECURITY;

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
      MESSAGE = format('0086: %s documento(s) nombran una necesidad que no es de su organización.', cuantas),
      DETAIL  = cuales,
      HINT    = 'file_asset es evidencia de sólo alta: no se corrigen aquí. Lo decide el dueño. '
                'La migración no aplica nada.';
  END IF;
END
$datos$;

ALTER TABLE file_asset DROP CONSTRAINT IF EXISTS file_asset_need_misma_organizacion;
ALTER TABLE file_asset ADD CONSTRAINT file_asset_need_misma_organizacion
  FOREIGN KEY (need_id, organization_id) REFERENCES need (id, organization_id);

ALTER TABLE need       FORCE ROW LEVEL SECURITY;
ALTER TABLE file_asset FORCE ROW LEVEL SECURITY;

DO $post$
DECLARE
  sin_forzar text;
  clave      text;
BEGIN
  SELECT string_agg(c.relname, ', ' ORDER BY c.relname) INTO sin_forzar
    FROM pg_class c
   WHERE c.relnamespace = 'public'::regnamespace AND c.relname IN ('need', 'file_asset')
     AND NOT (c.relrowsecurity AND c.relforcerowsecurity);
  IF sin_forzar IS NOT NULL THEN
    RAISE EXCEPTION '0086: postcondición: quedaron sin RLS habilitada y forzada: %.', sin_forzar;
  END IF;

  SELECT pg_get_constraintdef(k.oid) INTO clave
    FROM pg_constraint k
   WHERE k.conrelid = 'public.file_asset'::regclass AND k.conname = 'file_asset_need_misma_organizacion';
  IF clave IS DISTINCT FROM 'FOREIGN KEY (need_id, organization_id) REFERENCES need(id, organization_id)' THEN
    RAISE EXCEPTION '0086: postcondición: la clave no es la esperada: %.', COALESCE(clave, '(no existe)');
  END IF;
END
$post$;

COMMIT;
