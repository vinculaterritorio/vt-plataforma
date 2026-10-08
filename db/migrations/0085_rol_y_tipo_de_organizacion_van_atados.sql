-- =============================================================================
-- 0085 — rol y tipo de organización van atados; una necesidad la registra una
--        empresa (#333, decisión interina I-4 del 07-10-2026).
--
-- QUÉ HABÍA. Quién registra una necesidad se decidía sólo por el ROL de la
-- membresía (`need.create` → `representante_empresarial`). Ni el API ni la base
-- miraban `organization.kind`, y `membership` aceptaba cualquiera de los tres
-- roles en cualquier tipo de organización. Medido el 07-10-2026, membresías
-- ACTIVAS por tipo y rol:
--   · `vt` local:           universidad / representante_empresarial = 1
--   · copia de producción   universidad / representante_empresarial = 1
--     del 01-10-2026:       estado      / gestor_institucional      = 1
-- Con esa membresía una universidad veía «Registrar necesidad» y el API le
-- aceptaba el alta. En la copia de producción hay 8 necesidades cuya dueña no
-- es una empresa (6 de universidad, 2 de estado).
--
-- LA REGLA (I-4, por orden del dueño; I-3 para `estado`):
--   empresa → representante_empresarial · universidad → gestor_institucional ·
--   operador y estado → gestor_regional.
-- El catálogo sigue en tres roles.
--
-- QUÉ HACE.
--   1. `vt_rol_que_corresponde_al_tipo(kind)`: la tabla de arriba, en UN sitio.
--   2. Disparador en `membership`: una membresía NUEVA, un cambio de rol o de
--      organización, y devolverle la vigencia a una que no la tenía
--      (reactivarla, alargarla o adelantar su inicio) exigen que el rol sea el
--      del tipo de su organización.
--   3. Disparador en `need`: una necesidad sólo se INSERTA (o se muda) en una
--      organización `kind = 'empresa'`. Es la segunda barrera de `need.create`
--      (ADR-042): vale también para una membresía antigua que no encaja, porque
--      no mira la membresía sino a la organización dueña.
--   4. Retira `check_role_canonical` (0063), que duplica letra por letra a
--      `membership_role_check` (0004). Decisión D-7. Sólo si el otro sigue ahí.
--   5. Disparador en `organization`: el TIPO de una organización no cambia
--      mientras tenga membresías sin revocar o necesidades. Sin él la regla se
--      rodeaba por el otro lado: pasar una universidad a empresa devolvía el
--      alta de necesidades a su membresía antigua de representante empresarial,
--      y pasar una empresa a universidad dejaba a todos sus miembros fuera de
--      regla sin que nadie los hubiera tocado (hallazgo de QA, 07-10-2026).
--
-- QUÉ NO HACE, Y ES A PROPÓSITO. No corrige, no revoca y no borra ninguna fila.
-- Las membresías y las necesidades que hoy no encajan se quedan como están:
--   · siguen leyéndose, y una membresía fuera de regla sigue pudiendo
--     REVOCARSE, acortarse y recordar su último contexto (ninguna de esas
--     escrituras pasa por la comprobación);
--   · lo que no se puede es darles más vida ni crear otra igual.
-- Se LISTAN con `docs/operaciones/consulta-membresias-fuera-de-regla.sql`, y
-- qué se hace con ellas lo decide una persona. Por eso son disparadores y no
-- un CHECK ni una clave: un CHECK se valida contra toda la tabla y abortaría
-- en cualquier base con historia.
--
-- POR QUÉ DISPARADOR Y NO POLÍTICA. La regla es de integridad del dato, no de
-- quién lo ve: tiene que valer igual para el rol de la aplicación, para el
-- dueño de las tablas y para un superusuario que siembre a mano. Una política
-- de RLS no alcanza a quien la salta.
--
-- LAS FUNCIONES SON `SECURITY INVOKER` (el valor por defecto). Leen
-- `organization`, que no lleva RLS y que el rol de la aplicación ya puede leer
-- (0003). Si un día `organization` lleva RLS y la fila deja de verse, `kind`
-- sale NULL y los dos disparadores RECHAZAN: fallan cerrados, con ruido. Los
-- nombres van con esquema y `search_path` fijo para que una tabla temporal
-- llamada `organization` no pueda responder por la de verdad.
--
-- Como corren con el rol de quien escribe, ese rol tiene que poder EJECUTAR la
-- función de la regla: se le concede `EXECUTE` a `vt_app_runtime` por su nombre
-- y la postcondición lo comprueba. Hoy lo tendría igual por PUBLIC; el día que
-- alguien retire ese valor por defecto, sin la concesión explícita toda alta de
-- membresía fallaría con «permission denied for function».
--
-- EL DISPARADOR DE `organization` LEE DOS TABLAS CON RLS FORZADA (`membership`
-- y `need`). Sin inquilino, o con el de otra organización, vería 0 filas y
-- dejaría pasar el cambio en silencio; y `SECURITY DEFINER` no lo arregla,
-- porque el dueño (`vt_migrator`) no es superusuario y FORCE lo alcanza igual.
-- Por eso cuenta CON el inquilino de la organización que cambia —lo fija para
-- sus dos consultas y repone el que había, dentro de la misma transacción—. No
-- da a nadie nada que no tuviera: quien escribe ya puede fijar ese valor. Lo que
-- sí supone es que la lectura por inquilino siga abierta en las dos tablas; lo
-- mide `db/tests/rol-y-tipo-de-organizacion.sql` (333-24 a 333-28), sin
-- inquilino y con el de otra organización.
--
-- LEARN-061 / #339. Esta migración no lee ni toca filas de ninguna tabla: crea
-- funciones y disparadores, retira una restricción y su postcondición lee el
-- catálogo. No añade ni valida claves, y no hace UPDATE, DELETE ni
-- INSERT … SELECT. Por eso no lleva `SET LOCAL row_security = off`.
-- `CREATE TRIGGER` y `DROP CONSTRAINT` exigen ser dueño de la tabla: si quien
-- migra no lo es, la sentencia aborta y la transacción entera se deshace.
--
-- VUELTA ATRÁS (como dueño de las tablas, en una transacción):
--   DROP TRIGGER membership_rol_corresponde_al_tipo ON membership;
--   DROP TRIGGER need_la_registra_una_empresa ON need;
--   DROP TRIGGER organization_tipo_no_cambia_con_historia ON organization;
--   DROP FUNCTION vt_membership_rol_corresponde_al_tipo();
--   DROP FUNCTION vt_need_la_registra_una_empresa();
--   DROP FUNCTION vt_organization_tipo_no_cambia_con_historia();
--   DROP FUNCTION vt_rol_que_corresponde_al_tipo(text);
-- No hay datos que deshacer. `check_role_canonical` no hace falta reponerlo.
--
-- Idempotente: CREATE OR REPLACE, DROP TRIGGER IF EXISTS antes de cada CREATE,
-- DROP CONSTRAINT IF EXISTS.
-- =============================================================================

BEGIN;

-- CREATE TRIGGER toma SHARE ROW EXCLUSIVE y DROP CONSTRAINT, ACCESS EXCLUSIVE.
-- Si alguien tiene la tabla ocupada, se falla pronto en vez de encolar a toda
-- la aplicación detrás.
SET LOCAL lock_timeout = '5s';

-- ---------------------------------------------------------------- la regla
CREATE OR REPLACE FUNCTION vt_rol_que_corresponde_al_tipo(p_kind text)
RETURNS text
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
AS $$
  SELECT CASE p_kind
           WHEN 'empresa'     THEN 'representante_empresarial'
           WHEN 'universidad' THEN 'gestor_institucional'
           WHEN 'operador'    THEN 'gestor_regional'
           WHEN 'estado'      THEN 'gestor_regional'
         END
$$;

COMMENT ON FUNCTION vt_rol_que_corresponde_al_tipo(text) IS
  'El único rol de membresía que se da en cada tipo de organización (#333, interina I-4 e I-3): '
  'empresa → representante_empresarial; universidad → gestor_institucional; operador y estado → '
  'gestor_regional. NULL para un tipo desconocido, que no autoriza ningún rol. Su espejo en el '
  'código es ROL_POR_TIPO_DE_ORGANIZACION (@vt/contracts).';

-- El disparador de membership la llama con el rol de quien escribe.
GRANT EXECUTE ON FUNCTION vt_rol_que_corresponde_al_tipo(text) TO vt_app_runtime;

-- ------------------------------------------------------------- membership
CREATE OR REPLACE FUNCTION vt_membership_rol_corresponde_al_tipo()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_kind     text;
  v_esperado text;
BEGIN
  -- En un UPDATE sólo se comprueba lo que DA autoridad: cambiar el rol, la
  -- organización o la PERSONA (dársela a otra identidad es darle a alguien una
  -- membresía nueva con otro nombre), o devolverle la vigencia a una membresía
  -- que no la tenía (reactivarla, alargarla o adelantar su inicio). Revocar,
  -- acortar y anotar el último contexto usado pasan siempre: una membresía que
  -- no encaja tiene que poder retirarse, y su dueña tiene que poder seguir
  -- entrando.
  IF TG_OP = 'UPDATE'
     AND NEW.role IS NOT DISTINCT FROM OLD.role
     AND NEW.organization_id IS NOT DISTINCT FROM OLD.organization_id
     AND NEW.vt_identity_id IS NOT DISTINCT FROM OLD.vt_identity_id
     AND NOT (
           NEW.status = 'active'
           AND (
                 OLD.status IS DISTINCT FROM 'active'
              OR NEW.valid_from < OLD.valid_from
              OR (OLD.valid_until IS NOT NULL
                  AND (NEW.valid_until IS NULL OR NEW.valid_until > OLD.valid_until))
               )
         )
  THEN
    RETURN NEW;
  END IF;

  SELECT o.kind INTO v_kind FROM public.organization o WHERE o.id = NEW.organization_id;
  v_esperado := public.vt_rol_que_corresponde_al_tipo(v_kind);

  -- Tipo desconocido o fila que no se ve: NULL, y se rechaza. Falla cerrado.
  IF v_esperado IS NULL OR NEW.role IS DISTINCT FROM v_esperado THEN
    RAISE EXCEPTION
      'El rol % no corresponde a una organización de tipo %: ahí el rol es %.',
      NEW.role, coalesce(v_kind, 'desconocido'), coalesce(v_esperado, 'ninguno')
      USING ERRCODE = 'check_violation',
            CONSTRAINT = 'membership_rol_corresponde_al_tipo',
            TABLE = 'membership',
            COLUMN = 'role';
  END IF;

  RETURN NEW;
END
$$;

COMMENT ON FUNCTION vt_membership_rol_corresponde_al_tipo() IS
  'Disparador de membership (#333, I-4): el rol de una membresía nueva, de un cambio de rol, de '
  'organización o de persona, y de una que recupera vigencia, tiene que ser vt_rol_que_corresponde_al_tipo() '
  'del tipo de su organización. No comprueba revocar, acortar ni el último contexto usado: las '
  'filas anteriores a la 0085 que no encajan no se corrigen ni se bloquean para retirarse.';

DROP TRIGGER IF EXISTS membership_rol_corresponde_al_tipo ON membership;
CREATE TRIGGER membership_rol_corresponde_al_tipo
  BEFORE INSERT OR UPDATE ON membership
  FOR EACH ROW EXECUTE FUNCTION vt_membership_rol_corresponde_al_tipo();

-- -------------------------------------------------------------------- need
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

  IF v_kind IS DISTINCT FROM 'empresa' THEN
    RAISE EXCEPTION
      'Una necesidad la registra una empresa, y esta organización es de tipo %.',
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
  'Disparador de need (#333, I-4): una necesidad sólo se inserta, o se muda, en una organización '
  'kind = empresa. Segunda barrera de need.create (ADR-042): mira a la organización dueña, no a la '
  'membresía, así que vale también para una membresía antigua que no encaja. No toca las '
  'necesidades anteriores a la 0085.';

DROP TRIGGER IF EXISTS need_la_registra_una_empresa ON need;
CREATE TRIGGER need_la_registra_una_empresa
  BEFORE INSERT OR UPDATE OF organization_id ON need
  FOR EACH ROW EXECUTE FUNCTION vt_need_la_registra_una_empresa();

-- ------------------------------------------------------------ organization
CREATE OR REPLACE FUNCTION vt_organization_tipo_no_cambia_con_historia()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_inquilino_previo text := current_setting('vt.organization_id', true);
  v_membresias       bigint;
  v_necesidades      bigint;
BEGIN
  IF NEW.kind IS NOT DISTINCT FROM OLD.kind THEN
    RETURN NEW;
  END IF;

  -- `membership` y `need` llevan RLS forzada: se cuentan CON el inquilino de la
  -- organización que cambia y se repone el que había (ver la cabecera). Si algo
  -- lanza entre medias, la transacción se deshace y el valor local con ella.
  PERFORM set_config('vt.organization_id', NEW.id::text, true);
  SELECT count(*) INTO v_membresias
    FROM public.membership m
   WHERE m.organization_id = NEW.id AND m.status IS DISTINCT FROM 'revoked';
  SELECT count(*) INTO v_necesidades
    FROM public.need n
   WHERE n.organization_id = NEW.id;
  PERFORM set_config('vt.organization_id', coalesce(v_inquilino_previo, ''), true);

  IF v_membresias > 0 OR v_necesidades > 0 THEN
    RAISE EXCEPTION
      'El tipo de una organización no cambia mientras tenga membresías sin revocar (%) o necesidades (%): de él dependen el rol de cada persona y quién registra necesidades.',
      v_membresias, v_necesidades
      USING ERRCODE = 'check_violation',
            CONSTRAINT = 'organization_tipo_no_cambia_con_historia',
            TABLE = 'organization',
            COLUMN = 'kind';
  END IF;

  RETURN NEW;
END
$$;

COMMENT ON FUNCTION vt_organization_tipo_no_cambia_con_historia() IS
  'Disparador de organization (#333, I-4): kind no cambia mientras la organización tenga membresías '
  'sin revocar o necesidades. Cuenta con el inquilino de la propia organización, que fija y repone '
  'dentro de la transacción, porque membership y need llevan RLS forzada.';

DROP TRIGGER IF EXISTS organization_tipo_no_cambia_con_historia ON organization;
CREATE TRIGGER organization_tipo_no_cambia_con_historia
  BEFORE UPDATE OF kind ON organization
  FOR EACH ROW EXECUTE FUNCTION vt_organization_tipo_no_cambia_con_historia();

-- ------------------------------------------- D-7: el CHECK duplicado del rol
-- `check_role_canonical` (0063) y `membership_role_check` (0004) dicen lo mismo.
-- Se retira el segundo en llegar, y SÓLO si el primero sigue en la tabla y
-- validado: si no estuviera, quitar éste dejaría `membership.role` sin catálogo.
DO $$
BEGIN
  IF NOT EXISTS (
       SELECT 1 FROM pg_constraint
        WHERE conrelid = 'public.membership'::regclass
          AND conname = 'membership_role_check'
          AND contype = 'c'
          AND convalidated
     ) THEN
    RAISE EXCEPTION
      '0085: membership_role_check (0004) no está en membership o no está validado; no se retira check_role_canonical';
  END IF;
END
$$;

ALTER TABLE membership DROP CONSTRAINT IF EXISTS check_role_canonical;

-- ------------------------------------------------------------ postcondición
-- Aborta —y deshace todo— si el mecanismo no quedó instalado tal como se
-- describe arriba. Lee el catálogo y llama a la función de la regla; no lee
-- filas de ninguna tabla, así que NO depende de cuántas membresías o
-- necesidades fuera de regla tenga la base.
DO $$
DECLARE
  t record;
  n int;
BEGIN
  -- La regla, tipo por tipo.
  IF vt_rol_que_corresponde_al_tipo('empresa')     IS DISTINCT FROM 'representante_empresarial'
  OR vt_rol_que_corresponde_al_tipo('universidad') IS DISTINCT FROM 'gestor_institucional'
  OR vt_rol_que_corresponde_al_tipo('operador')    IS DISTINCT FROM 'gestor_regional'
  OR vt_rol_que_corresponde_al_tipo('estado')      IS DISTINCT FROM 'gestor_regional'
  OR vt_rol_que_corresponde_al_tipo('otra_cosa')   IS NOT NULL
  OR vt_rol_que_corresponde_al_tipo(NULL)          IS NOT NULL THEN
    RAISE EXCEPTION '0085: vt_rol_que_corresponde_al_tipo no devuelve la tabla de la decisión I-4';
  END IF;

  -- Los dos disparadores: por fila, ANTES, encendidos, sobre su tabla, con su
  -- función y para los comandos que les tocan.
  --   tgtype: 1 = por fila · 2 = BEFORE · 4 = INSERT · 16 = UPDATE.
  FOR t IN
    SELECT * FROM (VALUES
      ('membership', 'membership_rol_corresponde_al_tipo', 'vt_membership_rol_corresponde_al_tipo'),
      ('need',       'need_la_registra_una_empresa',       'vt_need_la_registra_una_empresa')
    ) AS v(tabla, disparador, funcion)
  LOOP
    SELECT count(*) INTO n
      FROM pg_trigger g
      JOIN pg_proc p ON p.oid = g.tgfoid
     WHERE g.tgrelid = ('public.' || t.tabla)::regclass
       AND g.tgname = t.disparador
       AND NOT g.tgisinternal
       AND g.tgenabled = 'O'
       AND p.proname = t.funcion
       AND (g.tgtype & 1)  = 1
       AND (g.tgtype & 2)  = 2
       AND (g.tgtype & 4)  = 4
       AND (g.tgtype & 16) = 16;
    IF n <> 1 THEN
      RAISE EXCEPTION '0085: el disparador % no quedó instalado y encendido en % (BEFORE INSERT OR UPDATE, por fila)',
        t.disparador, t.tabla;
    END IF;
  END LOOP;

  -- El de organization: por fila, ANTES, encendido, sólo UPDATE y sólo de kind.
  SELECT count(*) INTO n
    FROM pg_trigger g
    JOIN pg_proc p ON p.oid = g.tgfoid
   WHERE g.tgrelid = 'public.organization'::regclass
     AND g.tgname = 'organization_tipo_no_cambia_con_historia'
     AND NOT g.tgisinternal
     AND g.tgenabled = 'O'
     AND p.proname = 'vt_organization_tipo_no_cambia_con_historia'
     AND (g.tgtype & 1)  = 1
     AND (g.tgtype & 2)  = 2
     AND (g.tgtype & 16) = 16
     AND array_length(g.tgattr::int2[], 1) = 1;
  IF n <> 1 THEN
    RAISE EXCEPTION '0085: el disparador organization_tipo_no_cambia_con_historia no quedó instalado y encendido en organization (BEFORE UPDATE OF kind, por fila)';
  END IF;

  -- Los disparadores corren con el rol de quien escribe: ese rol tiene que
  -- poder ejecutar la regla y leer lo que los tres consultan. Se comprueba el
  -- privilegio, no la ausencia de error (LEARN-061).
  IF NOT has_function_privilege('vt_app_runtime', 'public.vt_rol_que_corresponde_al_tipo(text)', 'EXECUTE') THEN
    RAISE EXCEPTION '0085: vt_app_runtime no puede ejecutar vt_rol_que_corresponde_al_tipo(text)';
  END IF;
  IF NOT (has_table_privilege('vt_app_runtime', 'public.organization', 'SELECT')
      AND has_table_privilege('vt_app_runtime', 'public.membership', 'SELECT')
      AND has_table_privilege('vt_app_runtime', 'public.need', 'SELECT')) THEN
    RAISE EXCEPTION '0085: vt_app_runtime no puede leer organization, membership o need, que los disparadores consultan con su rol';
  END IF;

  -- El de membership mira TODO update (decide dentro qué comprobar); el de
  -- need, sólo el que nombra organization_id.
  SELECT count(*) INTO n FROM pg_trigger
   WHERE tgrelid = 'public.membership'::regclass
     AND tgname = 'membership_rol_corresponde_al_tipo'
     AND tgattr::text = '';
  IF n <> 1 THEN
    RAISE EXCEPTION '0085: membership_rol_corresponde_al_tipo quedó limitado a unas columnas y dejaría pasar una reactivación';
  END IF;

  -- D-7: queda exactamente un CHECK del catálogo de roles, y es el de la 0004.
  SELECT count(*) INTO n FROM pg_constraint
   WHERE conrelid = 'public.membership'::regclass
     AND contype = 'c'
     AND conname IN ('membership_role_check', 'check_role_canonical');
  IF n <> 1 OR EXISTS (
       SELECT 1 FROM pg_constraint
        WHERE conrelid = 'public.membership'::regclass AND conname = 'check_role_canonical'
     ) THEN
    RAISE EXCEPTION '0085: membership debería conservar sólo membership_role_check; hay % CHECK del catálogo de roles', n;
  END IF;

  -- Nada de esto apaga la RLS de las dos tablas.
  FOR t IN
    SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity
      FROM pg_class c
     WHERE c.oid IN ('public.membership'::regclass, 'public.need'::regclass)
  LOOP
    IF NOT (t.relrowsecurity AND t.relforcerowsecurity) THEN
      RAISE EXCEPTION '0085: % no tiene ENABLE y FORCE ROW LEVEL SECURITY', t.relname;
    END IF;
  END LOOP;
END
$$;

COMMIT;
