-- =============================================================================
-- 0117 — el gobierno regional CUENTA las cifras de su región: M-03, M-04 y M-05
--        por mes, en celdas agregadas por región del catálogo, con small-N
--        (organizaciones Y casos) y supresión complementaria. La plataforma, lo
--        mismo para todas las regiones. Sin abrir ninguna fila de `need` ni de
--        `challenge` a su lectura directa (#332, pieza C).
--
-- ─── DE DÓNDE SALE ──────────────────────────────────────────────────────────
-- #332 (analítica sin fuga entre organizaciones), pieza C del inventario
-- (`gobernanza/evidencia/issue-332/INVENTARIO_SUPERFICIE_ANALITICA.md` §5),
-- sobre la relación de la 0112 (#355, I-29) y la interina I-11 («la vista
-- agregada del territorio es de GORE —y de la administración de plataforma—,
-- siempre con k = 5»). Las preguntas 6.1, 6.3, 6.5, 6.7 y 6.8 del inventario se
-- aplican con la opción interina más protectora, propuesta como I-35 para que
-- quien preside la asiente:
--   · 6.1: GORE = organización `estado` con relación VIGENTE en
--     `regional_observation` (0112) y alcance `observacion` declarado. CORFO o
--     SERCOTEC sin relación: 0 filas.
--   · 6.3: una celda se publica sólo con k o más organizaciones que aportan Y k
--     o más casos. Supresión complementaria dentro de cada dimensión (métrica y
--     mes, a lo largo de las regiones): si queda escondida una sola celda con
--     casos, o las escondidas suman menos de k, se esconde además la menor de
--     las publicables, y así hasta cumplirlo (la misma regla de
--     `suprimirConComplemento`, `apps/api/src/common/small-n.ts`). Una celda
--     SIN casos no entra en la regla (no hay ninguna organización que
--     proteger en ella), pero sale igual que una escondida: valor NULL.
--   · 6.5: sólo M-03, M-04 y M-05 (`data/metricas.md`; fórmulas PROPUESTA,
--     P-03), por región obtenida de la COMUNA DEL CATÁLOGO (`need.commune_cut`
--     → `comuna.region_codigo`, CUT); sin comuna → «sin ubicar», con la misma
--     regla de k. El desafío toma la comuna de su necesidad; el directo (sin
--     `need_id`) va a «sin ubicar». M-06, M-07, M-08 y M-12 quedan fuera.
--   · 6.7: la plataforma lo ve por su camino (`vt.alcance = plataforma` +
--     `platform_admin`, `vt_alcance_de_plataforma()`), con el mismo k.
--   · 6.8: n se cuenta aquí, desde las filas de `need` y `challenge`. La
--     función no lee `indicator_measurement`: el `sample_size` declarado no
--     entra (la postcondición lo comprueba en el cuerpo).
-- Requisitos: VT-SEC-TEN-001/004; P-16 (`data/privacidad.md` §3).
--
-- ─── LAS MÉTRICAS (las del snapshot, `modules/analytics/snapshot.service.ts`) ─
--   M-03  necesidades creadas en el mes (todas, archivadas incluidas: la lectura
--         «activas» está sin decidir en `data/metricas.md`).
--   M-04  desafíos creados en el mes (también los directos).
--   M-05  cohorte: necesidades creadas en el mes con un desafío creado en el
--         MISMO mes / necesidades creadas en el mes, en porcentaje con un
--         decimal. Su población es la de M-03: se suprimen juntas.
-- Mes calendario en UTC, como el snapshot (`monthUtc`).
-- Universo: las EMPRESAS. Para el gobierno regional, las que da
-- `vt_empresas_que_observa()` (0112) con el contexto de quien llama —la misma
-- llave que abre las necesidades convertidas y que cuenta los procesos (0116);
-- no se escribe otra—, y de sus casos sólo los ubicados en la región que
-- observa (resuelta en el catálogo por nombre o nombre corto) o sin ubicar.
-- Para la plataforma, todas las organizaciones `empresa`, en las 16 regiones y
-- «sin ubicar». Las necesidades de organizaciones que no son empresa (D-6) no
-- cuentan.
--
-- ─── POR QUÉ UNA FUNCIÓN Y NO POLÍTICAS ─────────────────────────────────────
-- Como en la 0116: una política `FOR SELECT` sobre `need` o `challenge` abriría
-- filas enteras. Con la función, la base decide QUÉ sale: celdas ya
-- suprimidas. Ninguna política se crea ni se toca.
--
-- `vt_indicadores_del_territorio(p_k, p_meses)`: plpgsql, de INVOCADOR (sin
-- SECURITY DEFINER: el dueño, `vt_migrator`, no es superusuario y FORCE RLS lo
-- alcanzaría igual) y VOLATILE. Por cada empresa fija SU inquilino y vacía el
-- alcance (`set_config(…, true)`), cuenta con `need_tenant_isolation` y
-- `challenge_tenant_isolation` (el cable trampa las exige exactas) y filtra
-- además por `organization_id = esa empresa`, de modo que ninguna otra política
-- permisiva añade filas ajenas; después REPONE el inquilino y el alcance de
-- quien llama. Lo que se lleva de cada empresa son recuentos; el resultado,
-- celdas.
--
-- k = max(p_k, 5): el API pasa `umbralSmallN()`; el suelo de 5 es la segunda
-- llave (un API que pasara 0 no desactiva nada). p_meses entre 1 y 24 (12 por
-- defecto): la ventana termina en el mes en curso.
--
-- Una celda escondida sale con `valor`, `n_organizaciones` y `n_casos` NULL y
-- `suprimida` true: no se publica ni el valor ni cuántos casos u
-- organizaciones la forman. Una celda sin casos, igual (nunca 0: un 0
-- publicado diría que no hay ninguna y la distinguiría de «menos de k»). M-05
-- puede valer 0,0 de verdad: k o más necesidades y ninguna convertida.
--
-- ─── LO QUE NO SE HACE ──────────────────────────────────────────────────────
-- Ni SECURITY DEFINER, ni BYPASSRLS, ni `USING (true)`, ni política nueva. No
-- toca la 0112, la 0115 ni la 0116. No escribe: el cuerpo no tiene INSERT,
-- UPDATE ni DELETE.
--
-- ─── CANDADOS / #339 / LEARN-061 ────────────────────────────────────────────
-- No lee ni toca filas al aplicarse: crea una función. No toma candado sobre
-- ninguna tabla (CREATE FUNCTION sólo bloquea su propia entrada del catálogo);
-- `lock_timeout` de 10 s por si el catálogo estuviera ocupado. NO lleva
-- `SET LOCAL row_security = off` (como la 0112 y la 0116: con él PostgreSQL 18
-- valida los cuerpos contra la RLS).
--
-- ─── PRODUCCIÓN ─────────────────────────────────────────────────────────────
-- Exige la 0112 (la relación y `vt_empresas_que_observa`, md5 del cuerpo), la
-- 0069 (`need.commune_cut`) y la 0057 (catálogo). Va RETENIDA detrás de la 0116
-- (`RETENIDAS.txt`), con el paso 0 D15. No cambia nada de lo que comprueban los
-- cables trampa de la 0115 y la 0116 (no toca políticas, disparadores, RLS ni
-- propietarios): reaplicarlas después de la 0117 no aborta. Nace inerte para el
-- gobierno regional: 0 filas mientras no haya uno marcado (alta del dueño). Va
-- con o antes que el API de #332 pieza C: con la base sin la 0117, ese API da
-- 500 en `GET /regional-observation/indicators`, y nada más.
--
-- ─── CÓMO SE REVIERTE ───────────────────────────────────────────────────────
-- Revocar la relación (0 filas al instante), o, con una migración nueva:
--   DROP FUNCTION IF EXISTS vt_indicadores_del_territorio(integer, integer);
--
-- Idempotente: CREATE OR REPLACE, REVOKE/GRANT repetibles.
-- =============================================================================

BEGIN;

SET LOCAL lock_timeout = '10s';

-- ---------------------------------------------------------------------------
-- 0. Cable trampa: propietario de lo que lee; RLS forzada en need, challenge y
--    regional_observation; organization y el catálogo sin RLS; la 0112
--    aplicada y exacta; las dos políticas por las que cuenta, exactas; la
--    columna de comuna de la necesidad (0069) y la función de plataforma
--    (0075).
-- ---------------------------------------------------------------------------
DO $propietario$
DECLARE
  ajenas text;
  vistas int;
BEGIN
  SELECT count(*),
         string_agg(format('%I (de %I)', c.relname, pg_get_userbyid(c.relowner)), ', ' ORDER BY c.relname)
           FILTER (WHERE NOT (pg_has_role(current_user, c.relowner, 'USAGE')
                              OR (SELECT r.rolsuper FROM pg_roles r WHERE r.rolname = current_user)))
    INTO vistas, ajenas
    FROM pg_class c
   WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r'
     AND c.relname IN ('need', 'challenge', 'organization', 'regional_observation', 'comuna', 'region');
  IF vistas <> 6 THEN
    RAISE EXCEPTION '0117: faltan tablas: se esperaban need, challenge, organization, regional_observation (la 0112), comuna y region (la 0057) y hay %.', vistas;
  END IF;
  IF ajenas IS NOT NULL THEN
    RAISE EXCEPTION USING
      ERRCODE = 'insufficient_privilege',
      MESSAGE = format('0117: %s no es propietario de: %s.', current_user, ajenas),
      HINT    = 'La aplica el propietario o un superusuario, a mano y con su recibo (runbook de migraciones, §4.2).';
  END IF;

  IF EXISTS (SELECT 1 FROM pg_class c
              WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r'
                AND c.relname IN ('need', 'challenge', 'regional_observation')
                AND NOT (c.relrowsecurity AND c.relforcerowsecurity)) THEN
    RAISE EXCEPTION '0117: need, challenge o regional_observation llegan sin la RLS habilitada y forzada.';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_class c
              WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r'
                AND c.relname IN ('organization', 'comuna', 'region') AND c.relrowsecurity) THEN
    RAISE EXCEPTION '0117: organization, comuna o region llevan RLS: la función podría no ver a las empresas ni el catálogo.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_attribute a
                  WHERE a.attrelid = 'public.need'::regclass AND a.attname = 'commune_cut'
                    AND NOT a.attisdropped AND a.atttypid = 'text'::regtype) THEN
    RAISE EXCEPTION '0117: need.commune_cut (la 0069) no existe: sin ella no hay región del catálogo.';
  END IF;

  IF to_regprocedure('public.vt_empresas_que_observa()') IS NULL
     OR NOT EXISTS (SELECT 1 FROM pg_proc p
                     WHERE p.oid = to_regprocedure('public.vt_empresas_que_observa()')
                       AND NOT p.prosecdef AND p.provolatile = 's'
                       AND md5(p.prosrc) = 'f7f50b40011504f425cda5f4540b063c') THEN
    RAISE EXCEPTION '0117: vt_empresas_que_observa no es la de la 0112 (o falta): esta migración exige la 0112 tal como se escribió.';
  END IF;
  IF to_regprocedure('public.vt_alcance_de_plataforma()') IS NULL
     OR (SELECT p.prosecdef FROM pg_proc p WHERE p.oid = to_regprocedure('public.vt_alcance_de_plataforma()')) THEN
    RAISE EXCEPTION '0117: vt_alcance_de_plataforma (la 0075) falta o es SECURITY DEFINER.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policy p
                  WHERE p.polrelid = 'public.need'::regclass AND p.polname = 'need_tenant_isolation'
                    AND p.polcmd = '*' AND p.polpermissive AND p.polroles = '{0}'::oid[]
                    AND pg_get_expr(p.polqual, p.polrelid) = '(organization_id = vt_current_org())'
                    AND pg_get_expr(p.polwithcheck, p.polrelid) = '(organization_id = vt_current_org())') THEN
    RAISE EXCEPTION '0117: need_tenant_isolation ya no es la política de la 0003. Se mide otra vez antes de aplicar.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policy p
                  WHERE p.polrelid = 'public.challenge'::regclass AND p.polname = 'challenge_tenant_isolation'
                    AND p.polcmd = '*' AND p.polpermissive AND p.polroles = '{0}'::oid[]
                    AND pg_get_expr(p.polqual, p.polrelid) = '(organization_id = vt_current_org())'
                    AND pg_get_expr(p.polwithcheck, p.polrelid) = '(organization_id = vt_current_org())') THEN
    RAISE EXCEPTION '0117: challenge_tenant_isolation ya no es la política de la 0003. Se mide otra vez antes de aplicar.';
  END IF;
END
$propietario$;

-- ---------------------------------------------------------------------------
-- 1. La función.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION vt_indicadores_del_territorio(p_k integer, p_meses integer)
RETURNS TABLE (
  metrica          text,
  region_codigo    text,
  region           text,
  mes              date,
  valor            numeric,
  n_organizaciones integer,
  n_casos          integer,
  suprimida        boolean
)
LANGUAGE plpgsql
VOLATILE
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_inquilino text := current_setting('vt.organization_id', true);
  v_alcance   text := current_setting('vt.alcance', true);
  v_k         integer := greatest(COALESCE(p_k, 0), 5);
  v_meses     integer := least(greatest(COALESCE(p_meses, 12), 1), 24);
  v_ultimo    date := date_trunc('month', now() AT TIME ZONE 'UTC')::date;
  v_primero   date;
  v_desde     timestamptz;
  v_hasta     timestamptz;
  v_region    text;
  v_regiones  text[];
  v_empresas  uuid[];
  v_empresa   uuid;
  v_aportes   jsonb := '[]'::jsonb;
  v_parte     jsonb;
BEGIN
  v_primero := (v_ultimo - make_interval(months => v_meses - 1))::date;
  v_desde   := v_primero::timestamp AT TIME ZONE 'UTC';
  v_hasta   := (v_ultimo + interval '1 month')::timestamp AT TIME ZONE 'UTC';

  IF v_alcance = 'plataforma' THEN
    -- La plataforma: alcance declarado Y la identidad en platform_admin (0075).
    IF NOT public.vt_alcance_de_plataforma() THEN
      RETURN;
    END IF;
    SELECT array_agg(o.id ORDER BY o.id) INTO v_empresas FROM public.organization o WHERE o.kind = 'empresa';
    SELECT array_agg(r.codigo ORDER BY r.orden) INTO v_regiones FROM public.region r;
  ELSIF v_alcance = 'observacion' AND NULLIF(v_inquilino, '') IS NOT NULL THEN
    -- El gobierno regional: organismo del Estado con relación VIGENTE (se lee
    -- con su inquilino: la RLS de regional_observation sólo le deja la suya).
    SELECT ro.region INTO v_region
      FROM public.regional_observation ro
      JOIN public.organization o ON o.id = ro.observer_organization_id
     WHERE ro.observer_organization_id = public.vt_current_org()
       AND ro.revoked_at IS NULL
       AND o.kind = 'estado';
    IF v_region IS NULL THEN
      RETURN;
    END IF;
    SELECT array_agg(r.codigo) INTO v_regiones
      FROM public.region r
     WHERE lower(btrim(v_region)) IN (lower(r.nombre), lower(r.nombre_corto));
    -- Con el contexto de QUIEN LLAMA: tipo, relación vigente y región (0112).
    v_empresas := public.vt_empresas_que_observa();
  ELSE
    RETURN;
  END IF;

  v_regiones := COALESCE(v_regiones, '{}'::text[]);

  FOREACH v_empresa IN ARRAY COALESCE(v_empresas, '{}'::uuid[]) LOOP
    PERFORM set_config('vt.organization_id', v_empresa::text, true);
    PERFORM set_config('vt.alcance', '', true);

    SELECT COALESCE(jsonb_agg(jsonb_build_object(
             'metrica', a.metrica, 'region_codigo', a.region_codigo, 'mes', a.mes,
             'organizacion', v_empresa, 'casos', a.casos, 'convertidas', a.convertidas)), '[]'::jsonb)
      INTO v_parte
      FROM (
        SELECT 'M-03'::text AS metrica, cm.region_codigo,
               date_trunc('month', n.created_at AT TIME ZONE 'UTC')::date AS mes,
               count(*)::integer AS casos, 0 AS convertidas
          FROM public.need n
          LEFT JOIN public.comuna cm ON cm.cut = n.commune_cut
         WHERE n.organization_id = v_empresa
           AND n.created_at >= v_desde AND n.created_at < v_hasta
         GROUP BY 2, 3
        UNION ALL
        SELECT 'M-05'::text, cm.region_codigo,
               date_trunc('month', n.created_at AT TIME ZONE 'UTC')::date,
               count(*)::integer,
               count(*) FILTER (WHERE EXISTS (
                 SELECT 1 FROM public.challenge c
                  WHERE c.need_id = n.id AND c.organization_id = v_empresa
                    AND date_trunc('month', c.created_at AT TIME ZONE 'UTC')
                        = date_trunc('month', n.created_at AT TIME ZONE 'UTC')))::integer
          FROM public.need n
          LEFT JOIN public.comuna cm ON cm.cut = n.commune_cut
         WHERE n.organization_id = v_empresa
           AND n.created_at >= v_desde AND n.created_at < v_hasta
         GROUP BY 2, 3
        UNION ALL
        SELECT 'M-04'::text, cm.region_codigo,
               date_trunc('month', c.created_at AT TIME ZONE 'UTC')::date,
               count(*)::integer, 0
          FROM public.challenge c
          LEFT JOIN public.need n ON n.id = c.need_id AND n.organization_id = c.organization_id
          LEFT JOIN public.comuna cm ON cm.cut = n.commune_cut
         WHERE c.organization_id = v_empresa
           AND c.created_at >= v_desde AND c.created_at < v_hasta
         GROUP BY 2, 3
      ) a;
    v_aportes := v_aportes || v_parte;

    PERFORM set_config('vt.organization_id', COALESCE(v_inquilino, ''), true);
    PERFORM set_config('vt.alcance', COALESCE(v_alcance, ''), true);
  END LOOP;

  PERFORM set_config('vt.organization_id', COALESCE(v_inquilino, ''), true);
  PERFORM set_config('vt.alcance', COALESCE(v_alcance, ''), true);

  RETURN QUERY
    WITH aportes AS (
      SELECT x.metrica, x.region_codigo, x.mes, x.organizacion, x.casos, x.convertidas
        FROM jsonb_to_recordset(v_aportes)
             AS x(metrica text, region_codigo text, mes date, organizacion uuid, casos integer, convertidas integer)
       WHERE x.region_codigo IS NULL OR x.region_codigo = ANY (v_regiones)
    ), celdas_de_region AS (
      SELECT u.codigo, u.orden::integer AS orden
        FROM unnest(v_regiones) WITH ORDINALITY AS u(codigo, orden)
      UNION ALL
      SELECT NULL::text, 1000
    ), rejilla AS (
      SELECT m.metrica, cr.codigo, cr.orden, g.mes::date AS mes
        FROM (VALUES ('M-03'), ('M-04'), ('M-05')) AS m(metrica)
       CROSS JOIN celdas_de_region cr
       CROSS JOIN generate_series(v_primero, v_ultimo, interval '1 month') AS g(mes)
    ), cuenta AS (
      SELECT g.metrica, g.codigo, g.orden, g.mes,
             COALESCE(sum(a.casos), 0)::integer       AS casos,
             COALESCE(sum(a.convertidas), 0)::integer AS convertidas,
             count(DISTINCT a.organizacion) FILTER (WHERE a.casos > 0)::integer AS organizaciones
        FROM rejilla g
        LEFT JOIN aportes a
          ON a.metrica = g.metrica AND a.mes = g.mes AND a.region_codigo IS NOT DISTINCT FROM g.codigo
       GROUP BY g.metrica, g.codigo, g.orden, g.mes
    ), umbral AS (
      SELECT cu.*,
             (cu.casos >= v_k AND cu.organizaciones >= v_k) AS publicable,
             (cu.casos > 0 AND NOT (cu.casos >= v_k AND cu.organizaciones >= v_k)) AS escondida
        FROM cuenta cu
    ), dimension AS (
      SELECT u.*,
             count(*) FILTER (WHERE u.escondida) OVER d                       AS h,
             COALESCE(sum(u.casos) FILTER (WHERE u.escondida) OVER d, 0)      AS s
        FROM umbral u
      WINDOW d AS (PARTITION BY u.metrica, u.mes)
    ), complemento AS (
      -- Las publicables de cada dimensión, de menor a mayor: se esconde la
      -- j-ésima si, con las j−1 anteriores ya escondidas, todavía queda una
      -- sola escondida o las escondidas suman menos de k.
      SELECT d.*,
             sum(d.casos) FILTER (WHERE d.publicable) OVER (
               PARTITION BY d.metrica, d.mes, d.publicable
               ORDER BY d.casos, d.orden ROWS UNBOUNDED PRECEDING)               AS acumulado,
             row_number() OVER (
               PARTITION BY d.metrica, d.mes, d.publicable
               ORDER BY d.casos, d.orden)                                         AS j
        FROM dimension d
    ), final AS (
      SELECT c.*,
             (c.publicable AND NOT (c.h = 0
                                    OR (c.h + c.j - 1 >= 2 AND c.s + c.acumulado - c.casos >= v_k))) AS por_complemento
        FROM complemento c
    )
    SELECT f.metrica,
           f.codigo,
           COALESCE((SELECT r.nombre_corto FROM public.region r WHERE r.codigo = f.codigo), 'Sin ubicar'),
           f.mes,
           CASE WHEN f.publicable AND NOT f.por_complemento THEN
             CASE f.metrica WHEN 'M-05' THEN round(100.0 * f.convertidas / f.casos, 1) ELSE f.casos::numeric END
           END,
           CASE WHEN f.publicable AND NOT f.por_complemento THEN f.organizaciones END,
           CASE WHEN f.publicable AND NOT f.por_complemento THEN f.casos END,
           NOT (f.publicable AND NOT f.por_complemento)
      FROM final f
     ORDER BY f.metrica, f.orden, f.mes;
END
$$;

COMMENT ON FUNCTION vt_indicadores_del_territorio(integer, integer) IS
  'Cifras del territorio (#332 pieza C, I-11 y propuesta I-35): M-03, M-04 y M-05 por mes (UTC) y por región '
  'del catálogo (comuna de la necesidad; sin comuna, «sin ubicar»), de las empresas que observa el gobierno '
  'regional (vt_empresas_que_observa, 0112, con vt.alcance = observacion; sólo su región y «sin ubicar») o de '
  'todas para la plataforma (vt_alcance_de_plataforma). Celda publicada sólo con k = max(p_k, 5) organizaciones '
  'Y casos, con supresión complementaria por métrica y mes; escondida o vacía: NULL, nunca 0. De invocador: '
  'cuenta con el inquilino de cada empresa y repone el de quien llama. No lee indicator_measurement.';

ALTER FUNCTION vt_indicadores_del_territorio(integer, integer) OWNER TO vt_migrator;
REVOKE ALL ON FUNCTION vt_indicadores_del_territorio(integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION vt_indicadores_del_territorio(integer, integer) TO vt_app_runtime;

-- ---------------------------------------------------------------- postcondición
-- Por VALORES EXACTOS. Lee el catálogo; no lee filas.
DO $post$
DECLARE
  f regprocedure := to_regprocedure('public.vt_indicadores_del_territorio(integer, integer)');
  n int;
BEGIN
  IF f IS NULL OR NOT EXISTS (
       SELECT 1 FROM pg_proc p
        WHERE p.oid = f
          AND p.prolang = (SELECT oid FROM pg_language WHERE lanname = 'plpgsql')
          AND NOT p.prosecdef AND p.provolatile = 'v' AND p.proretset
          AND p.proconfig = '{"search_path=pg_catalog, public, pg_temp"}'::text[]
          AND pg_get_userbyid(p.proowner) = 'vt_migrator'
          AND pg_get_function_result(p.oid) =
              'TABLE(metrica text, region_codigo text, region text, mes date, valor numeric, '
              'n_organizaciones integer, n_casos integer, suprimida boolean)'
          AND md5(p.prosrc) = 'ab7df72fc800716b9e5301951b6bf289') THEN
    RAISE EXCEPTION '0117: postcondición: vt_indicadores_del_territorio no es exactamente la escrita (cuerpo, forma, columnas o propietario).';
  END IF;

  -- 6.8: n sale de las filas de origen, nunca de lo declarado.
  IF (SELECT p.prosrc FROM pg_proc p WHERE p.oid = f) ~* '(indicator_measurement|sample_size)' THEN
    RAISE EXCEPTION '0117: postcondición: la función lee mediciones declaradas (indicator_measurement / sample_size).';
  END IF;

  IF NOT has_function_privilege('vt_app_runtime', f, 'EXECUTE') THEN
    RAISE EXCEPTION '0117: postcondición: vt_app_runtime no puede ejecutar vt_indicadores_del_territorio.';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_proc p, aclexplode(COALESCE(p.proacl, acldefault('f', p.proowner))) a
              WHERE p.oid = f AND a.grantee = 0 AND a.privilege_type = 'EXECUTE') THEN
    RAISE EXCEPTION '0117: postcondición: PUBLIC conserva EXECUTE sobre vt_indicadores_del_territorio.';
  END IF;

  -- Ninguna política usa la función: no abre filas, sólo cuenta.
  SELECT count(*) INTO n
    FROM pg_depend d
   WHERE d.classid = 'pg_policy'::regclass AND d.refclassid = 'pg_proc'::regclass AND d.refobjid = f;
  IF n <> 0 THEN
    RAISE EXCEPTION '0117: postcondición: % política(s) usan vt_indicadores_del_territorio.', n;
  END IF;
END
$post$;

COMMIT;
