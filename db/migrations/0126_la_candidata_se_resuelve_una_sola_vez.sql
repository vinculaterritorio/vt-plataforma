-- =============================================================================
-- 0126 — la candidata se resuelve una sola vez y la fila del lote no se
--        reescribe. Canal territorial (#005, US3, T024; FR-008, Q3=A;
--        specs/005-canal-territorial/contracts/candidatas.md).
--
-- QUÉ ES. La segunda barrera del acto de resolver una candidata a fusionar
-- (ADR-042). La PRIMERA es la RLS que la 0125 ya puso en canal_carga_fila:
-- la política FOR ALL `canal_carga_fila_vive_con_su_lote` sólo deja leer y
-- escribir a la organización con mandato, con el alcance `canal_validacion`
-- declarado en la transacción —sin uno u otro, cero filas (0124). Eso ya
-- cubre quién resuelve. Lo que la política no puede mirar es QUÉ se mueve:
-- una política no distingue columnas, y el rol de la aplicación tiene UPDATE
-- sobre la tabla. Ese hueco lo cierra este disparador:
--
--   1. La fila del lote es el registro de lo que se cargó: carga_id,
--      numero_fila, columnas (la fila cruda), resultado, motivo, need_id y
--      candidata_de NO se reescriben en un UPDATE. Sólo pueden moverse
--      resolucion, resuelta_por y resuelta_en — el acto de decidir.
--   2. La resolución se decide UNA SOLA VEZ: de 'pendiente' a 'fusionada' o
--      'descartada', nada de volver atrás ni de re-resolver (la carrera la
--      convierte el servicio en 409; esto impone la regla en la base, igual
--      que need_quien_valida_solo_decide para la validación).
--   3. Quien resuelve queda a nombre de la sesión: resuelta_por, cuando se
--      fija, tiene que ser la identidad de la sesión (vt_current_identity).
--      Y una resolución sin firma no vale: al moverse resolucion, resuelta_por
--      y resuelta_en tienen que venir puestas.
--
-- QUÉ NO ES. No decide quién ve ni quién escribe: eso sigue siendo la RLS de
-- la 0125 y la capacidad de la 0124 (el API declara el alcance, la base
-- comprueba el mandato). No toca `fusionar` en `need`: fusionar NO copia ni
-- borra nada — la candidata queda vinculada a candidata_de, que ya existía;
-- enriquecer el borrador es asunto del camino ordinario de edición. No crea
-- índices: la lectura de pendientes filtra por (resultado, resolucion) sobre
-- una tabla de un lote, y en el piloto los lotes son pequeños; si el volumen
-- llega, el índice es lo de menos y se mide entonces.
--
-- Idempotente: CREATE OR REPLACE + DROP TRIGGER IF EXISTS. Ejecutar como
-- vt_migrator.
-- =============================================================================

BEGIN;

SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION canal_carga_fila_solo_se_resuelve() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  -- La fila del lote es el registro de lo que se cargó: no se reescribe. Sólo
  -- se resuelve — y resolver toca resolucion, resuelta_por y resuelta_en.
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.carga_id IS DISTINCT FROM OLD.carga_id
     OR NEW.numero_fila IS DISTINCT FROM OLD.numero_fila
     OR NEW.columnas IS DISTINCT FROM OLD.columnas
     OR NEW.resultado IS DISTINCT FROM OLD.resultado
     OR NEW.motivo IS DISTINCT FROM OLD.motivo
     OR NEW.need_id IS DISTINCT FROM OLD.need_id
     OR NEW.candidata_de IS DISTINCT FROM OLD.candidata_de THEN
    RAISE EXCEPTION
      'La fila del lote es el registro de lo que se cargó: sólo se resuelve, no se reescribe.'
      USING ERRCODE = 'raise_exception';
  END IF;

  -- Una candidata se decide una sola vez: de pendiente a fusionada o
  -- descartada. No hay transición de retorno ni segunda vuelta.
  IF NEW.resolucion IS DISTINCT FROM OLD.resolucion
     AND (OLD.resolucion <> 'pendiente' OR NEW.resolucion NOT IN ('fusionada', 'descartada')) THEN
    RAISE EXCEPTION
      'Una candidata se resuelve una sola vez: fusionar la vincula, descartar la cierra; no hay vuelta atrás.'
      USING ERRCODE = 'raise_exception';
  END IF;

  -- Quien decide queda a nombre de la sesión, y una resolución sin firma no
  -- vale: mover la resolucion exige resuelta_por y resuelta_en puestos.
  IF NEW.resuelta_por IS NOT NULL AND NEW.resuelta_por IS DISTINCT FROM vt_current_identity() THEN
    RAISE EXCEPTION
      'La resolución queda a nombre de quien decide: la identidad de la sesión, no otra.'
      USING ERRCODE = 'raise_exception';
  END IF;
  IF NEW.resolucion IN ('fusionada', 'descartada')
     AND (NEW.resuelta_por IS NULL OR NEW.resuelta_en IS NULL) THEN
    RAISE EXCEPTION
      'Una resolución sin firma no vale: resuelta_por y resuelta_en van con la decisión.'
      USING ERRCODE = 'raise_exception';
  END IF;

  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION canal_carga_fila_solo_se_resuelve() IS
  '#005 (0126): segunda barrera del acto de resolver una candidata del canal (ADR-042). '
  'La fila del lote no se reescribe (sólo se resuelve); la resolución se decide una sola vez '
  '(pendiente → fusionada/descartada); quien resuelve queda a nombre de la sesión. Quién puede '
  'escribir lo sigue decidiendo la RLS de la 0125 con la capacidad de la 0124.';

DROP TRIGGER IF EXISTS canal_carga_fila_solo_se_resuelve ON canal_carga_fila;
CREATE TRIGGER canal_carga_fila_solo_se_resuelve
  BEFORE UPDATE ON canal_carga_fila
  FOR EACH ROW
  EXECUTE FUNCTION canal_carga_fila_solo_se_resuelve();

-- ------------------------------------------------------------ postcondición
DO $$
DECLARE
  n int;
BEGIN
  SELECT count(*) INTO n
    FROM pg_proc p JOIN pg_namespace ns ON ns.oid = p.pronamespace
   WHERE ns.nspname = 'public' AND p.proname = 'canal_carga_fila_solo_se_resuelve';
  IF n <> 1 THEN
    RAISE EXCEPTION '0126: falta la función canal_carga_fila_solo_se_resuelve';
  END IF;

  SELECT count(*) INTO n
    FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
   WHERE c.relname = 'canal_carga_fila'
     AND t.tgname = 'canal_carga_fila_solo_se_resuelve'
     AND NOT t.tgisinternal
     AND t.tgenabled = 'O';
  IF n <> 1 THEN
    RAISE EXCEPTION '0126: el disparador canal_carga_fila_solo_se_resuelve no existe o está apagado';
  END IF;

  -- La RLS de las tablas del lote sigue habilitada y forzada (0125).
  IF NOT (SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid = 'public.canal_carga_fila'::regclass) THEN
    RAISE EXCEPTION '0126: canal_carga_fila quedó sin RLS habilitada y forzada';
  END IF;
END
$$;

COMMIT;
