-- 0085_challenge_un_desafio_vivo_por_necesidad.sql
-- BORRADOR DEL ENSAYO (#335, etapa 2.1). No está sellado ni vive en db/migrations.
--
-- Qué hace: índice único PARCIAL sobre `challenge (need_id)` entre los desafíos
-- que nombran una necesidad y NO están cerrados. A lo sumo un desafío vivo por
-- necesidad, lo tome o no el candado del servicio.
--
-- FORMA PROVISIONAL, pendiente de la pregunta 4 de §8 del diseño (reconversión).
-- El índice deja fuera los cerrados para no contestarla: la 0036 dice que «lo
-- que haya que retomar se registra como un desafío nuevo». El API sigue
-- respondiendo 409 a la segunda conversión, porque la necesidad queda
-- `converted` y eso lo comprueba el servicio.
--   Reversa, si el dueño decide que NO hay reconversión: reemplazar por el
--   índice incondicional (`WHERE need_id IS NOT NULL`). Si para entonces hay dos
--   desafíos de una misma necesidad, la creación del índice falla con ruido.
--
-- Depende de la 0084: sin `need_id` inmutable, soltar el vínculo de un desafío
-- deja libre la necesidad para otro y el índice no impide nada.
--
-- Por qué quita y repone el forzado de RLS de `challenge` (LEARN-061): la
-- construcción de un índice único recorre la tabla sin pasar por políticas, así
-- que con duplicados falla sola y NO hay falso verde. Pero con la RLS forzada el
-- motor no dice cuál es la clave duplicada («Duplicate keys exist», medido): el
-- recuento que NOMBRA las necesidades y sus desafíos necesita ver las filas.
-- Bloqueo exclusivo, `row_security = off` como cable trampa y postcondición.
--
-- Idempotente: DROP INDEX IF EXISTS y CREATE, en la misma transacción.
--
-- Cómo se revierte:  DROP INDEX IF EXISTS challenge_un_desafio_vivo_por_necesidad;

BEGIN;

SET LOCAL row_security = off;
SET LOCAL lock_timeout = '10s';

DO $propietario$
DECLARE
  propietario name;
BEGIN
  SELECT pg_get_userbyid(c.relowner) INTO propietario
    FROM pg_class c
   WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r' AND c.relname = 'challenge';
  IF propietario IS NULL THEN
    RAISE EXCEPTION '0085: no existe la tabla challenge en public.';
  END IF;
  IF NOT pg_has_role(current_user, propietario, 'USAGE') THEN
    RAISE EXCEPTION USING
      ERRCODE = 'insufficient_privilege',
      MESSAGE = format('0085: %s no es propietario de challenge (de %I).', current_user, propietario),
      HINT    = 'Esta migración quita y repone el forzado de RLS: la aplica el propietario de la '
                'tabla o un superusuario, a mano y con su recibo (runbook de migraciones, §4.2).';
  END IF;
END
$propietario$;

LOCK TABLE challenge IN ACCESS EXCLUSIVE MODE;

ALTER TABLE challenge NO FORCE ROW LEVEL SECURITY;

-- Las necesidades con más de un desafío vivo, con nombre.
DO $datos$
DECLARE
  cuantas int;
  cuales  text;
BEGIN
  SELECT count(*),
         string_agg(format('necesidad %s → desafíos %s', v.need_id, v.desafios), '; ' ORDER BY v.need_id)
           FILTER (WHERE v.n <= 20)
    INTO cuantas, cuales
    FROM (SELECT c.need_id,
                 string_agg(c.id::text, ', ' ORDER BY c.created_at, c.id) AS desafios,
                 row_number() OVER (ORDER BY c.need_id) AS n
            FROM challenge c
           WHERE c.need_id IS NOT NULL AND c.status <> 'closed'
           GROUP BY c.need_id
          HAVING count(*) > 1) v;
  IF cuantas > 0 THEN
    RAISE EXCEPTION USING
      ERRCODE = 'unique_violation',
      MESSAGE = format('0085: %s necesidad(es) tienen más de un desafío sin cerrar.', cuantas),
      DETAIL  = cuales,
      HINT    = 'No se corrigen aquí: cuál se conserva lo decide el dueño. La migración no aplica nada.';
  END IF;
END
$datos$;

DROP INDEX IF EXISTS challenge_un_desafio_vivo_por_necesidad;
CREATE UNIQUE INDEX challenge_un_desafio_vivo_por_necesidad
  ON challenge (need_id)
  WHERE need_id IS NOT NULL AND status <> 'closed';

ALTER TABLE challenge FORCE ROW LEVEL SECURITY;

DO $post$
DECLARE
  i record;
BEGIN
  SELECT x.indisunique, x.indisvalid, x.indisready,
         pg_get_expr(x.indpred, x.indrelid) AS predicado,
         pg_get_indexdef(x.indexrelid)      AS definicion
    INTO i
    FROM pg_index x
   WHERE x.indrelid = 'public.challenge'::regclass
     AND x.indexrelid = to_regclass('public.challenge_un_desafio_vivo_por_necesidad');
  IF NOT FOUND OR NOT i.indisunique OR NOT i.indisvalid OR NOT i.indisready
     OR i.predicado IS DISTINCT FROM '((need_id IS NOT NULL) AND (status <> ''closed''::text))'
     OR i.definicion NOT LIKE '%USING btree (need_id) WHERE%' THEN
    RAISE EXCEPTION '0085: postcondición: el índice no existe, no es único y válido o no tiene la forma esperada: %.',
      COALESCE(i.definicion, '(no existe)');
  END IF;

  IF EXISTS (SELECT 1 FROM pg_class c
              WHERE c.relnamespace = 'public'::regnamespace AND c.relname = 'challenge'
                AND NOT (c.relrowsecurity AND c.relforcerowsecurity)) THEN
    RAISE EXCEPTION '0085: postcondición: challenge quedó sin la RLS habilitada y forzada.';
  END IF;
END
$post$;

COMMIT;
