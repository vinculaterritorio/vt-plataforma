-- =============================================================================
-- 0103 — una necesidad se convierte en UN desafío, una sola vez (#335, etapa
-- 2.2, SB-2).
--
-- Origen: criterio de S-007, «volver a convertir la misma need → 409
-- `VT_NEED_ALREADY_CONVERTED`» (`specs/001-vs01/spec.md:53`; contrato
-- `specs/001-vs01/contracts/openapi.yaml`, `convertNeedToChallenge`; origen
-- VT-M03-RF-002). Diseño `docs/datos/MODELO_REAL_2026-10-03/DISENO_335_SEGUNDA_BARRERA.md`
-- §4.2 y §4.6 (borrador `ensayo-335/ddl/0085_…`, renumerado).
--
-- ─── LA FORMA LA DECIDIÓ EL CONCILIO (I-23, 15-10-2026) ────────────────────
-- Índice único INCONDICIONAL sobre `challenge (need_id)`: no se reconvierte,
-- tampoco con el primer desafío cerrado. El borrador del ensayo era parcial
-- (sólo entre los no cerrados); el concilio lo reemplazó porque (a) el API no
-- tiene camino para reconvertir (`need.service.ts`, `convertirEnDesafio`);
-- (b) del incondicional al parcial siempre se puede pasar, y al revés falla en
-- cuanto exista una necesidad con dos desafíos; (c) con dos desafíos por
-- necesidad M-06 mezclaría en su mediana la primera conversión con la segunda.
-- Acta: `gobernanza/gates/CONCILIO_2026-10-15_ACTA_335.md`. Si el dueño
-- admite reconvertir, P-03 fija antes que M-06 mide la primera conversión, y
-- la reversa es `DROP INDEX` y crear el parcial de §4.2.
--
-- Los desafíos directos (`need_id` nulo, VT-M03-RF-003) no compiten: en un
-- índice único los nulos son distintos entre sí (`NULLS DISTINCT`, el valor
-- por omisión, comprobado en la postcondición).
--
-- Depende de la 0102: sin `need_id` inmutable, soltar el vínculo de un desafío
-- dejaba libre la necesidad para otro.
--
-- ─── POR QUÉ QUITA Y REPONE EL FORZADO DE `challenge` ──────────────────────
-- La construcción de un índice único recorre la tabla sin pasar por políticas:
-- con duplicados falla sola y no hay falso verde. Pero con la RLS forzada el
-- motor no dice cuál es la clave duplicada («Duplicate keys exist», medido en
-- el ensayo del 06-10): el recuento que NOMBRA las necesidades y sus desafíos
-- necesita ver las filas. Si hay alguna, aborta y no corrige (I-25): cuál se
-- conserva lo decide el dueño.
--
-- `LEARN-061 / #339`: `row_security = off` como cable trampa, bloqueo
-- exclusivo con `lock_timeout` de 10 s, postcondición sobre el catálogo.
-- RETENIDA como la 0102 (`db/migrations/RETENIDAS.txt`).
--
-- En el API, `convertirEnDesafio` traduce esta violación a 409
-- `VT_NEED_ALREADY_CONVERTED` (la carrera con un escritor que no toma el
-- candado de la fila de la necesidad).
--
-- Ni SECURITY DEFINER, ni BYPASSRLS, ni política, ni GRANT. El índice no único
-- de la 0002:78 queda redundante; retirarlo es posterior y aparte.
--
-- Cómo se revierte:  DROP INDEX IF EXISTS challenge_una_conversion_por_necesidad;
-- Idempotente: DROP INDEX IF EXISTS y CREATE, en la misma transacción.
-- =============================================================================

BEGIN;

SET LOCAL row_security = off;
SET LOCAL lock_timeout = '10s';

DO $propietario$
DECLARE
  propietario oid;
BEGIN
  SELECT c.relowner INTO propietario
    FROM pg_class c
   WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r' AND c.relname = 'challenge';
  IF propietario IS NULL THEN
    RAISE EXCEPTION '0103: no existe la tabla challenge en public.';
  END IF;
  IF NOT (pg_has_role(current_user, propietario, 'USAGE')
          OR (SELECT r.rolsuper FROM pg_roles r WHERE r.rolname = current_user)) THEN
    RAISE EXCEPTION USING
      ERRCODE = 'insufficient_privilege',
      MESSAGE = format('0103: %s no es propietario de challenge (de %I).', current_user, pg_get_userbyid(propietario)),
      HINT    = 'Esta migración quita y repone el forzado de RLS: la aplica el propietario de la '
                'tabla o un superusuario, a mano y con su recibo (runbook de migraciones, §4.2).';
  END IF;
END
$propietario$;

-- La 0102 tiene que estar: sin `need_id` inmutable este índice no impide nada.
DO $depende$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger t
                  WHERE t.tgrelid = 'public.challenge'::regclass
                    AND t.tgname = 'challenge_need_id_inmutable' AND NOT t.tgisinternal) THEN
    RAISE EXCEPTION '0103: falta la 0102 (disparador challenge_need_id_inmutable): sin need_id inmutable el índice no impone una conversión por necesidad.';
  END IF;
END
$depende$;

LOCK TABLE challenge IN ACCESS EXCLUSIVE MODE;

ALTER TABLE challenge NO FORCE ROW LEVEL SECURITY;

-- Las necesidades con más de un desafío, CERRADOS INCLUIDOS, con nombre.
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
                 string_agg(format('%s (%s)', c.id, c.status), ', ' ORDER BY c.created_at, c.id) AS desafios,
                 row_number() OVER (ORDER BY c.need_id) AS n
            FROM challenge c
           WHERE c.need_id IS NOT NULL
           GROUP BY c.need_id
          HAVING count(*) > 1) v;
  IF cuantas > 0 THEN
    RAISE EXCEPTION USING
      ERRCODE = 'unique_violation',
      MESSAGE = format('0103: %s necesidad(es) tienen más de un desafío.', cuantas),
      DETAIL  = cuales,
      HINT    = 'No se corrigen aquí: cuál se conserva lo decide el dueño (I-25). La migración no aplica nada.';
  END IF;
  RAISE NOTICE '0103: % desafío(s) con necesidad, ninguna necesidad con dos',
    (SELECT count(*) FROM challenge WHERE need_id IS NOT NULL);
END
$datos$;

DROP INDEX IF EXISTS challenge_una_conversion_por_necesidad;
CREATE UNIQUE INDEX challenge_una_conversion_por_necesidad ON challenge (need_id);

COMMENT ON INDEX challenge_una_conversion_por_necesidad IS
  'Una necesidad se convierte en un desafío, una sola vez (I-23, incondicional; 0103, #335 SB-2; '
  'VT-M03-RF-002). El API traduce la violación a 409 VT_NEED_ALREADY_CONVERTED.';

ALTER TABLE challenge FORCE ROW LEVEL SECURITY;

DO $post$
DECLARE
  i record;
BEGIN
  SELECT x.indisunique, x.indisvalid, x.indisready, x.indnullsnotdistinct, x.indpred,
         x.indnatts, pg_get_indexdef(x.indexrelid) AS definicion
    INTO i
    FROM pg_index x
   WHERE x.indrelid = 'public.challenge'::regclass
     AND x.indexrelid = to_regclass('public.challenge_una_conversion_por_necesidad');
  IF NOT FOUND OR NOT i.indisunique OR NOT i.indisvalid OR NOT i.indisready
     OR i.indnullsnotdistinct OR i.indpred IS NOT NULL OR i.indnatts <> 1
     OR i.definicion NOT LIKE '%USING btree (need_id)' THEN
    RAISE EXCEPTION '0103: postcondición: el índice no existe, no es único y válido, tiene predicado o no es sobre need_id: %.',
      COALESCE(i.definicion, '(no existe)');
  END IF;

  IF EXISTS (SELECT 1 FROM pg_class c
              WHERE c.relnamespace = 'public'::regnamespace AND c.relname = 'challenge'
                AND NOT (c.relrowsecurity AND c.relforcerowsecurity)) THEN
    RAISE EXCEPTION '0103: postcondición: challenge quedó sin la RLS habilitada y forzada.';
  END IF;
END
$post$;

COMMIT;
