-- aplazada_field_origin_clave_real_A_cascada.sql
-- PROPUESTA APLAZADA, VARIANTE A (#335). NO entra en la etapa 2.2: depende de la
-- pregunta 1 de §8 del diseño (retención de la historia), que es del dueño.
-- No está sellada, no tiene número asignado y no vive en db/migrations.
--
-- Qué haría: una clave foránea de verdad para `field_origin` cuando el sujeto es
-- una necesidad, sin tocar el API ni la clave primaria:
--   · columna generada `need_id` = `subject_id` si `subject_type = 'need'`, nula
--     en otro caso (`STORED`: una clave foránea no admite columna virtual);
--   · clave `field_origin (need_id)` → `need (id)`, simple. No lleva la
--     organización: la compuesta rechazaría la fila que el disparador de la 0087
--     sigue aceptando bajo el alcance de revisión (pendiente de P-32). De que la
--     organización coincida se sigue ocupando ese disparador;
--   · índice parcial sobre `need_id`, para que borrar una necesidad no recorra
--     la tabla.
--
-- VARIANTE A: `ON DELETE CASCADE`. Borrar una necesidad se lleva sus orígenes de
-- campo. Contesta la pregunta 1 para esta tabla con «se eliminan con ella».
-- La variante B (sin acción) es el fichero hermano.
--
-- La forma es la de la 0084 (LEARN-061): forzado quitado dentro de la
-- transacción y bajo bloqueo, `row_security = off`, recuento previo con
-- identificadores y postcondición que aborta.
--
-- Donde haya orígenes de campo huérfanos (los hay en la base local de
-- desarrollo), ABORTA y los cuenta. No los borra.
--
-- Cómo se revierte:
--   ALTER TABLE field_origin DROP CONSTRAINT IF EXISTS field_origin_need_existe;
--   DROP INDEX IF EXISTS field_origin_need_idx;
--   ALTER TABLE field_origin DROP COLUMN IF EXISTS need_id;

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
     AND c.relname IN ('need', 'field_origin');
  IF vistas <> 2 THEN
    RAISE EXCEPTION 'field_origin (clave real): faltan tablas: se esperaban need y field_origin y hay %.', vistas;
  END IF;
  IF ajenas IS NOT NULL THEN
    RAISE EXCEPTION USING
      ERRCODE = 'insufficient_privilege',
      MESSAGE = format('field_origin (clave real): %s no es propietario de: %s.', current_user, ajenas),
      HINT    = 'La aplica el propietario de las tablas o un superusuario, a mano y con su recibo.';
  END IF;
END
$propietario$;

LOCK TABLE need, field_origin IN ACCESS EXCLUSIVE MODE;

ALTER TABLE need         NO FORCE ROW LEVEL SECURITY;
ALTER TABLE field_origin NO FORCE ROW LEVEL SECURITY;

DO $datos$
DECLARE
  cuantas int;
  cuales  text;
BEGIN
  SELECT count(*),
         string_agg(format('(organización %s, necesidad %s, campo %s)', v.organization_id, v.subject_id, v.field),
                    '; ' ORDER BY v.subject_id, v.field) FILTER (WHERE v.n <= 20)
    INTO cuantas, cuales
    FROM (SELECT o.organization_id, o.subject_id, o.field,
                 row_number() OVER (ORDER BY o.subject_id, o.field) AS n
            FROM field_origin o
           WHERE o.subject_type = 'need'
             AND NOT EXISTS (SELECT 1 FROM need n WHERE n.id = o.subject_id)) v;
  IF cuantas > 0 THEN
    RAISE EXCEPTION USING
      ERRCODE = 'foreign_key_violation',
      MESSAGE = format('field_origin (clave real): %s origen(es) de campo nombran una necesidad que no existe.', cuantas),
      DETAIL  = 'Las primeras: ' || cuales,
      HINT    = 'No se borran aquí. La migración no aplica nada.';
  END IF;
END
$datos$;

ALTER TABLE field_origin
  ADD COLUMN IF NOT EXISTS need_id uuid
  GENERATED ALWAYS AS (CASE WHEN subject_type = 'need' THEN subject_id END) STORED;

ALTER TABLE field_origin DROP CONSTRAINT IF EXISTS field_origin_need_existe;
ALTER TABLE field_origin ADD CONSTRAINT field_origin_need_existe
  FOREIGN KEY (need_id) REFERENCES need (id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS field_origin_need_idx
  ON field_origin (need_id) WHERE need_id IS NOT NULL;

ALTER TABLE need         FORCE ROW LEVEL SECURITY;
ALTER TABLE field_origin FORCE ROW LEVEL SECURITY;

DO $post$
DECLARE
  sin_forzar text;
  clave      text;
  generada   text;
BEGIN
  SELECT string_agg(c.relname, ', ' ORDER BY c.relname) INTO sin_forzar
    FROM pg_class c
   WHERE c.relnamespace = 'public'::regnamespace AND c.relname IN ('need', 'field_origin')
     AND NOT (c.relrowsecurity AND c.relforcerowsecurity);
  IF sin_forzar IS NOT NULL THEN
    RAISE EXCEPTION 'field_origin (clave real): postcondición: quedaron sin RLS habilitada y forzada: %.', sin_forzar;
  END IF;

  SELECT a.attgenerated::text INTO generada
    FROM pg_attribute a
   WHERE a.attrelid = 'public.field_origin'::regclass AND a.attname = 'need_id' AND NOT a.attisdropped;
  IF generada IS DISTINCT FROM 's' THEN
    RAISE EXCEPTION 'field_origin (clave real): postcondición: need_id no existe o no es una columna generada almacenada.';
  END IF;

  SELECT pg_get_constraintdef(k.oid) INTO clave
    FROM pg_constraint k
   WHERE k.conrelid = 'public.field_origin'::regclass AND k.conname = 'field_origin_need_existe';
  IF clave IS DISTINCT FROM 'FOREIGN KEY (need_id) REFERENCES need(id) ON DELETE CASCADE' THEN
    RAISE EXCEPTION 'field_origin (clave real): postcondición: la clave no es la esperada: %.', COALESCE(clave, '(no existe)');
  END IF;

  IF to_regclass('public.field_origin_need_idx') IS NULL THEN
    RAISE EXCEPTION 'field_origin (clave real): postcondición: falta el índice field_origin_need_idx.';
  END IF;
END
$post$;

COMMIT;
