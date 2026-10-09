-- =============================================================================
-- 0088 — el catálogo común de financiamiento sólo se escribe con el inquilino
--        de la Secretaría Técnica (#342). Segunda barrera, en la base.
--
-- Requisitos: VT-M13-RF-001 (mantener fuentes de financiamiento), VT-SEC-IAM-001
-- (default deny). ADR-042 (dos barreras), ADR-043 (FORCE también para el dueño).
--
-- ─── EL HALLAZGO ────────────────────────────────────────────────────────────
-- #342, medido en navegador el 07-10-2026: con `gestor_regional` en una
-- organización que NO es la Secretaría Técnica, `/funding` ofrecía «Mantener el
-- catálogo» y `POST /api/v1/funding/sources` respondía 201; la fuente la leían
-- todas las demás organizaciones.
--
-- `funding_source`, `funding_instrument` y `funding_call` son catálogo COMÚN:
-- no llevan `organization_id` (0018) y no tenían RLS. La 0023 dio a
-- `vt_app_runtime` INSERT y UPDATE sobre las tres y dejó escrito por qué el
-- control vivía sólo en el servicio: «PostgreSQL sólo conoce
-- `vt.organization_id` y no conoce membership.role». Es verdad para el ROL. No
-- lo es para lo que #342 pide mirar: el TIPO de la organización del contexto sí
-- lo conoce la base (`organization.kind` del inquilino). Con una sola barrera,
-- escrita en TypeScript y que miraba sólo el rol, cualquier transacción del
-- runtime escribía el catálogo de todos.
--
-- ─── QUÉ HACE ───────────────────────────────────────────────────────────────
-- Las tres tablas pasan a RLS habilitada y FORZADA, con el mismo reparto que la
-- 0079 dio a los otros catálogos de plataforma:
--
--   · LEER queda abierto a cualquier transacción (`USING (true)`), y no es un
--     descuido: son catálogo. Lo leen todas las organizaciones para buscar
--     convocatorias, pre-evaluar y postular, y rutas sin organización. No
--     contienen datos de ninguna; lo que el hallazgo describe es la ESCRITURA.
--   · CREAR y CAMBIAR exigen `vt_inquilino_mantiene_el_catalogo_de_financiamiento()`:
--     el inquilino de la transacción (`vt.organization_id`, que fija
--     `withTenantContext` con la organización de la sesión, ADR-026) es una
--     organización `kind = 'operador'`. Sin inquilino, o con el de una
--     universidad, una empresa o un organismo del Estado: rechazado.
--   · Operación (`vt_migrator`) conserva el acceso completo con política propia
--     y nombrada, igual que en la 0079 y por lo mismo: con FORCE el dueño queda
--     bajo RLS, y sin ella `db/seed-dev.sql` no podría sembrar el catálogo, ni
--     las pruebas preparar y LIMPIAR sus convocatorias —un DELETE sin política
--     no falla, borra cero filas—. La aplicación nunca se conecta como
--     `vt_migrator` (ADR-043; lo comprueba `roles-adr043.test.ts`).
--
-- ─── QUÉ MIRA Y QUÉ NO ──────────────────────────────────────────────────────
-- Mira el TIPO de la organización, que es justo lo que le faltaba al control.
-- No mira el ROL de la membresía: la base no lo conoce. Las dos mitades de la
-- regla quedan repartidas —el rol en el servicio (`exigirQuienMantieneElCatalogo`,
-- que desde #342 mira también el tipo), el tipo aquí— y con #333 (0085) en una
-- organización `operador` el único rol que se da es `gestor_regional`.
--
-- ─── LO QUE NO SE HACE ──────────────────────────────────────────────────────
-- Ni BYPASSRLS, ni SECURITY DEFINER (LEARN-040), ni cambios de GRANT:
-- `vt_app_runtime` conserva SELECT, INSERT y UPDATE (0018, 0023) y sigue sin
-- DELETE. Los permisos dicen QUÉ puede hacer el rol; las políticas, CUÁNDO.
-- La función es de INVOCADOR y lee `organization`, que no lleva RLS y que el
-- runtime ya puede leer (0009). Si un día `organization` lleva RLS y la fila
-- deja de verse, la función devuelve false y las escrituras se RECHAZAN: falla
-- cerrado, con ruido. Es VOLATILE por lo mismo que `vt_current_org()` (0049):
-- lee un GUC que cambia de una transacción a otra.
--
-- ─── ESCRITURAS Y LECTURA ───────────────────────────────────────────────────
-- Un UPDATE con WHERE y un RETURNING exigen además que la fila pase una
-- política de SELECT: aquí la lectura está abierta. Las claves foráneas no
-- pasan por RLS: `funding_prescreen.call_id` y `funding_application.call_id`
-- siguen validándose igual desde cualquier organización.
--
-- ─── QUIÉN ESCRIBE HOY, MEDIDO (08-10-2026) ─────────────────────────────────
-- Las seis funciones de `funding.service.ts` que mantienen el catálogo, todas
-- bajo `withTenantContext`. Ningún otro camino del API escribe estas tablas
-- (`grep` de INSERT/UPDATE sobre las tres en `apps/api/src`, sin pruebas).
--
-- ─── #339 / LEARN-061 ───────────────────────────────────────────────────────
-- Esta migración no lee ni toca filas: crea una función, habilita RLS y crea
-- políticas. No añade ni valida claves ni hace UPDATE, DELETE o
-- INSERT … SELECT. Su postcondición lee el catálogo. Por eso no lleva
-- `SET LOCAL row_security = off`.
--
-- ─── ORDEN DE DESPLIEGUE ────────────────────────────────────────────────────
-- Vale en cualquier orden respecto del API de #342.
--   · API VIEJO sobre la base migrada: mantener el catálogo desde la Secretaría
--     Técnica sigue funcionando (escribe con su inquilino). Desde cualquier otra
--     organización con `gestor_regional` —el hueco— deja de responder 201 y da
--     500 («new row violates row-level security policy»), hasta desplegar el
--     API, que responde 403 con su frase.
--   · API NUEVO sobre la base sin migrar: el servicio ya niega; falta la
--     segunda barrera.
--
-- ─── CÓMO SE REVIERTE ───────────────────────────────────────────────────────
-- Con otra migración (nunca editando ésta):
--   ALTER TABLE <tabla> NO FORCE ROW LEVEL SECURITY;
--   ALTER TABLE <tabla> DISABLE ROW LEVEL SECURITY;
-- para las tres, y sus líneas de `db/huella-rls.txt` de vuelta a `|0|0`. Las
-- políticas y la función pueden quedarse: sin RLS habilitada no actúan.
--
-- Idempotente: CREATE OR REPLACE para la función; ENABLE/FORCE lo son; cada
-- política va con DROP POLICY IF EXISTS antes de su CREATE POLICY.
-- =============================================================================

BEGIN;

-- ENABLE/FORCE y CREATE POLICY toman ACCESS EXCLUSIVE sobre cada tabla. Si
-- alguien la tiene ocupada, se falla pronto en vez de encolar a la aplicación.
SET LOCAL lock_timeout = '5s';

-- ──────────────────────────────────────────────────────────────── la regla
CREATE OR REPLACE FUNCTION vt_inquilino_mantiene_el_catalogo_de_financiamiento()
RETURNS boolean
LANGUAGE plpgsql
VOLATILE
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  -- Sin inquilino no hay organización de la que decir el tipo.
  IF public.vt_current_org() IS NULL THEN
    RETURN false;
  END IF;
  RETURN EXISTS (
    SELECT 1
      FROM public.organization o
     WHERE o.id = public.vt_current_org()
       AND o.kind = 'operador');
END
$$;

COMMENT ON FUNCTION vt_inquilino_mantiene_el_catalogo_de_financiamiento() IS
  'Verdadero sólo si el inquilino de la transacción (vt.organization_id) es una organización '
  'kind = operador: la Secretaría Técnica, que mantiene el catálogo común de financiamiento '
  '(0088, #342). Su espejo en el código es TIPO_QUE_MANTIENE_EL_CATALOGO_DE_FINANCIAMIENTO '
  '(@vt/contracts). De invocador: lee organization, que no lleva RLS.';

-- De invocador, así que el dueño no le presta nada. Se alinea igual con el de
-- las tablas: si esta migración se aplicara a mano como superusuario, la función
-- quedaría a su nombre y la siguiente migración que la reemplace —aplicada como
-- `vt_migrator`— fallaría con «must be owner of function». Medido el 08-10-2026
-- aplicándola como superusuario sobre una copia. Aplicada por `vt_migrator`,
-- esta línea no cambia nada.
ALTER FUNCTION vt_inquilino_mantiene_el_catalogo_de_financiamiento() OWNER TO vt_migrator;

-- Las políticas la llaman con el rol de quien escribe.
GRANT EXECUTE ON FUNCTION vt_inquilino_mantiene_el_catalogo_de_financiamiento() TO vt_app_runtime;

-- ─────────────────────────────────────────────────────────── funding_source
ALTER TABLE funding_source ENABLE ROW LEVEL SECURITY;
ALTER TABLE funding_source FORCE  ROW LEVEL SECURITY;

-- Catálogo: lo lee cualquier contexto. Ver la cabecera.
DROP POLICY IF EXISTS funding_source_la_lee_cualquiera ON funding_source;
CREATE POLICY funding_source_la_lee_cualquiera ON funding_source
  FOR SELECT USING (true);

DROP POLICY IF EXISTS funding_source_la_crea_la_secretaria_tecnica ON funding_source;
CREATE POLICY funding_source_la_crea_la_secretaria_tecnica ON funding_source
  FOR INSERT WITH CHECK (vt_inquilino_mantiene_el_catalogo_de_financiamiento());

DROP POLICY IF EXISTS funding_source_la_cambia_la_secretaria_tecnica ON funding_source;
CREATE POLICY funding_source_la_cambia_la_secretaria_tecnica ON funding_source
  FOR UPDATE USING (vt_inquilino_mantiene_el_catalogo_de_financiamiento())
        WITH CHECK (vt_inquilino_mantiene_el_catalogo_de_financiamiento());

DROP POLICY IF EXISTS funding_source_la_opera_el_migrador ON funding_source;
CREATE POLICY funding_source_la_opera_el_migrador ON funding_source
  FOR ALL TO vt_migrator USING (true) WITH CHECK (true);

COMMENT ON TABLE funding_source IS
  'Fuentes de financiamiento: catálogo COMÚN, sin organization_id (VT-M13-RF-001, 0018). RLS '
  'forzada desde la 0088 (#342): se LEE desde cualquier contexto y sólo se crea o cambia con el '
  'inquilino de una organización operador (la Secretaría Técnica). Operación (vt_migrator) '
  'conserva el acceso con política propia. Sin DELETE desde runtime (0023).';

-- ─────────────────────────────────────────────────────── funding_instrument
ALTER TABLE funding_instrument ENABLE ROW LEVEL SECURITY;
ALTER TABLE funding_instrument FORCE  ROW LEVEL SECURITY;

DROP POLICY IF EXISTS funding_instrument_lo_lee_cualquiera ON funding_instrument;
CREATE POLICY funding_instrument_lo_lee_cualquiera ON funding_instrument
  FOR SELECT USING (true);

DROP POLICY IF EXISTS funding_instrument_lo_crea_la_secretaria_tecnica ON funding_instrument;
CREATE POLICY funding_instrument_lo_crea_la_secretaria_tecnica ON funding_instrument
  FOR INSERT WITH CHECK (vt_inquilino_mantiene_el_catalogo_de_financiamiento());

DROP POLICY IF EXISTS funding_instrument_lo_cambia_la_secretaria_tecnica ON funding_instrument;
CREATE POLICY funding_instrument_lo_cambia_la_secretaria_tecnica ON funding_instrument
  FOR UPDATE USING (vt_inquilino_mantiene_el_catalogo_de_financiamiento())
        WITH CHECK (vt_inquilino_mantiene_el_catalogo_de_financiamiento());

DROP POLICY IF EXISTS funding_instrument_lo_opera_el_migrador ON funding_instrument;
CREATE POLICY funding_instrument_lo_opera_el_migrador ON funding_instrument
  FOR ALL TO vt_migrator USING (true) WITH CHECK (true);

COMMENT ON TABLE funding_instrument IS
  'Instrumentos de una fuente: catálogo COMÚN, sin organization_id (VT-M13-RF-002, 0018). RLS '
  'forzada desde la 0088 (#342): se LEE desde cualquier contexto y sólo se crea o cambia con el '
  'inquilino de una organización operador. Operación (vt_migrator) conserva el acceso con '
  'política propia. Sin DELETE desde runtime (0023).';

-- ───────────────────────────────────────────────────────────── funding_call
ALTER TABLE funding_call ENABLE ROW LEVEL SECURITY;
ALTER TABLE funding_call FORCE  ROW LEVEL SECURITY;

DROP POLICY IF EXISTS funding_call_la_lee_cualquiera ON funding_call;
CREATE POLICY funding_call_la_lee_cualquiera ON funding_call
  FOR SELECT USING (true);

DROP POLICY IF EXISTS funding_call_la_crea_la_secretaria_tecnica ON funding_call;
CREATE POLICY funding_call_la_crea_la_secretaria_tecnica ON funding_call
  FOR INSERT WITH CHECK (vt_inquilino_mantiene_el_catalogo_de_financiamiento());

DROP POLICY IF EXISTS funding_call_la_cambia_la_secretaria_tecnica ON funding_call;
CREATE POLICY funding_call_la_cambia_la_secretaria_tecnica ON funding_call
  FOR UPDATE USING (vt_inquilino_mantiene_el_catalogo_de_financiamiento())
        WITH CHECK (vt_inquilino_mantiene_el_catalogo_de_financiamiento());

DROP POLICY IF EXISTS funding_call_la_opera_el_migrador ON funding_call;
CREATE POLICY funding_call_la_opera_el_migrador ON funding_call
  FOR ALL TO vt_migrator USING (true) WITH CHECK (true);

COMMENT ON TABLE funding_call IS
  'Convocatorias de un instrumento: catálogo COMÚN, sin organization_id (VT-M13-RF-004, 0018). '
  'RLS forzada desde la 0088 (#342): se LEE desde cualquier contexto y sólo se crea o cambia con '
  'el inquilino de una organización operador. Operación (vt_migrator) conserva el acceso con '
  'política propia. Sin DELETE desde runtime (0023).';

-- ────────────────────────────────────────────────────────── postcondición
-- Aborta —y deshace todo— si la barrera no quedó instalada tal como se describe
-- arriba. Lee el catálogo; no lee filas de ninguna tabla.
DO $$
DECLARE
  t record;
  n int;
BEGIN
  IF to_regprocedure('public.vt_inquilino_mantiene_el_catalogo_de_financiamiento()') IS NULL THEN
    RAISE EXCEPTION '0088: no existe vt_inquilino_mantiene_el_catalogo_de_financiamiento()';
  END IF;
  -- De invocador: una SECURITY DEFINER leería con el dueño y no con quien escribe.
  IF (SELECT p.prosecdef FROM pg_proc p
       WHERE p.oid = to_regprocedure('public.vt_inquilino_mantiene_el_catalogo_de_financiamiento()')) THEN
    RAISE EXCEPTION '0088: la función de la regla quedó SECURITY DEFINER';
  END IF;
  IF NOT has_function_privilege(
       'vt_app_runtime',
       to_regprocedure('public.vt_inquilino_mantiene_el_catalogo_de_financiamiento()'),
       'EXECUTE') THEN
    RAISE EXCEPTION '0088: vt_app_runtime no puede ejecutar la función de la regla: toda escritura del catálogo fallaría con «permission denied for function»';
  END IF;
  -- La función lee organization como quien escribe: tiene que poder verla entera.
  IF (SELECT c.relrowsecurity FROM pg_class c WHERE c.oid = 'public.organization'::regclass) THEN
    RAISE EXCEPTION '0088: organization lleva RLS: la función de la regla podría no ver la fila del inquilino';
  END IF;
  IF NOT has_table_privilege('vt_app_runtime', 'public.organization', 'SELECT') THEN
    RAISE EXCEPTION '0088: vt_app_runtime no puede leer organization';
  END IF;

  FOR t IN
    SELECT * FROM (VALUES ('funding_source'), ('funding_instrument'), ('funding_call')) AS v(tabla)
  LOOP
    -- RLS habilitada Y forzada: sin FORCE el dueño la saltaría, y sin ENABLE no actúa.
    IF NOT (SELECT c.relrowsecurity AND c.relforcerowsecurity
              FROM pg_class c WHERE c.oid = ('public.' || t.tabla)::regclass) THEN
      RAISE EXCEPTION '0088: % no quedó con RLS habilitada y forzada', t.tabla;
    END IF;

    -- Cuatro políticas, ni una más: una quinta, permisiva, abriría la escritura
    -- por la puerta de al lado (las permisivas se suman con OR).
    SELECT count(*) INTO n FROM pg_policy p WHERE p.polrelid = ('public.' || t.tabla)::regclass;
    IF n <> 4 THEN
      RAISE EXCEPTION '0088: % tiene % políticas y tienen que ser 4', t.tabla, n;
    END IF;

    -- Lectura abierta a todos; INSERT y UPDATE del runtime, sólo con la regla.
    SELECT count(*) INTO n
      FROM pg_policy p
     WHERE p.polrelid = ('public.' || t.tabla)::regclass
       AND (
            (p.polcmd = 'r' AND p.polroles = '{0}' AND pg_get_expr(p.polqual, p.polrelid) = 'true')
         OR (p.polcmd = 'a' AND p.polroles = '{0}'
             AND pg_get_expr(p.polwithcheck, p.polrelid) = 'vt_inquilino_mantiene_el_catalogo_de_financiamiento()')
         OR (p.polcmd = 'w' AND p.polroles = '{0}'
             AND pg_get_expr(p.polqual, p.polrelid) = 'vt_inquilino_mantiene_el_catalogo_de_financiamiento()'
             AND pg_get_expr(p.polwithcheck, p.polrelid) = 'vt_inquilino_mantiene_el_catalogo_de_financiamiento()')
           );
    IF n <> 3 THEN
      RAISE EXCEPTION '0088: las políticas de lectura, alta y cambio de % no son las descritas (% de 3)', t.tabla, n;
    END IF;

    -- Y la de operación, sólo para vt_migrator.
    SELECT count(*) INTO n
      FROM pg_policy p
     WHERE p.polrelid = ('public.' || t.tabla)::regclass
       AND p.polcmd = '*'
       AND p.polroles = ARRAY[(SELECT r.oid FROM pg_roles r WHERE r.rolname = 'vt_migrator')];
    IF n <> 1 THEN
      RAISE EXCEPTION '0088: falta en % la política de operación para vt_migrator', t.tabla;
    END IF;

    -- Los permisos no cambian: el runtime lee, crea y cambia; no borra.
    IF NOT (    has_table_privilege('vt_app_runtime', 'public.' || t.tabla, 'SELECT')
            AND has_table_privilege('vt_app_runtime', 'public.' || t.tabla, 'INSERT')
            AND has_table_privilege('vt_app_runtime', 'public.' || t.tabla, 'UPDATE'))
       OR has_table_privilege('vt_app_runtime', 'public.' || t.tabla, 'DELETE') THEN
      RAISE EXCEPTION '0088: los permisos de vt_app_runtime sobre % no son SELECT, INSERT y UPDATE sin DELETE', t.tabla;
    END IF;
  END LOOP;
END
$$;

COMMIT;
