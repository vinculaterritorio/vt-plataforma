-- =============================================================================
-- 0120 — una necesidad la registra una empresa O una organización territorial.
--        Canal territorial (#005, FR-006; extiende la 0085, ADR-042).
--
-- QUÉ HABÍA. `need_la_registra_una_empresa` (0085) exige kind = 'empresa' y
-- rechaza cualquier otro dueño. Con el quinto tipo (0118) abierto, el canal
-- necesita que una organización territorial también registre — si no, el
-- formulario del canal no tiene segunda barrera posible.
--
-- QUÉ HACE. Sustituye la FUNCIÓN del disparador (CREATE OR REPLACE, mismo
-- nombre de función y de disparador: seed-dev, `RESTRICCION_NECESIDAD_DE_EMPRESA`
-- en apps/api/src/common/rol-y-tipo.ts y dos suites SQL lo nombran, y el API
-- traduce el rechazo por ese nombre) por una que admite el alta cuando el dueño
-- es 'empresa' o 'territorial'. Lo demás no cambia: mira a la organización dueña
-- y no a la membresía (vale también para una membresía antigua que no encaja),
-- un UPDATE que no muda organization_id no se comprueba (las necesidades
-- anteriores a la 0085 que son de una universidad siguen pudiendo editarse),
-- SECURITY INVOKER con search_path fijo, y falla cerrado con ruido si la fila
-- de la organización no se ve (NULL). El RAISE actualiza su texto y su
-- CONSTRAINT queda con el mismo nombre, que es como el API lo traduce.
--
-- QUÉ NO HACE. No renombra nada. No toca `origin` ni las columnas del canal
-- (0119): el origen lo fija el servicio, no este disparador. No corrige filas.
--
-- Idempotente: CREATE OR REPLACE + DROP TRIGGER IF EXISTS. Ejecutar como
-- vt_migrator.
-- =============================================================================

BEGIN;

SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION vt_need_la_registra_una_empresa()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_kind text;
BEGIN
  -- Un UPDATE que no muda la necesidad de organización no se comprueba: las
  -- necesidades anteriores a la 0085 que son de una universidad o del Estado
  -- se siguen pudiendo editar, estructurar y convertir por su dueña.
  IF TG_OP = 'UPDATE' AND NEW.organization_id IS NOT DISTINCT FROM OLD.organization_id THEN
    RETURN NEW;
  END IF;

  SELECT o.kind INTO v_kind FROM public.organization o WHERE o.id = NEW.organization_id;

  IF v_kind IS DISTINCT FROM 'empresa' AND v_kind IS DISTINCT FROM 'territorial' THEN
    RAISE EXCEPTION
      'Una necesidad la registra una empresa o una organización territorial, y esta organización es de tipo %.',
      coalesce(v_kind, 'desconocido')
      USING ERRCODE = 'check_violation',
            CONSTRAINT = 'need_la_registra_una_empresa',
            TABLE = 'need',
            COLUMN = 'organization_id';
  END IF;

  RETURN NEW;
END
$$;

COMMENT ON FUNCTION vt_need_la_registra_una_empresa() IS
  'Disparador de need (0085; 0120 lo amplía, #005 FR-006): una necesidad sólo se inserta, o se muda, '
  'en una organización kind = empresa o kind = territorial. Segunda barrera de need.create (ADR-042): '
  'mira a la organización dueña, no a la membresía. No toca las necesidades anteriores a la 0085 '
  'que son de otra organización: un UPDATE que no muda organization_id no se comprueba.';

DROP TRIGGER IF EXISTS need_la_registra_una_empresa ON need;
CREATE TRIGGER need_la_registra_una_empresa
  BEFORE INSERT OR UPDATE OF organization_id ON need
  FOR EACH ROW EXECUTE FUNCTION vt_need_la_registra_una_empresa();

-- ------------------------------------------------------------ postcondición
DO $$
DECLARE
  n int;
BEGIN
  -- El disparador: por fila, BEFORE, encendido, sobre need, con su función,
  -- para INSERT y para UPDATE, y sólo el que nombra organization_id.
  SELECT count(*) INTO n
    FROM pg_trigger g
    JOIN pg_proc p ON p.oid = g.tgfoid
   WHERE g.tgrelid = 'public.need'::regclass
     AND g.tgname = 'need_la_registra_una_empresa'
     AND NOT g.tgisinternal
     AND g.tgenabled = 'O'
     AND p.proname = 'vt_need_la_registra_una_empresa'
     AND (g.tgtype & 1)  = 1
     AND (g.tgtype & 2)  = 2
     AND (g.tgtype & 4)  = 4
     AND (g.tgtype & 16) = 16
     AND array_length(g.tgattr::int2[], 1) = 1
     AND g.tgattr[0] = (SELECT attnum FROM pg_attribute
                         WHERE attrelid = 'public.need'::regclass
                           AND attname = 'organization_id');
  IF n <> 1 THEN
    RAISE EXCEPTION '0120: need_la_registra_una_empresa no quedó instalado y encendido (BEFORE INSERT OR UPDATE OF organization_id, por fila)';
  END IF;

  -- El comportamiento lo mide db/tests/registro-del-canal-en-need.sql; aquí
  -- sólo la instalación. El catálogo de roles y la RLS siguen intactos.
  SELECT count(*) INTO n FROM pg_constraint
   WHERE conrelid = 'public.membership'::regclass
     AND contype = 'c'
     AND conname IN ('membership_role_check', 'check_role_canonical');
  IF n <> 1 THEN
    RAISE EXCEPTION '0120: membership debería conservar sólo membership_role_check; hay %', n;
  END IF;
  IF NOT (SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid = 'public.need'::regclass) THEN
    RAISE EXCEPTION '0120: need no tiene ENABLE y FORCE ROW LEVEL SECURITY';
  END IF;
END
$$;

COMMIT;
