-- =============================================================================
-- 0038 — Unidades organizacionales jerárquicas.
--
-- VT-M01-RF-002, P0. Estaba en el backlog congelado desde el principio y no
-- existía: `organization` no tiene columna de padre y no había tabla de unidad.
-- La auditoría F3 ya lo tenía anotado como F3-07 —«el primer cliente
-- multi-unidad no entra en alcance»— y `role_grant.scope_type` admite 'unit'
-- desde 0005, esperando esto.
--
-- ------------------------------------------------------- LA ACEPTACIÓN, ENTERA
--
-- VT-US-0013 pide cinco cosas. Las cinco se imponen aquí, en el motor, y no en
-- un servicio: un servicio se esquiva llamando a otro, y la base es el único
-- sitio por el que pasa todo.
--
--   1. «una unidad pertenece siempre a una organización»
--      -> organization_id NOT NULL + RLS + la FK compuesta del padre.
--   2. «admite anidamiento con profundidad controlada»
--      -> columna `depth`, calculada por trigger, con CHECK 1..5.
--   3. «no se permite un ciclo en la jerarquía»
--      -> la jerarquía NO SE MUEVE: cambiar `parent_id` está prohibido por
--         trigger. Sin movimiento no hay ciclo posible, y no depende de que
--         nadie conceda un UPDATE de más.
--   4. «al desactivar una unidad se indica qué ocurre con sus dependientes»
--      -> no se desactiva una unidad que tiene hijas activas, y el error las
--         NOMBRA. Ver «LA CUARTA» abajo.
--   5. «la estructura resultante es visible para quien tiene ámbito organizacional»
--      -> política de RLS `organization_id = vt_current_org()`, como el resto.
--
-- ------------------------------------------------------------------ LA TERCERA
--
-- Prohibir el movimiento parece más restrictivo de lo que pide el requisito, y
-- lo es a propósito. La alternativa —permitir mover y comprobar ciclos con un
-- recorrido recursivo— tiene un segundo problema que no se ve al escribirla:
-- mover una rama cambia la profundidad de TODA su descendencia, así que el
-- CHECK de la regla 2 habría que reevaluarlo en cada nodo de abajo, en un
-- trigger AFTER que recorre el subárbol. Dos reglas enredadas en un sitio donde
-- equivocarse deja la jerarquía rota en silencio.
--
-- Reorganizar —mover un departamento de una facultad a otra— es OTRO acto, con
-- su propio rastro y su propio requisito. Cuando aparezca, se abre con su
-- migración y su historial, no colándose por un UPDATE.
--
-- ------------------------------------------------------------------- LA CUARTA
--
-- «Se indica qué ocurre con sus dependientes» admite dos lecturas: desactivar en
-- cascada, o no dejar desactivar mientras haya hijas activas. Se eligió la
-- segunda. La cascada apaga trabajo ajeno con un clic y sin que nadie lo lea:
-- quien desactiva una facultad no está diciendo nada sobre sus veinte
-- laboratorios, y el requisito pide justamente que se diga. Así la consecuencia
-- se hace explícita —el error lista las hijas que estorban— y la decisión de
-- apagarlas la toma una persona, una por una, de abajo arriba.
--
-- ------------------------------------------------------------- LA PROFUNDIDAD
--
-- Cinco niveles. `data/ARQUITECTURA_ESCALABILIDAD.md` §B-03 describe el caso
-- real como facultad -> departamento -> laboratorio, que son tres; cinco deja
-- dos de holgura sin volver el árbol inmanejable. Es un número puesto a mano, y
-- como todos los de este repositorio, subirlo es una decisión que se escribe:
-- se cambia el CHECK en una migración nueva, con el motivo dentro.
--
-- Ejecutar como vt_migrator.
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS unit (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organization(id),

  -- NULL = raíz de la organización. Una organización puede tener varias.
  parent_id       uuid,

  name            text NOT NULL,

  -- La calcula el trigger de abajo a partir del padre. No la escribe el cliente:
  -- una profundidad que llega en el cuerpo es una profundidad que se puede mentir.
  depth           integer NOT NULL DEFAULT 1,

  status          text NOT NULL DEFAULT 'active'
                  CHECK (status IN ('active', 'inactive')),

  created_by      uuid REFERENCES vt_identity(id),
  created_at      timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT unit_nombre_no_vacio CHECK (length(btrim(name)) > 0),

  -- Regla 2. Cinco niveles; ver «LA PROFUNDIDAD» arriba.
  CONSTRAINT unit_profundidad_controlada CHECK (depth BETWEEN 1 AND 5),

  -- Una raíz está en el nivel 1 y sólo una raíz lo está. Sin esto, `depth`
  -- podría quedar coherente consigo misma y mentir sobre el árbol.
  CONSTRAINT unit_raiz_es_nivel_uno CHECK ((parent_id IS NULL) = (depth = 1)),

  -- Nadie es su propio padre. La FK de abajo ya lo impediría al insertar
  -- —el padre tiene que existir antes—, pero escribirlo lo deja dicho.
  CONSTRAINT unit_no_es_su_propio_padre CHECK (parent_id IS DISTINCT FROM id),

  -- Necesaria para la FK compuesta: es lo que permite exigir que el padre esté
  -- en LA MISMA organización, y no sólo que exista.
  CONSTRAINT unit_id_por_organizacion UNIQUE (id, organization_id)
);

-- Regla 1, la mitad que RLS no cubre. Sin la organización dentro de la FK, una
-- unidad podría colgar de otra de un tenant distinto: RLS oculta la fila, pero
-- la clave foránea la habría aceptado, y el árbol quedaría cruzado por debajo.
ALTER TABLE unit DROP CONSTRAINT IF EXISTS unit_padre_de_la_misma_organizacion;
ALTER TABLE unit ADD  CONSTRAINT unit_padre_de_la_misma_organizacion
  FOREIGN KEY (parent_id, organization_id)
  REFERENCES unit (id, organization_id);

CREATE INDEX IF NOT EXISTS unit_padre_idx ON unit (parent_id);
CREATE INDEX IF NOT EXISTS unit_organizacion_idx ON unit (organization_id) WHERE status = 'active';

-- Un nombre no se repite entre hermanas. Dos «Laboratorio» colgando de la misma
-- facultad no son dos unidades: son una escrita dos veces.
CREATE UNIQUE INDEX IF NOT EXISTS unit_nombre_unico_entre_hermanas
  ON unit (organization_id,
           COALESCE(parent_id, '00000000-0000-0000-0000-000000000000'::uuid),
           lower(btrim(name)));

ALTER TABLE unit ENABLE ROW LEVEL SECURITY;
ALTER TABLE unit FORCE  ROW LEVEL SECURITY;

DROP POLICY IF EXISTS unit_tenant_isolation ON unit;
CREATE POLICY unit_tenant_isolation ON unit
  USING      (organization_id = vt_current_org())
  WITH CHECK (organization_id = vt_current_org());

-- ------------------------------------------------------------------- Regla 2
-- La profundidad la pone el motor. El cliente manda padre y nombre.
CREATE OR REPLACE FUNCTION unit_calcula_profundidad()
RETURNS trigger
LANGUAGE plpgsql
AS $fn$
DECLARE
  profundidad_del_padre integer;
BEGIN
  IF NEW.parent_id IS NULL THEN
    NEW.depth := 1;
    RETURN NEW;
  END IF;

  SELECT depth INTO profundidad_del_padre FROM unit WHERE id = NEW.parent_id;

  IF profundidad_del_padre IS NULL THEN
    -- Con FORCE RLS, una fila de otra organización no se ve y esto es lo que
    -- pasa. Decirlo así evita que parezca un fallo de la base.
    RAISE EXCEPTION 'La unidad padre no existe en esta organización'
      USING ERRCODE = 'foreign_key_violation';
  END IF;

  NEW.depth := profundidad_del_padre + 1;
  RETURN NEW;
END;
$fn$;

DROP TRIGGER IF EXISTS unit_profundidad ON unit;
CREATE TRIGGER unit_profundidad
  BEFORE INSERT ON unit
  FOR EACH ROW EXECUTE FUNCTION unit_calcula_profundidad();

-- ------------------------------------------------------------------- Regla 3
-- La jerarquía no se mueve; ver «LA TERCERA». Sin movimiento no hay ciclo, y no
-- depende de qué UPDATE se conceda mañana.
CREATE OR REPLACE FUNCTION unit_jerarquia_no_se_mueve()
RETURNS trigger
LANGUAGE plpgsql
AS $fn$
BEGIN
  IF NEW.parent_id IS DISTINCT FROM OLD.parent_id THEN
    RAISE EXCEPTION 'La jerarquía no se mueve: crea la unidad donde va, o reorganiza con su propio acto'
      USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.organization_id IS DISTINCT FROM OLD.organization_id THEN
    RAISE EXCEPTION 'Una unidad no cambia de organización'
      USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.depth IS DISTINCT FROM OLD.depth THEN
    RAISE EXCEPTION 'La profundidad la calcula el motor, no se escribe'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$fn$;

DROP TRIGGER IF EXISTS unit_no_se_mueve ON unit;
CREATE TRIGGER unit_no_se_mueve
  BEFORE UPDATE ON unit
  FOR EACH ROW EXECUTE FUNCTION unit_jerarquia_no_se_mueve();

-- ------------------------------------------------------------------- Regla 4
-- Desactivar dice qué pasa con las dependientes: no pasa nada, porque no se
-- puede mientras haya hijas activas, y el error las nombra.
CREATE OR REPLACE FUNCTION unit_desactivar_dice_de_las_hijas()
RETURNS trigger
LANGUAGE plpgsql
AS $fn$
DECLARE
  hijas text;
BEGIN
  IF NOT (OLD.status = 'active' AND NEW.status = 'inactive') THEN
    RETURN NEW;
  END IF;

  SELECT string_agg(name, ', ' ORDER BY name) INTO hijas
    FROM unit WHERE parent_id = NEW.id AND status = 'active';

  IF hijas IS NOT NULL THEN
    RAISE EXCEPTION 'No se desactiva mientras cuelguen unidades activas: %', hijas
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$fn$;

DROP TRIGGER IF EXISTS unit_desactivar_mira_las_hijas ON unit;
CREATE TRIGGER unit_desactivar_mira_las_hijas
  BEFORE UPDATE ON unit
  FOR EACH ROW EXECUTE FUNCTION unit_desactivar_dice_de_las_hijas();

-- Sin DELETE: una unidad que existió no se borra, se desactiva. Borrarla dejaría
-- las concesiones de `role_grant` con scope_type='unit' apuntando al vacío.
--
-- Es el patrón de todo el repositorio, y es VT-DAT-004, «preservar historia y
-- utilizar eliminación lógica cuando la trazabilidad lo exija»: `audit_event` es
-- append-only sin DELETE, una sesión se revoca y no se borra —es evidencia—, una
-- membresía pasa a `revoked`, un activo de conocimiento se retira con
-- `retired_at`, y una sustitución de puesto no admite ni UPDATE ni DELETE.
GRANT SELECT, INSERT, UPDATE ON unit TO vt_app_runtime;

COMMIT;
