-- =============================================================================
-- 0118 — el tipo territorial va atado a gestor_regional. Canal territorial de
--        ingesta (#005, spec specs/005-canal-territorial; FR-006, Q1=A del
--        20-10-2026: el gestor entra con una cuenta ya vinculada a su
--        organización territorial).
--
-- QUÉ HABÍA. `organization_kind_check` (0010) admite cuatro tipos, y
-- `vt_rol_que_corresponde_al_tipo` (0085) devuelve NULL para cualquier otro
-- valor. Una organización `territorial` no podía existir; y sin rol para su
-- tipo, el disparador de `membership` (0085) rechazaba cualquier membresía
-- en ella («ninguno»). El canal no tiene puerta de entrada sin esta fila.
--
-- LA REGLA. Se añade el quinto tipo y se ata al rol de gestor de territorio
-- que ya existe:
--   empresa → representante_empresarial · universidad → gestor_institucional ·
--   operador, estado y territorial → gestor_regional.
-- El catálogo de roles sigue en tres (#333, I-4): `territorial` COMPARTE
-- `gestor_regional` con operador y estado, el mismo patrón que ya usa la
-- regla (I-3 ató estado a ese rol). Espejo en `@vt/contracts`
-- (TIPOS_DE_ORGANIZACION, ROL_POR_TIPO_DE_ORGANIZACION,
-- TIPO_DE_ORGANIZACION_EN_FRASE); la prueba E1 de
-- `rol-y-tipo-de-organizacion-http.test.ts` compara tipo por tipo base y
-- código y se pone en rojo si divergen.
--
-- QUÉ HACE.
--   1. CHECK `organization_kind_check` con los cinco valores.
--   2. `CREATE OR REPLACE` de `vt_rol_que_corresponde_al_tipo` con la quinta
--      fila. Al ser CREATE OR REPLACE el objeto conserva su OID y con él el
--      GRANT EXECUTE que la 0085 dio a `vt_app_runtime`; la postcondición lo
--      comprueba del lado del privilegio (LEARN-061), no de la ausencia de
--      error.
--   3. Postcondición: las cinco filas exactas y NULL para tipo desconocido y
--      para NULL; el CHECK instalado; los dos disparadores que la 0085
--      instaló siguen presentes y encendidos; los CHECK del catálogo de roles
--      intactos; `membership` y `need` siguen con RLS habilitada y forzada;
--      `vt_app_runtime` puede ejecutar la regla.
--
-- QUÉ NO HACE, Y ES A PROPÓSITO. No toca el disparador de `need`
-- (`need_la_registra_una_empresa` sigue exigiendo `empresa`: que una
-- territorial registre necesidades es otra pieza, no esta). No corrige ni
-- revisa filas: no existe ninguna organización `territorial` que corregir.
-- No toca cobertura territorial (0062/0115) ni la observación (0112): una
-- territorial no observa nada por el solo hecho de ser territorial.
--
-- Idempotente: DROP/ADD CONSTRAINT IF EXISTS, CREATE OR REPLACE.
-- Ejecutar como vt_migrator.
-- =============================================================================

BEGIN;

SET LOCAL lock_timeout = '5s';

-- ------------------------------------------------------------- el quinto tipo
ALTER TABLE organization
  DROP CONSTRAINT IF EXISTS organization_kind_check;

ALTER TABLE organization
  ADD CONSTRAINT organization_kind_check
  CHECK (kind IN ('universidad', 'empresa', 'estado', 'operador', 'territorial'));

-- ------------------------------------------------------- la regla, quinta fila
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
           WHEN 'territorial' THEN 'gestor_regional'
         END
$$;

COMMENT ON FUNCTION vt_rol_que_corresponde_al_tipo(text) IS
  'El único rol de membresía que se da en cada tipo de organización (#333, interinas I-4 e I-3; '
  '0118 añade territorial → gestor_regional para el canal territorial, #005, Q1=A del 20-10-2026): '
  'empresa → representante_empresarial; universidad → gestor_institucional; operador, estado y '
  'territorial → gestor_regional. NULL para un tipo desconocido, que no autoriza ningún rol. Su '
  'espejo en el código es ROL_POR_TIPO_DE_ORGANIZACION (@vt/contracts).';

-- ------------------------------------------------------------ postcondición
DO $$
DECLARE
  n int;
  valores text;
BEGIN
  -- La regla, tipo por tipo, y NULL para lo desconocido y para NULL.
  IF vt_rol_que_corresponde_al_tipo('empresa')     IS DISTINCT FROM 'representante_empresarial'
  OR vt_rol_que_corresponde_al_tipo('universidad') IS DISTINCT FROM 'gestor_institucional'
  OR vt_rol_que_corresponde_al_tipo('operador')    IS DISTINCT FROM 'gestor_regional'
  OR vt_rol_que_corresponde_al_tipo('estado')      IS DISTINCT FROM 'gestor_regional'
  OR vt_rol_que_corresponde_al_tipo('territorial') IS DISTINCT FROM 'gestor_regional'
  OR vt_rol_que_corresponde_al_tipo('otra_cosa')   IS NOT NULL
  OR vt_rol_que_corresponde_al_tipo(NULL)          IS NOT NULL THEN
    RAISE EXCEPTION '0118: vt_rol_que_corresponde_al_tipo no devuelve la tabla de la regla (#005, Q1=A)';
  END IF;

  -- El CHECK quedó con exactamente los cinco valores.
  SELECT pg_get_constraintdef(oid) INTO valores
    FROM pg_constraint
   WHERE conrelid = 'public.organization'::regclass
     AND conname = 'organization_kind_check';
  IF valores IS NULL THEN
    RAISE EXCEPTION '0118: organization_kind_check no está en organization';
  END IF;
  SELECT count(*) INTO n
    FROM regexp_matches(valores, '''([a-z]+)''', 'g') AS m(valor);
  IF n <> 5 THEN
    RAISE EXCEPTION '0118: organization_kind_check debe tener 5 valores y tiene %: %', n, valores;
  END IF;

  -- Los dos disparadores que la 0085 instaló siguen presentes y encendidos.
  SELECT count(*) INTO n
    FROM pg_trigger g
    JOIN pg_class c ON c.oid = g.tgrelid
   WHERE NOT g.tgisinternal AND g.tgenabled = 'O'
     AND ((c.relname = 'membership' AND g.tgname = 'membership_rol_corresponde_al_tipo')
       OR (c.relname = 'need'       AND g.tgname = 'need_la_registra_una_empresa'));
  IF n <> 2 THEN
    RAISE EXCEPTION '0118: los disparadores de la 0085 no siguen instalados y encendidos';
  END IF;

  -- El catálogo de roles sigue con exactamente un CHECK (D-7 de la 0085).
  SELECT count(*) INTO n FROM pg_constraint
   WHERE conrelid = 'public.membership'::regclass
     AND contype = 'c'
     AND conname IN ('membership_role_check', 'check_role_canonical');
  IF n <> 1 THEN
    RAISE EXCEPTION '0118: membership debería conservar sólo membership_role_check; hay % CHECK del catálogo', n;
  END IF;

  -- La app puede ejecutar la regla y leer lo que los disparadores consultan.
  IF NOT has_function_privilege('vt_app_runtime', 'public.vt_rol_que_corresponde_al_tipo(text)', 'EXECUTE') THEN
    RAISE EXCEPTION '0118: vt_app_runtime no puede ejecutar vt_rol_que_corresponde_al_tipo(text)';
  END IF;
  IF NOT (has_table_privilege('vt_app_runtime', 'public.organization', 'SELECT')
      AND has_table_privilege('vt_app_runtime', 'public.membership', 'SELECT')
      AND has_table_privilege('vt_app_runtime', 'public.need', 'SELECT')) THEN
    RAISE EXCEPTION '0118: vt_app_runtime no puede leer organization, membership o need, que los disparadores consultan con su rol';
  END IF;

  -- Nada de esto apaga la RLS de las dos tablas.
  FOR valores IN
    SELECT c.relname
      FROM pg_class c
     WHERE c.oid IN ('public.membership'::regclass, 'public.need'::regclass)
  LOOP
    IF NOT (SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid = ('public.' || valores)::regclass) THEN
      RAISE EXCEPTION '0118: % no tiene ENABLE y FORCE ROW LEVEL SECURITY', valores;
    END IF;
  END LOOP;
END
$$;

COMMIT;
