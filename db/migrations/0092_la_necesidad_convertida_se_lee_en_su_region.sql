-- =============================================================================
-- 0092 — la necesidad CONVERTIDA de una empresa la lee, también en el listado,
--        la universidad de su misma región (#327).
--
-- ─── DE DÓNDE SALE ──────────────────────────────────────────────────────────
-- Decisiones I-5 e I-6 del 07-10-2026
-- (`gobernanza/DECISIONES_INTERINAS_2026-10-07.md`): «una necesidad ajena se ve
-- desde que está `converted`, no antes, y sólo dentro de la misma región […]
-- La ven la universidad y GORE, en listado y en ficha, sólo lectura. El
-- borrador nunca sale de la empresa», y «el alcance es la región, no un
-- ecosistema». Nacieron interinas; el dueño las ratificó el 13-10-2026
-- (`gobernanza/DECISIONES_DUENO_2026-10-13.md`, D-13.1). La región sin declarar
-- sigue sin decisión y queda cerrada por defecto (D-13.4).
--
-- Requisitos: VT-M03-RF-008 (P0, confidencialidad), VT-SEC-TEN-001/004
-- (aislamiento).
--
-- ─── QUÉ HABÍA (medido el 13-10-2026 sobre las 76 migraciones) ──────────────
-- `need` tiene tres políticas, no una como dice la issue:
--   · `need_tenant_isolation` (0003): la dueña lee y escribe lo suyo;
--   · `need_la_lee_quien_revisa_su_desafio` (0081, 0082): la Secretaría Técnica
--     lee la necesidad de origen de un desafío con envío vigente;
--   · `need_convertida_la_lee_la_universidad` (0083, DECISIÓN DEL DUEÑO del
--     02-10-2026): una universidad lee la necesidad convertida de una empresa.
-- Las dos últimas sólo se abren si el API declara `vt.alcance = 'admisibilidad'`,
-- y el API lo declara para tres rutas, las tres POR ID. El listado no trae
-- ninguna ajena, y un organismo del Estado no lee ninguna, ni por id.
--
-- ─── QUÉ ABRE (lo que I-5 e I-6 dicen literalmente) ─────────────────────────
--   · quien lee es una organización `kind = 'universidad'`;
--   · la dueña es una organización `kind = 'empresa'`;
--   · la necesidad está en estado `converted`;
--   · las DOS organizaciones declaran `organization.region` y coincide (la
--     comparación de la 0081 y la 0083: sin mayúsculas ni espacios de borde);
--   · sólo LECTURA (`FOR SELECT`, sin `WITH CHECK`) de `need`;
--   · y sólo cuando el API declara un alcance NUEVO en la transacción,
--     `vt.alcance = 'region'`. No reutiliza `admisibilidad`: declararlo en el
--     listado abriría de paso la lectura de la Secretaría Técnica (0081).
--
-- El ROL de quien lee (I-4: rol y tipo atados) no lo puede mirar la base, que
-- no conoce la membresía: esa mitad vive en el API
-- (`apps/api/src/modules/needs/lectura-de-la-region.ts`), que sólo declara el
-- alcance para una universidad con el rol de su tipo. Aquí se comprueba el TIPO.
--
-- ─── LO QUE LA RATIFICACIÓN NO CUBRE, Y QUEDA CERRADO ───────────────────────
-- Cada punto es una decisión que falta. Se deja la opción más protectora, y
-- abrir cualquiera de ellos es una migración nueva, no una edición de ésta.
--
--   1. REGIÓN SIN DECLARAR. I-5 dice «si ambas organizaciones declaran región,
--      tienen que coincidir» y calla sobre el caso contrario. La 0081 y la 0083
--      lo resuelven ABRIENDO (`region IS NULL OR … IS NULL OR iguales`). Aquí
--      se resuelve CERRANDO: con la región sin declarar en una o en las dos, no
--      se lee. La columna que se mira es la misma de aquéllas,
--      `organization.region`, que es texto heredado: desde la 0057 el domicilio
--      vive en `organization.comuna_cut`. Medido el 13-10-2026: en la base local
--      `vt`, 0 de 5 organizaciones declaran `region` y 5 de 5 tienen comuna; en
--      la copia de producción del 01-10-2026, 3 de 3 declaran «Ñuble».
--
--   2. EL GOBIERNO REGIONAL. I-5 dice que la lee también GORE. NO SE ABRE AQUÍ:
--      ver el bloque «GOBIERNO REGIONAL» de más abajo, con el motivo medido.
--
--   3. LA SECRETARÍA TÉCNICA (`operador`) no entra. Sigue leyendo sólo con
--      envío vigente (0081, 0082).
--
--   4. TABLAS HIJAS. No se abre NINGUNA: ni `file_asset` (documentos), ni
--      `challenge`, ni `audit_event`, ni `field_origin`, ni `ai_suggestion`,
--      ni `ai_interaction`. Los documentos de la necesidad convertida ya los lee
--      la universidad POR ID desde la 0083; eso no cambia y no se amplía.
--
--   5. ESTADOS POSTERIORES. Sólo `converted`. Una necesidad archivada después
--      de convertirse deja de leerse, como en la 0083.
--
--   6. DUEÑAS QUE NO SON EMPRESA. Las necesidades convertidas de una
--      universidad o de un organismo del Estado (anteriores a la 0085) no se
--      comparten, como en la 0083.
--
-- (Qué CAMPOS viajan en la lectura ajena es la séptima; la decide el API, no
-- esta migración: `apps/api/src/controllers/needs.controller.ts`.)
--
-- ─── CÓMO CONVIVE CON LA 0081, LA 0082 Y LA 0083 ────────────────────────────
-- No reescribe ni una línea de ellas: ni sus políticas ni sus funciones. Añade
-- UNA política permisiva `FOR SELECT`, que PostgreSQL suma (OR) a las que hay,
-- y UNA función. Con `vt.alcance = 'region'` las funciones de la 0081 y la 0083
-- devuelven `'{}'` (comparan con `admisibilidad`), y con `admisibilidad` la de
-- aquí devuelve `'{}'`: los dos alcances no se suman en una misma sentencia.
--
-- Consecuencia que queda a la vista: la universidad lee POR ID con la regla de
-- la 0083 (abre si alguna región no está declarada) y LISTA con la de aquí
-- (cierra). Todo lo que se lista se puede abrir; no al revés. Igualar las dos
-- es la decisión nº 1, y tocar la 0083 es del dueño.
--
-- ─── POR QUÉ `STABLE` Y POR QUÉ ENVUELTA ────────────────────────────────────
-- Lo mismo que en la 0081 y la 0083. La función lee `current_setting`
-- directamente (no llama a `vt_current_org()`, que es VOLATILE): los GUC los
-- fija el API antes de la sentencia y ninguna sentencia los cambia a mitad. En
-- la política va como `(SELECT f(…))::uuid[]` para que el motor la evalúe una
-- vez por sentencia y `organization_id = ANY (…)` sirva de condición de índice.
--
-- ─── LO QUE NO SE HACE ──────────────────────────────────────────────────────
-- Ni SECURITY DEFINER, ni BYPASSRLS, ni `USING (true)`, ni un GRANT sobre
-- tablas. Ninguna tabla ni columna nueva: `db/huella-rls.txt` no cambia. La
-- política de escritura `need_tenant_isolation` no se toca, y la postcondición
-- lo comprueba.
--
-- ─── #339 / LEARN-061 ───────────────────────────────────────────────────────
-- No lee ni toca filas: crea una función y una política, y su postcondición
-- lee el catálogo. No añade ni valida claves ni hace UPDATE, DELETE o
-- INSERT … SELECT. Por eso no lleva `SET LOCAL row_security = off`.
--
-- ─── ORDEN DE DESPLIEGUE ────────────────────────────────────────────────────
-- Vale en cualquier orden respecto del API de #327. Sin el API nuevo nadie
-- declara `vt.alcance = 'region'` y la política no devuelve nada; con el API
-- nuevo sobre una base sin migrar, el alcance es un valor que ninguna política
-- conoce y el listado trae sólo lo propio, como hoy.
--
-- ─── CÓMO SE REVIERTE ───────────────────────────────────────────────────────
-- Con una migración nueva (nunca editando ésta), estas dos sentencias, en este
-- orden —la política depende de la función—, devuelven `need` al estado de la
-- 0083. No hay datos que deshacer:
--
--   DROP POLICY IF EXISTS need_convertida_la_lee_la_universidad_de_su_region ON need;
--   DROP FUNCTION IF EXISTS vt_empresas_cuya_necesidad_convertida_lee(text);
--
-- Y el comentario de la tabla vuelve al de la 0083 (su última sentencia). El
-- API deja entonces de traer ajenas en el listado sin tocar una línea.
--
-- Idempotente: CREATE OR REPLACE y DROP POLICY IF EXISTS antes del CREATE.
-- =============================================================================

BEGIN;

-- CREATE POLICY toma ACCESS EXCLUSIVE sobre `need`. Si alguien la tiene
-- ocupada, se falla pronto en vez de encolar a toda la aplicación detrás.
SET LOCAL lock_timeout = '5s';

-- ---------------------------------------------------------------------------
-- 1. La regla, en un solo sitio: las empresas cuyas necesidades convertidas lee
--    el inquilino, si es del tipo que se pregunta y el API declaró el alcance.
--
--    El tipo de quien lee es un PARÁMETRO y no una lista dentro de la función:
--    así cada tipo se abre con SU política y se cierra con SU `DROP POLICY`,
--    sin reescribir la regla. Hoy hay una sola política que la llama, con
--    `'universidad'`. La función sola no abre nada: sólo devuelve
--    identificadores de organizaciones, que el directorio ya enseña.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION vt_empresas_cuya_necesidad_convertida_lee(p_tipo_lector text)
RETURNS uuid[]
LANGUAGE sql STABLE AS $$
  SELECT CASE
    -- Sin el alcance declarado no se consulta nada: es el camino de casi todas
    -- las transacciones, y tiene que costar lo que cuesta leer un GUC.
    WHEN current_setting('vt.alcance', true) IS DISTINCT FROM 'region'
      THEN '{}'::uuid[]
    ELSE COALESCE((
      SELECT array_agg(duena.id)
        FROM organization lectora
        JOIN organization duena ON duena.id <> lectora.id
       WHERE lectora.id = NULLIF(current_setting('vt.organization_id', true), '')::uuid
         AND lectora.kind = p_tipo_lector
         AND duena.kind = 'empresa'
         -- DECISIÓN QUE FALTA nº 1: sin región declarada en las DOS, no se lee.
         -- (La 0081 y la 0083 abren en ese caso.)
         AND NULLIF(btrim(lectora.region), '') IS NOT NULL
         AND NULLIF(btrim(duena.region), '') IS NOT NULL
         AND lower(btrim(lectora.region)) = lower(btrim(duena.region))
    ), '{}'::uuid[])
  END
$$;

COMMENT ON FUNCTION vt_empresas_cuya_necesidad_convertida_lee(text) IS
  'Empresas cuyas necesidades convertidas lee el inquilino (#327; decisiones I-5 e I-6, ratificadas '
  'el 13-10-2026). Vacío salvo que el API declare vt.alcance = region Y el inquilino sea del tipo que '
  'se pregunta; sólo incluye organizaciones kind = empresa cuya region, declarada en las dos, '
  'coincide. Sin región declarada en alguna de las dos: vacío (la 0081 y la 0083 abren en ese caso; '
  'aquí no: decisión que falta). De invocador: lee organization, que no lleva RLS.';

-- Si esta migración se aplicara a mano como superusuario, la función quedaría a
-- su nombre y la siguiente que la reemplace —aplicada como `vt_migrator`—
-- fallaría con «must be owner of function» (medido en la 0088). Aplicada por
-- `vt_migrator`, esta línea no cambia nada.
ALTER FUNCTION vt_empresas_cuya_necesidad_convertida_lee(text) OWNER TO vt_migrator;

-- La política la llama con el rol de quien lee.
GRANT EXECUTE ON FUNCTION vt_empresas_cuya_necesidad_convertida_lee(text) TO vt_app_runtime;

-- ---------------------------------------------------------------------------
-- 2. `need`: sólo lectura, sólo lo convertido, sólo de una empresa de su región.
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS need_convertida_la_lee_la_universidad_de_su_region ON need;
CREATE POLICY need_convertida_la_lee_la_universidad_de_su_region ON need
  FOR SELECT
  USING (
    status = 'converted'
    AND organization_id = ANY ((SELECT vt_empresas_cuya_necesidad_convertida_lee('universidad'))::uuid[])
  );

-- ---------------------------------------------------------------------------
-- GOBIERNO REGIONAL — ESCRITO Y NO EJECUTADO (decisión que falta nº 2).
--
-- I-5 dice que la necesidad convertida la lee también GORE, e I-2 que GORE es
-- una organización `kind = 'estado'` «con relación de observación», distinta de
-- CORFO y SERCOTEC, que también son `estado` y no observan. Esa relación no
-- existe en el modelo: lo único que la base puede comprobar hoy es
-- `kind = 'estado'`.
--
-- Medido el 13-10-2026 sobre la copia local de producción del 01-10-2026
-- (`vt_tmp_prodcopia`, recibos hasta la 0083; producción misma, NO MEDIDA):
-- hay tres organizaciones y la única `estado` es la Secretaría Técnica de
-- Vinculación Ñuble, con cuatro membresías activas `gestor_regional`. No hay
-- ninguna `operador`. Abrir a `estado` le daría hoy esta lectura a la
-- Secretaría Técnica, que es justo quien queda fuera (punto 3 de arriba).
--
-- Por eso la política queda aquí, comentada. Abrirla es una MIGRACIÓN NUEVA con
-- estas dos sentencias, cuando el dueño diga quién es «gobierno regional» en
-- la base; cerrarla después, su `DROP POLICY`:
--
--   DROP POLICY IF EXISTS need_convertida_la_lee_el_gobierno_regional ON need;
--   CREATE POLICY need_convertida_la_lee_el_gobierno_regional ON need
--     FOR SELECT
--     USING (
--       status = 'converted'
--       AND organization_id = ANY ((SELECT vt_empresas_cuya_necesidad_convertida_lee('estado'))::uuid[])
--     );
--
-- Lo que hace instalada está medido en
-- `db/tests/necesidad-convertida-en-su-region.sql` (327-G), que la crea dentro
-- de su transacción y la deshace. El API NO declara el alcance para un
-- organismo del Estado: abrirlo exige las DOS llaves, esta política y la
-- declaración en `apps/api/src/modules/needs/lectura-de-la-region.ts`.
-- ---------------------------------------------------------------------------

COMMENT ON TABLE need IS
  'Necesidad. RLS forzada: es de su organización (0003). Sólo si el API declara '
  'vt.alcance = admisibilidad la leen además: quien revisa la admisibilidad de un desafío con '
  'envío vigente nacido de ella (0081, 0082) y, DECISIÓN DEL DUEÑO del 02-10-2026, una universidad '
  'cuando la necesidad es de una empresa y está convertida (0083). Y sólo si el API declara '
  'vt.alcance = region la lee además, convertida, la universidad de la misma región que la empresa, '
  'cuando las dos la declaran (0092, #327; I-5 e I-6). Nadie más la escribe.';

-- ---------------------------------------------------------------- postcondición
-- Aborta —y deshace todo— si lo instalado no es lo que se describe arriba. Lee
-- el catálogo; no lee filas de ninguna tabla.
DO $$
DECLARE
  f   regprocedure := to_regprocedure('public.vt_empresas_cuya_necesidad_convertida_lee(text)');
  n   int;
  pol record;
BEGIN
  IF f IS NULL THEN
    RAISE EXCEPTION '0092: no existe vt_empresas_cuya_necesidad_convertida_lee(text)';
  END IF;
  -- De invocador y STABLE: una SECURITY DEFINER leería con el dueño y no con
  -- quien consulta, y una VOLATILE se evaluaría por fila.
  IF (SELECT p.prosecdef FROM pg_proc p WHERE p.oid = f) THEN
    RAISE EXCEPTION '0092: la función de la regla quedó SECURITY DEFINER';
  END IF;
  IF (SELECT p.provolatile FROM pg_proc p WHERE p.oid = f) <> 's' THEN
    RAISE EXCEPTION '0092: la función de la regla no quedó STABLE';
  END IF;
  IF NOT has_function_privilege('vt_app_runtime', f, 'EXECUTE') THEN
    RAISE EXCEPTION '0092: vt_app_runtime no puede ejecutar la función de la regla: toda lectura de need fallaría con «permission denied for function»';
  END IF;
  -- La función lee organization como quien consulta: tiene que poder verla entera.
  IF (SELECT c.relrowsecurity FROM pg_class c WHERE c.oid = 'public.organization'::regclass) THEN
    RAISE EXCEPTION '0092: organization lleva RLS: la función de la regla podría no ver la fila del inquilino';
  END IF;
  IF NOT has_table_privilege('vt_app_runtime', 'public.organization', 'SELECT') THEN
    RAISE EXCEPTION '0092: vt_app_runtime no puede leer organization';
  END IF;

  -- La política nueva: permisiva, sólo SELECT, sin WITH CHECK, para todos los
  -- roles, y con la expresión de arriba.
  SELECT p.polcmd, p.polpermissive, p.polroles, p.polwithcheck IS NULL AS sin_check,
         pg_get_expr(p.polqual, p.polrelid) AS condicion
    INTO pol
    FROM pg_policy p
   WHERE p.polrelid = 'public.need'::regclass
     AND p.polname = 'need_convertida_la_lee_la_universidad_de_su_region';
  IF NOT FOUND THEN
    RAISE EXCEPTION '0092: no se creó la política need_convertida_la_lee_la_universidad_de_su_region';
  END IF;
  IF pol.polcmd <> 'r' OR NOT pol.polpermissive OR NOT pol.sin_check OR pol.polroles <> '{0}' THEN
    RAISE EXCEPTION '0092: la política nueva no es permisiva, sólo de lectura, sin WITH CHECK y para todos los roles';
  END IF;
  IF pol.condicion NOT LIKE '%status = ''converted''%'
     OR pol.condicion NOT LIKE '%vt_empresas_cuya_necesidad_convertida_lee(''universidad''%' THEN
    RAISE EXCEPTION '0092: la política nueva no exige status = converted y la regla para universidad: %', pol.condicion;
  END IF;

  -- La regla no respalda NINGUNA escritura ni se usa fuera de `need`: toda
  -- política que la llame —hoy una; el día que se abra la del gobierno
  -- regional, dos— es de `need`, permisiva, sólo de lectura y sin WITH CHECK.
  SELECT count(*) INTO n
    FROM pg_policy p
   WHERE (pg_get_expr(p.polqual, p.polrelid) LIKE '%vt_empresas_cuya_necesidad_convertida_lee(%'
          OR pg_get_expr(p.polwithcheck, p.polrelid) LIKE '%vt_empresas_cuya_necesidad_convertida_lee(%')
     AND NOT (p.polrelid = 'public.need'::regclass
              AND p.polcmd = 'r'
              AND p.polpermissive
              AND p.polwithcheck IS NULL);
  IF n <> 0 THEN
    RAISE EXCEPTION '0092: % política(s) usan la regla fuera de una lectura de need', n;
  END IF;

  -- La de escritura no se tocó: sigue siendo la del inquilino, para todo
  -- comando, con las dos expresiones de la 0003.
  SELECT count(*) INTO n
    FROM pg_policy p
   WHERE p.polrelid = 'public.need'::regclass
     AND p.polname = 'need_tenant_isolation'
     AND p.polcmd = '*'
     AND p.polpermissive
     AND pg_get_expr(p.polqual, p.polrelid) = '(organization_id = vt_current_org())'
     AND pg_get_expr(p.polwithcheck, p.polrelid) = '(organization_id = vt_current_org())';
  IF n <> 1 THEN
    RAISE EXCEPTION '0092: need_tenant_isolation ya no es la política de la 0003';
  END IF;

  -- Y nada de esto apaga la RLS de la tabla.
  IF NOT (SELECT c.relrowsecurity AND c.relforcerowsecurity
            FROM pg_class c WHERE c.oid = 'public.need'::regclass) THEN
    RAISE EXCEPTION '0092: need no tiene ENABLE y FORCE ROW LEVEL SECURITY';
  END IF;
END
$$;

COMMIT;
