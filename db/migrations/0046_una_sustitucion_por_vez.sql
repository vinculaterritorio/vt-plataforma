-- =============================================================================
-- 0046 — Un puesto se traspasa una vez POR VEZ, no una vez en la vida.
--
-- CORRECCIÓN de la migración 0039, encontrada por una revisión adversarial el
-- 07-09-2026.
--
-- ------------------------------------------------------- LA PREMISA QUE ERA FALSA
--
-- La 0039 puso `UNIQUE (outgoing_membership_id)` con este comentario al lado:
--
--     «Un puesto se traspasa UNA vez. La siguiente sustitución es la de la
--      membresía del sucesor, que es otra fila.»
--
-- Esa premisa no se sostiene contra el código que escribe la tabla.
-- `substitution.service.ts` busca la membresía del sucesor por identidad,
-- organización y rol **sin filtrar por estado**, y si ya existe la REACTIVA en
-- vez de insertar una fila nueva. Lo mismo hace `memberships/:id/reactivate`.
-- Así que la misma fila de `membership` vuelve a ser un puesto ocupado con el
-- mismo `id`, y ese `id` ya está gastado como `outgoing_membership_id`.
--
-- Reproducido, tres llamadas por la API y las tres permitidas:
--
--     POST /memberships/A/actions/replace    (A -> B)   200
--     POST /memberships/A/actions/reactivate            200   <- reactiva LA MISMA fila A
--     POST /memberships/A/actions/replace    (A -> C)   500   «Error interno del servidor»
--
-- Quien vuelve a un puesto del que ya salió **no se puede volver a sustituir
-- nunca**: no hay DELETE sobre `membership_substitution` y la fila de
-- `membership` se reutiliza siempre. Y el operador ve un 500 en un requisito P0
-- (VT-M01-RF-009) en vez de un mensaje, meses después de la primera sustitución,
-- cuando ya nadie relaciona una cosa con la otra.
--
-- ----------------------------------------------------------- LO QUE SÍ HAY QUE IMPEDIR
--
-- Lo que la 0039 quería —y sigue haciendo falta— es que no haya DOS traspasos
-- vivos del mismo puesto a la vez: dos sucesores para una misma salida. Eso no
-- es «una fila por saliente para siempre», es «una fila por saliente MIENTRAS
-- dure». El índice parcial de abajo dice exactamente eso.
--
-- Y «mientras dure» se lee del estado de la membresía saliente: una sustitución
-- se considera cerrada cuando su saliente vuelve a estar activa, porque volver
-- es precisamente deshacer el traspaso.
--
-- ------------------------------------------------------------------- POR QUÉ NO CASCADA
--
-- No se borra ninguna fila de historial. `membership_substitution` es evidencia:
-- que un puesto se traspasara en marzo sigue siendo cierto en septiembre aunque
-- la persona haya vuelto. Lo que cambia es que ya no estorba.
--
-- Ejecutar como vt_migrator.
-- =============================================================================

BEGIN;

ALTER TABLE membership_substitution
  DROP CONSTRAINT IF EXISTS sustitucion_una_por_saliente;

/**
 * Una sustitución VIVA por puesto saliente.
 *
 * El índice es parcial y mira el estado de la membresía saliente a través de una
 * columna materializada: un índice no puede consultar otra tabla, así que la
 * condición vive en una columna que el trigger de abajo mantiene.
 */
ALTER TABLE membership_substitution
  ADD COLUMN IF NOT EXISTS vigente boolean NOT NULL DEFAULT true;

COMMENT ON COLUMN membership_substitution.vigente IS
  'Si el traspaso sigue en pie. Deja de estarlo cuando la membresía saliente '
  'vuelve a activarse, porque volver es deshacer el traspaso. Lo mantiene el '
  'trigger membership_reactivada_cierra_sustitucion; no se escribe a mano.';

CREATE UNIQUE INDEX IF NOT EXISTS sustitucion_una_viva_por_saliente
  ON membership_substitution (outgoing_membership_id) WHERE vigente;

-- ---------------------------------------------------------------- el trigger
--
-- Vive en `membership` y no en `membership_substitution`: el hecho que cierra un
-- traspaso es que la persona VUELVA, y eso ocurre al escribir la membresía. Si
-- estuviera del otro lado habría que acordarse de llamarlo, y acordarse es
-- exactamente lo que un motor evita.
/*
 * SECURITY DEFINER, y no es un adorno.
 *
 * Un trigger corre con los permisos de quien hace el UPDATE, así que para que
 * pudiera tocar `membership_substitution` habría que darle UPDATE a
 * vt_app_runtime sobre esa tabla. Y eso rompería un control que ya existe y que
 * la suite prueba: «reescribir el motivo después debe fallar, no hay GRANT
 * UPDATE, una sustitución ocurrió y no se edita». Medido al escribir esta
 * migración: con el GRANT puesto, ese bloque dejaba de fallar.
 *
 * Con SECURITY DEFINER la función corre como vt_migrator —dueño de la tabla— y
 * la aplicación sigue sin poder editar una sustitución por su cuenta. El
 * `search_path` va fijado porque una función definer sin él es la receta
 * clásica para que alguien la secuestre con un esquema propio.
 */
CREATE OR REPLACE FUNCTION membership_reactivada_cierra_sustitucion()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $fn$
BEGIN
  IF NEW.status = 'active' AND OLD.status <> 'active' THEN
    UPDATE membership_substitution
       SET vigente = false
     WHERE outgoing_membership_id = NEW.id AND vigente;
  END IF;
  RETURN NEW;
END;
$fn$;

DROP TRIGGER IF EXISTS membership_vuelve_y_cierra_traspaso ON membership;
CREATE TRIGGER membership_vuelve_y_cierra_traspaso
  AFTER UPDATE ON membership
  FOR EACH ROW EXECUTE FUNCTION membership_reactivada_cierra_sustitucion();

-- Y NO se concede UPDATE a la aplicación: lo hace la función definer. Se revoca
-- explícitamente por si alguna vez se concedió.
REVOKE UPDATE ON membership_substitution FROM vt_app_runtime;

-- --------------------------------------------------------- coherencia de lo viejo
--
-- Las filas que ya existían nacen vigentes por el DEFAULT, que es correcto salvo
-- que su saliente ya esté activa: eso significa que la persona volvió antes de
-- que existiera esta columna. Se cierran aquí, organización por organización,
-- porque `membership` no lleva RLS pero `membership_substitution` sí.
UPDATE membership_substitution s
   SET vigente = false
  FROM membership m
 WHERE m.id = s.outgoing_membership_id
   AND m.status = 'active'
   AND s.vigente;

COMMIT;
