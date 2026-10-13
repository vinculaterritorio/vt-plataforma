-- =============================================================================
-- 0093 — la FICHA de la necesidad convertida exige región declarada, como el
--        listado: sin región declarada en las dos organizaciones, no se lee (#327).
--
-- ─── DE DÓNDE SALE ──────────────────────────────────────────────────────────
-- Decisión del dueño del 13-10-2026, D-13.4
-- (`gobernanza/DECISIONES_DUENO_2026-10-13.md`): «Región no declarada: sin
-- decisión. Acceso cerrado por defecto; no se inventa política». Y decisión del
-- concilio de ese día de llevarla también a la ficha, según la orden de sesión;
-- al sellar esta migración su acta no constaba en `gobernanza/gates/`: la
-- escribe quien preside.
--
-- La 0083 es DECISIÓN DEL DUEÑO del 02-10-2026 y sigue en pie entera: una
-- universidad lee la necesidad CONVERTIDA de una empresa y sus documentos. Lo
-- único que cambia aquí es su rama territorial, que la 0083 tomó de la regla
-- interina de la 0081 («si AMBAS declaran región, tienen que coincidir») y que
-- ABRÍA cuando alguna no la declaraba.
--
-- Requisitos: VT-M03-RF-008 (P0, confidencialidad), VT-SEC-TEN-001/004
-- (aislamiento).
--
-- ─── QUÉ HABÍA (0083, líneas 100-102) ───────────────────────────────────────
--     AND (lectora.region IS NULL
--          OR duena.region IS NULL
--          OR lower(btrim(lectora.region)) = lower(btrim(duena.region)))
--
-- Con eso la universidad abría por id la necesidad convertida de CUALQUIER
-- empresa en cuanto una de las dos no declaraba región, con su texto original y
-- sus documentos. El listado de la 0092 ya cerraba ese caso: todo lo que se
-- listaba se podía abrir, pero no al revés.
--
-- ─── QUÉ CAMBIA ─────────────────────────────────────────────────────────────
--   1. Función nueva `vt_misma_region_declarada(text, text)`: el criterio de
--      «misma región» escrito UNA vez. Verdad sólo si las DOS vienen declaradas
--      (no nulas y no vacías tras `btrim`) y coinciden sin mayúsculas ni
--      espacios de borde: la comparación de la 0081, la 0083 y la 0092. Nunca
--      responde NULL.
--   2. `vt_empresas_que_lee_la_universidad()` (la regla de la 0083) se redefine
--      para usarla. Es su única diferencia con la versión de la 0083.
--
-- No cambia ninguna política: `need_convertida_la_lee_la_universidad` y
-- `file_asset_de_necesidad_convertida_lo_lee_la_universidad` siguen siendo las
-- de la 0083 y llaman a la misma función, así que la necesidad y sus
-- documentos se cierran a la vez. La bitácora de la dueña nunca estuvo abierta.
--
-- ─── A QUIÉN LE QUITA ACCESO ────────────────────────────────────────────────
--   · A la universidad que no declara `organization.region` (nula o en blanco):
--     deja de abrir por id TODA necesidad convertida ajena.
--   · A cualquier universidad, sobre la necesidad convertida de una empresa que
--     no la declara.
--   · A la universidad y la empresa que tienen las DOS la región en blanco: la
--     0083 comparaba `'' = ''` y las daba por la misma región.
--
-- Medido el 13-10-2026, sólo leyendo:
--   · Base local `vt` (seed de desarrollo): 0 de 5 organizaciones declaran
--     región. Ahí la lectura de la 0083 queda cerrada para todas.
--   · Copia local de producción del 01-10-2026 (`vt_tmp_prodcopia`, recibos
--     hasta la 0083): 3 de 3 organizaciones declaran región y es la misma en
--     las tres. Ahí nadie pierde acceso. Producción misma: NO MEDIDA. La
--     consulta para contarlo antes de aplicar está en
--     `docs/operaciones/CONSULTA_REGION_SIN_DECLARAR_ANTES_DE_LA_0093.sql`.
--
-- La región que se compara sigue siendo `organization.region`, texto libre de
-- la ficha de la organización (0050): «Región de Ñuble» y «Ñuble» no coinciden.
-- Compararla contra el catálogo (`comuna_cut`, `organization_cobertura`) es otra
-- decisión, no tomada.
--
-- ─── UN SOLO CRITERIO, DOS FUNCIONES: POR QUÉ ───────────────────────────────
-- Lo pedido era una sola función compartida por la ficha y el listado. No se
-- puede sin tocar la 0092, que está sellada: su regla
-- (`vt_empresas_cuya_necesidad_convertida_lee`) lleva la comparación escrita
-- dentro. Redefinirla desde aquí tampoco vale: esta migración tiene que poder
-- aplicarse en producción ANTES que la 0092 (retenida hasta que la web de #329
-- esté integrada), y entonces la 0092, al aplicarse después, volvería a dejar
-- su versión: el esquema final dependería del orden.
--
-- Así que el criterio vive aquí, en `vt_misma_region_declarada`, y lo usa la
-- ficha. El listado conserva su copia, que dice lo mismo, y lo que las ata es
-- una prueba: `db/tests/la-ficha-exige-region-declarada.sql`, veredicto F93-L,
-- compara la respuesta de las dos par por par. Cuando la 0092 esté aplicada en
-- todas partes, una migración nueva puede hacer que su regla llame a esta
-- función; hasta entonces son dos textos con el mismo significado, medido.
--
-- ─── INDEPENDIENTE DE LA 0092 ───────────────────────────────────────────────
-- No usa ni toca ningún objeto de la 0092, y la 0092 no toca ninguno de aquí.
-- Por eso no cambia `COMMENT ON TABLE need` (lo escriben la 0083 y la 0092): el
-- último en aplicarse dejaría su texto y dependería del orden. Las dos
-- migraciones conmutan: aplicadas en cualquier orden dejan el mismo esquema.
--
-- ─── LO QUE NO SE TOCA: QUIEN REVISA LA ADMISIBILIDAD (0081) ─────────────────
-- `vt_organizaciones_en_revision()` (0081, líneas 117-119) tiene la misma rama
-- `region IS NULL OR …`: la Secretaría Técnica lee el desafío enviado, su
-- necesidad de origen y sus documentos aunque no se declare región. D-13.4
-- habla de la necesidad ajena de I-5; para quien revisa no hay decisión, y
-- cerrarlo dejaría el piloto sin quien revise (en la base local ninguna
-- organización declara región). NO se cambia. Queda medido en la suite, F93-C.
--
-- ─── LO QUE NO SE HACE ──────────────────────────────────────────────────────
-- Ni SECURITY DEFINER, ni BYPASSRLS, ni `USING (true)`. Ninguna tabla, columna
-- ni política nueva: `db/huella-rls.txt` no cambia. Nada para el gobierno
-- regional.
--
-- ─── #339 / LEARN-061 ───────────────────────────────────────────────────────
-- No lee ni toca filas: redefine una función, crea otra, y su postcondición lee
-- el catálogo y llama al criterio con literales. No añade ni valida claves ni
-- hace UPDATE, DELETE o INSERT … SELECT. Por eso no lleva
-- `SET LOCAL row_security = off`.
--
-- ─── ORDEN DE DESPLIEGUE ────────────────────────────────────────────────────
-- No depende del API ni de la web: la regla vive entera en la base y surte
-- efecto al aplicarse. Lo que queda más ancho que la realidad es un texto de la
-- web («…las universidades, que la leen sin poder cambiarla»): desde aquí son
-- sólo las de la misma región declarada. Promete de más a la dueña, no de menos.
--
-- ─── CÓMO SE REVIERTE ───────────────────────────────────────────────────────
-- Con una migración nueva (nunca editando ésta) que devuelva la regla al cuerpo
-- de la 0083 y retire el criterio. No hay datos que deshacer:
--
--   CREATE OR REPLACE FUNCTION vt_empresas_que_lee_la_universidad() RETURNS uuid[]
--   LANGUAGE sql STABLE AS $f$
--     SELECT CASE
--       WHEN current_setting('vt.alcance', true) IS DISTINCT FROM 'admisibilidad'
--         THEN '{}'::uuid[]
--       ELSE COALESCE((
--         SELECT array_agg(duena.id)
--           FROM organization lectora
--           JOIN organization duena ON duena.id <> lectora.id
--          WHERE lectora.id = NULLIF(current_setting('vt.organization_id', true), '')::uuid
--            AND lectora.kind = 'universidad'
--            AND duena.kind = 'empresa'
--            AND (lectora.region IS NULL
--                 OR duena.region IS NULL
--                 OR lower(btrim(lectora.region)) = lower(btrim(duena.region)))
--       ), '{}'::uuid[])
--     END
--   $f$;
--   DROP FUNCTION IF EXISTS vt_misma_region_declarada(text, text);
--
-- En ese orden: la regla depende del criterio. Y su `COMMENT ON FUNCTION` vuelve
-- al de la 0083.
--
-- Idempotente: CREATE OR REPLACE.
-- =============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. El criterio de «misma región», en un solo sitio.
--
--    IMMUTABLE: depende sólo de sus dos argumentos (`lower` y `btrim` lo son).
--    No es STRICT a propósito: con un argumento nulo tiene que responder FALSO,
--    no NULL, para que nadie pueda leerlo como «no se sabe» y abrir.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION vt_misma_region_declarada(p_una text, p_otra text)
RETURNS boolean
LANGUAGE sql IMMUTABLE AS $$
  SELECT NULLIF(btrim(p_una), '') IS NOT NULL
     AND NULLIF(btrim(p_otra), '') IS NOT NULL
     AND lower(btrim(p_una)) = lower(btrim(p_otra))
$$;

COMMENT ON FUNCTION vt_misma_region_declarada(text, text) IS
  '¿Son la misma región, DECLARADA por las dos? Verdad sólo si ninguna es nula ni queda vacía tras '
  'btrim y coinciden sin mayúsculas ni espacios de borde. Nunca NULL. Región sin declarar: falso, '
  'acceso cerrado por defecto (decisión del dueño D-13.4, 13-10-2026). Compara texto libre '
  '(organization.region), no el catálogo de territorio (0093).';

-- Si esta migración se aplicara a mano como superusuario, las funciones
-- quedarían a su nombre y la siguiente que las reemplace —aplicada como
-- `vt_migrator`— fallaría con «must be owner of function» (medido en la 0088).
-- Aplicada por `vt_migrator`, estas líneas no cambian nada.
ALTER FUNCTION vt_misma_region_declarada(text, text) OWNER TO vt_migrator;

-- La regla de la ficha la llama con el rol de quien lee.
GRANT EXECUTE ON FUNCTION vt_misma_region_declarada(text, text) TO vt_app_runtime;

-- ---------------------------------------------------------------------------
-- 2. La regla de la 0083, con el criterio de arriba. El resto del cuerpo es el
--    de la 0083, letra por letra.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION vt_empresas_que_lee_la_universidad() RETURNS uuid[]
LANGUAGE sql STABLE AS $$
  SELECT CASE
    WHEN current_setting('vt.alcance', true) IS DISTINCT FROM 'admisibilidad'
      THEN '{}'::uuid[]
    ELSE COALESCE((
      SELECT array_agg(duena.id)
        FROM organization lectora
        JOIN organization duena ON duena.id <> lectora.id
       WHERE lectora.id = NULLIF(current_setting('vt.organization_id', true), '')::uuid
         AND lectora.kind = 'universidad'
         AND duena.kind = 'empresa'
         -- D-13.4: sin región declarada en las DOS, no se lee. (La 0083 abría.)
         AND vt_misma_region_declarada(lectora.region, duena.region)
    ), '{}'::uuid[])
  END
$$;

COMMENT ON FUNCTION vt_empresas_que_lee_la_universidad() IS
  'DECISIÓN DEL DUEÑO (02-10-2026): empresas cuyas necesidades convertidas lee el inquilino. '
  'Vacío salvo que el API declare vt.alcance = admisibilidad Y el inquilino sea kind = universidad; '
  'sólo incluye organizaciones kind = empresa de su misma región, declarada por las dos '
  '(vt_misma_region_declarada). Sin región declarada en alguna: vacío (decisión del dueño D-13.4, '
  '13-10-2026; la 0083 abría en ese caso). No incluye al propio inquilino, ni a la Secretaría '
  'Técnica, ni a otra universidad (0083, 0093).';

ALTER FUNCTION vt_empresas_que_lee_la_universidad() OWNER TO vt_migrator;

-- ---------------------------------------------------------------- postcondición
-- Aborta —y deshace todo— si lo instalado no es lo que se describe arriba. Lee
-- el catálogo y llama al criterio con literales; no lee filas de ninguna tabla.
DO $$
DECLARE
  criterio regprocedure := to_regprocedure('public.vt_misma_region_declarada(text,text)');
  regla    regprocedure := to_regprocedure('public.vt_empresas_que_lee_la_universidad()');
  fuente   text;
  n        int;
BEGIN
  IF criterio IS NULL THEN
    RAISE EXCEPTION '0093: no existe vt_misma_region_declarada(text, text)';
  END IF;
  IF regla IS NULL THEN
    RAISE EXCEPTION '0093: no existe vt_empresas_que_lee_la_universidad(): ¿está aplicada la 0083?';
  END IF;

  -- De invocador las dos; el criterio IMMUTABLE y la regla STABLE, como en la 0083.
  IF (SELECT bool_or(p.prosecdef) FROM pg_proc p WHERE p.oid IN (criterio, regla)) THEN
    RAISE EXCEPTION '0093: una de las dos funciones quedó SECURITY DEFINER';
  END IF;
  IF (SELECT p.provolatile FROM pg_proc p WHERE p.oid = criterio) <> 'i' THEN
    RAISE EXCEPTION '0093: vt_misma_region_declarada no quedó IMMUTABLE';
  END IF;
  IF (SELECT p.provolatile FROM pg_proc p WHERE p.oid = regla) <> 's' THEN
    RAISE EXCEPTION '0093: vt_empresas_que_lee_la_universidad no quedó STABLE';
  END IF;
  IF NOT has_function_privilege('vt_app_runtime', criterio, 'EXECUTE')
     OR NOT has_function_privilege('vt_app_runtime', regla, 'EXECUTE') THEN
    RAISE EXCEPTION '0093: vt_app_runtime no puede ejecutar el criterio o la regla: toda lectura de need y de file_asset fallaría con «permission denied for function»';
  END IF;

  -- El criterio, con literales. `IS NOT TRUE` y `IS NOT FALSE` atrapan también
  -- un NULL: sin declarar es FALSO, no «no se sabe».
  IF vt_misma_region_declarada('Biobio', '  BIOBIO ') IS NOT TRUE
     OR vt_misma_region_declarada('Ñuble', 'Ñuble') IS NOT TRUE THEN
    RAISE EXCEPTION '0093: el criterio no reconoce la misma región declarada por las dos';
  END IF;
  IF vt_misma_region_declarada(NULL, 'Ñuble') IS NOT FALSE
     OR vt_misma_region_declarada('Ñuble', NULL) IS NOT FALSE
     OR vt_misma_region_declarada(NULL, NULL) IS NOT FALSE THEN
    RAISE EXCEPTION '0093: el criterio no responde FALSO con una región sin declarar';
  END IF;
  IF vt_misma_region_declarada('', '') IS NOT FALSE
     OR vt_misma_region_declarada('   ', ' ') IS NOT FALSE
     OR vt_misma_region_declarada('', 'Ñuble') IS NOT FALSE THEN
    RAISE EXCEPTION '0093: el criterio da por declarada una región vacía o en blanco';
  END IF;
  IF vt_misma_region_declarada('Ñuble', 'Biobío') IS NOT FALSE THEN
    RAISE EXCEPTION '0093: el criterio da por iguales dos regiones distintas';
  END IF;

  -- La regla usa el criterio y ya no abre por región nula.
  SELECT p.prosrc INTO fuente FROM pg_proc p WHERE p.oid = regla;
  IF fuente NOT LIKE '%vt_misma_region_declarada(lectora.region, duena.region)%' THEN
    RAISE EXCEPTION '0093: la regla de la ficha no llama al criterio de misma región';
  END IF;
  IF fuente ~* 'region\s+IS\s+NULL' THEN
    RAISE EXCEPTION '0093: la regla de la ficha sigue abriendo con «region IS NULL»';
  END IF;
  IF fuente NOT LIKE '%lectora.kind = ''universidad''%' OR fuente NOT LIKE '%duena.kind = ''empresa''%'
     OR fuente NOT LIKE '%IS DISTINCT FROM ''admisibilidad''%' THEN
    RAISE EXCEPTION '0093: la regla de la ficha perdió una condición de la 0083 (tipo de quien lee, tipo de la dueña o alcance)';
  END IF;
  -- Sin alcance declarado no devuelve nada (y no consulta ninguna tabla).
  IF vt_empresas_que_lee_la_universidad() IS DISTINCT FROM '{}'::uuid[] THEN
    RAISE EXCEPTION '0093: sin alcance declarado la regla de la ficha no devuelve vacío';
  END IF;

  -- Las dos políticas de la 0083 siguen ahí, sólo de lectura, y siguen
  -- llamando a la regla: esta migración no las toca.
  SELECT count(*) INTO n
    FROM pg_policy p
   WHERE ((p.polrelid = 'public.need'::regclass AND p.polname = 'need_convertida_la_lee_la_universidad')
       OR (p.polrelid = 'public.file_asset'::regclass AND p.polname = 'file_asset_de_necesidad_convertida_lo_lee_la_universidad'))
     AND p.polcmd = 'r'
     AND p.polpermissive
     AND p.polwithcheck IS NULL
     AND pg_get_expr(p.polqual, p.polrelid) LIKE '%vt_empresas_que_lee_la_universidad()%';
  IF n <> 2 THEN
    RAISE EXCEPTION '0093: las dos políticas de la 0083 ya no son las suyas (sólo lectura, sin WITH CHECK, sobre la regla): hay %', n;
  END IF;

  -- La regla lee organization como quien consulta: tiene que poder verla entera.
  IF (SELECT c.relrowsecurity FROM pg_class c WHERE c.oid = 'public.organization'::regclass) THEN
    RAISE EXCEPTION '0093: organization lleva RLS: la regla de la ficha podría no ver la fila del inquilino';
  END IF;

  -- Y nada de esto apaga la RLS de las dos tablas.
  IF (SELECT count(*) FROM pg_class c
       WHERE c.oid IN ('public.need'::regclass, 'public.file_asset'::regclass)
         AND c.relrowsecurity AND c.relforcerowsecurity) <> 2 THEN
    RAISE EXCEPTION '0093: need o file_asset no tienen ENABLE y FORCE ROW LEVEL SECURITY';
  END IF;
END
$$;

COMMIT;
