-- =============================================================================
-- 0112 — el gobierno regional se reconoce por una RELACIÓN DE OBSERVACIÓN que
--        escribe sólo la administración de la plataforma, y con ella lee las
--        necesidades CONVERTIDAS de las empresas de su región (#355, I-29).
--
-- ─── DE DÓNDE SALE ──────────────────────────────────────────────────────────
-- Concilio del 15-10-2026 (`gobernanza/gates/CONCILIO_2026-10-15_ACTA_355_314.md`,
-- §1), interina I-29 (`gobernanza/DECISIONES_INTERINAS_2026-10-07.md`): opción B
-- de #355, con la forma del CONTRA. I-2 dice que GORE es una organización
-- `kind = 'estado'` «con relación de observación», y que CORFO y SERCOTEC son
-- `estado` y no observan. I-5 (ratificada el 13-10-2026, D-13.1) fija el
-- alcance (la región) y el estado (`converted`). Esta migración crea la
-- relación que faltaba y la política que la usa.
--
-- Requisitos: VT-M03-RF-008 (P0, confidencialidad), VT-SEC-TEN-001/004
-- (aislamiento).
--
-- ─── QUÉ CREA ───────────────────────────────────────────────────────────────
-- 1. `regional_observation`: una fila por cada vez que la administración marca
--    a un organismo del Estado como observador de su región.
--      · `observer_organization_id`: la organización que observa (FK a
--        `organization`, sin cascada: una organización con historia de
--        observación no se borra).
--      · `region`: la región, FIJADA EN LA FILA al otorgar. Es texto y es
--        exactamente `btrim(organization.region)` de la observadora en ese
--        momento (lo exige el disparador). POR QUÉ ESA REPRESENTACIÓN: la de
--        la empresa dueña, contra la que se compara, es `organization.region`,
--        texto libre de 1 a 120 caracteres (0050), y la comparación es la de la
--        0081, la 0083 y la 0092 —`lower(btrim(…))`—. Fijar el mismo texto
--        evita traducir entre dos representaciones; fijarlo EN LA FILA hace
--        que cambiar después la ficha de la observadora no mueva su ventana
--        (CONTRA). «Ñuble» y «Nuble» no coinciden: cerrado a propósito, como
--        en 327-D-REG-6. Comparar por el catálogo (`region`, 0057) es decisión
--        del dueño.
--      · `granted_by`/`granted_at`: quién y cuándo la otorgó. Es la identidad
--        de la sesión (`vt_current_identity()`) y `now()`: el disparador no
--        acepta otro valor.
--      · `revoked_by`/`revoked_at`: la revocación, con el mismo sello. No se
--        borra: se revoca, una vez, y no se deshace.
--    Una sola relación VIGENTE por organización (índice único parcial).
--    RLS habilitada y FORZADA:
--      · la lee la propia observadora (`observer_organization_id =
--        vt_current_org()`), y nadie más con inquilino;
--      · la lee, la otorga y la revoca sólo el alcance de plataforma
--        (`vt_alcance_de_plataforma()`, 0075: `vt.alcance = 'plataforma'` Y la
--        identidad en `platform_admin` con la persona habilitada).
--    `vt_app_runtime`: SELECT e INSERT, y UPDATE sólo de `revoked_at` y
--    `revoked_by`. Sin DELETE.
--    Disparador `regional_observation_valida`: la observadora es
--    `kind = 'estado'`, la región es la suya declarada, el sello es de la
--    sesión, las columnas de la relación no cambian y la única transición es
--    revocar.
--
-- 1b. `organization_tipo_no_cambia_si_observa` (CONTRA de #355, O-2): el
--    `kind` de una organización con una relación de observación VIGENTE no
--    cambia (23514, con ese nombre en `CONSTRAINT`). El disparador de la
--    relación sólo mira el tipo al otorgar, y el de la 0085
--    (`organization_tipo_no_cambia_con_historia`) cuenta membresías y
--    necesidades, no relaciones: un gobierno regional sin membresías ni
--    necesidades podía pasar a `universidad` con la relación vigente (medido en
--    el CONTRA, A3). Para cambiarle el tipo, primero se revoca. La función de la
--    0085 no se toca (está aplicada en producción): es un disparador NUEVO, con
--    el mismo modo de leer que aquél —fija el inquilino de la propia
--    organización para ver su fila de `regional_observation`, forzada, y repone
--    el que había—. La regla de lectura comprueba además el tipo de quien lee
--    (`lectora.kind = 'estado'`): son dos barreras.
--
-- 2. `vt_empresas_que_observa()`: de INVOCADOR y STABLE. Las empresas cuyas
--    necesidades convertidas lee el inquilino: vacío salvo que el API declare
--    `vt.alcance = 'observacion'` (un alcance PROPIO, no `region` ni
--    `admisibilidad`), que el inquilino sea `kind = 'estado'` y que tenga una
--    relación VIGENTE cuya región fijada coincida con la región DECLARADA de la
--    empresa (D-13.4: la empresa sin región no se lee). No recibe el tipo: no
--    reutiliza `vt_empresas_cuya_necesidad_convertida_lee` de la 0092 (eso
--    sería la opción A de #355).
--
-- 3. `need_convertida_la_lee_quien_observa_su_region`: `FOR SELECT`, sin
--    `WITH CHECK`, sólo `status = 'converted'`. Ninguna tabla hija se abre
--    (documentos, historia, IA, desafío). Ninguna escritura: la de `need`
--    sigue siendo la del inquilino (0003), y las 0102–0110 frenan colgar
--    hijos de una necesidad ajena.
--
-- ─── DOS LLAVES ─────────────────────────────────────────────────────────────
-- El API declara `observacion` SÓLO para un organismo del Estado con el rol de
-- su tipo Y con la relación vigente
-- (`apps/api/src/modules/needs/lectura-de-la-region.ts`). La base comprueba por
-- su cuenta el tipo, la relación vigente, la región y el estado. Declarar el
-- alcance desde CORFO (estado sin relación), desde la Secretaría Técnica o
-- desde una universidad da cero filas ajenas.
--
-- ─── LO QUE NO SE HACE ──────────────────────────────────────────────────────
-- Ni SECURITY DEFINER, ni BYPASSRLS, ni `USING (true)`. No toca la 0092, ni su
-- función, ni sus políticas, ni ninguna otra política de `need`.
--
-- ─── #339 / LEARN-061 ───────────────────────────────────────────────────────
-- La tabla nace en esta migración y nace vacía: no lee ni toca filas de
-- ninguna tabla existente, no añade claves a tablas con datos ni hace UPDATE,
-- DELETE o INSERT … SELECT (`check-migraciones-rls.mjs` no la señala). NO
-- lleva `SET LOCAL row_security = off`, a propósito: con él, PostgreSQL 18
-- valida el cuerpo de la función SQL de la regla —que lee
-- `regional_observation`, forzada— y aborta al crearla con «query would be
-- affected by row-level security policy» (medido el 15-10-2026).
--
-- ─── PRODUCCIÓN ─────────────────────────────────────────────────────────────
-- 0 filas al aplicarla: nadie lee nada nuevo hasta que la administración marque
-- un gobierno regional real (ese alta es del dueño). Va RETENIDA detrás de la
-- 0111 (`RETENIDAS.txt`), con el paso 0 (D11) del runbook.
--
-- ─── CÓMO SE REVIERTE ───────────────────────────────────────────────────────
-- Revocar la relación (lee 0 al instante), o, con una migración nueva y como
-- dueño, en este orden:
--   DROP POLICY IF EXISTS need_convertida_la_lee_quien_observa_su_region ON need;
--   DROP FUNCTION IF EXISTS vt_empresas_que_observa();
-- La tabla puede quedarse (sin la política no abre nada) o, si se decide,
--   DROP TRIGGER IF EXISTS organization_tipo_no_cambia_si_observa ON organization;
--   DROP FUNCTION IF EXISTS vt_organization_tipo_no_cambia_si_observa();
--   DROP TABLE IF EXISTS regional_observation;  -- pierde la historia
--   DROP FUNCTION IF EXISTS vt_regional_observation_valida();
-- Lo ya leído no se deshace: por eso la ficha que entrega el API es mínima.
--
-- Idempotente: CREATE TABLE/INDEX IF NOT EXISTS, CREATE OR REPLACE y DROP …
-- IF EXISTS antes de cada CREATE POLICY y CREATE TRIGGER.
-- =============================================================================

BEGIN;

SET LOCAL lock_timeout = '10s';

-- ---------------------------------------------------------------------------
-- 0. Cable trampa: propietario de las tablas que toca o referencia; `need`
--    con la RLS habilitada y forzada; `organization` SIN RLS (la función la
--    lee como quien consulta y tiene que verla entera); la política de
--    escritura de `need` es la de la 0003; y, si `regional_observation` ya
--    existe (segunda aplicación), sin políticas ni disparadores ajenos.
-- ---------------------------------------------------------------------------
DO $propietario$
DECLARE
  ajenas text;
  vistas int;
  n      int;
BEGIN
  SELECT count(*),
         string_agg(format('%I (de %I)', c.relname, pg_get_userbyid(c.relowner)), ', ' ORDER BY c.relname)
           FILTER (WHERE NOT (pg_has_role(current_user, c.relowner, 'USAGE')
                              OR (SELECT r.rolsuper FROM pg_roles r WHERE r.rolname = current_user)))
    INTO vistas, ajenas
    FROM pg_class c
   WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r'
     AND c.relname IN ('need', 'organization', 'vt_identity', 'regional_observation');
  IF vistas < 3 THEN
    RAISE EXCEPTION '0112: faltan tablas: se esperaban need, organization y vt_identity en public y hay %.', vistas;
  END IF;
  IF ajenas IS NOT NULL THEN
    RAISE EXCEPTION USING
      ERRCODE = 'insufficient_privilege',
      MESSAGE = format('0112: %s no es propietario de: %s.', current_user, ajenas),
      HINT    = 'Esta migración crea una política sobre need y una tabla que referencia organization y '
                'vt_identity: la aplica su propietario o un superusuario, a mano y con su recibo '
                '(runbook de migraciones, §4.2).';
  END IF;

  IF NOT (SELECT c.relrowsecurity AND c.relforcerowsecurity FROM pg_class c WHERE c.oid = 'public.need'::regclass) THEN
    RAISE EXCEPTION '0112: need llega sin la RLS habilitada y forzada. No se aplica sobre una postura distinta de la medida.';
  END IF;
  IF (SELECT c.relrowsecurity FROM pg_class c WHERE c.oid = 'public.organization'::regclass) THEN
    RAISE EXCEPTION '0112: organization lleva RLS: la función de la regla podría no ver la fila del inquilino ni la de la empresa.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policy p
                  WHERE p.polrelid = 'public.need'::regclass AND p.polname = 'need_tenant_isolation'
                    AND p.polcmd = '*' AND p.polpermissive
                    AND pg_get_expr(p.polqual, p.polrelid) = '(organization_id = vt_current_org())'
                    AND pg_get_expr(p.polwithcheck, p.polrelid) = '(organization_id = vt_current_org())') THEN
    RAISE EXCEPTION '0112: need_tenant_isolation ya no es la política de la 0003. Se mide otra vez antes de aplicar.';
  END IF;

  IF to_regclass('public.regional_observation') IS NOT NULL THEN
    SELECT count(*) INTO n FROM pg_policy p
     WHERE p.polrelid = 'public.regional_observation'::regclass
       AND p.polname NOT IN ('regional_observation_la_lee_su_observadora',
                             'regional_observation_se_lee_en_plataforma',
                             'regional_observation_se_otorga_en_plataforma',
                             'regional_observation_se_revoca_en_plataforma');
    IF n <> 0 THEN
      RAISE EXCEPTION '0112: regional_observation ya tiene % política(s) que esta migración no escribe. Se mide otra vez antes de aplicar.', n;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_trigger t
                WHERE t.tgrelid = 'public.regional_observation'::regclass AND NOT t.tgisinternal
                  AND t.tgname <> 'regional_observation_valida') THEN
      RAISE EXCEPTION '0112: regional_observation ya tiene otro disparador de usuario. Se mide otra vez antes de aplicar.';
    END IF;
  END IF;
END
$propietario$;

-- ---------------------------------------------------------------------------
-- 1. La relación.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS regional_observation (
  id                       uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  observer_organization_id uuid        NOT NULL REFERENCES organization(id),
  region                   text        NOT NULL,
  granted_by               uuid        NOT NULL REFERENCES vt_identity(id),
  granted_at               timestamptz NOT NULL DEFAULT now(),
  revoked_by               uuid        REFERENCES vt_identity(id),
  revoked_at               timestamptz,
  CONSTRAINT regional_observation_region_declarada
    CHECK (region = btrim(region) AND char_length(region) BETWEEN 1 AND 120),
  CONSTRAINT regional_observation_revocacion_completa
    CHECK ((revoked_at IS NULL) = (revoked_by IS NULL)),
  CONSTRAINT regional_observation_revocada_despues
    CHECK (revoked_at IS NULL OR revoked_at >= granted_at)
);

CREATE UNIQUE INDEX IF NOT EXISTS regional_observation_una_vigente
  ON regional_observation (observer_organization_id)
  WHERE revoked_at IS NULL;

COMMENT ON TABLE regional_observation IS
  'Relación de observación (#355, I-29; I-2): la administración de la plataforma marca a un organismo '
  'del Estado (kind = estado) como observador de la región fijada en la fila. Con ella, y con '
  'vt.alcance = observacion, lee las necesidades converted de las empresas de esa región (política '
  'need_convertida_la_lee_quien_observa_su_region). RLS forzada: la lee su observadora; la lee, otorga '
  'y revoca sólo el alcance de plataforma. No se borra: se revoca. Una vigente por organización.';

ALTER TABLE regional_observation ENABLE ROW LEVEL SECURITY;
ALTER TABLE regional_observation FORCE  ROW LEVEL SECURITY;

DROP POLICY IF EXISTS regional_observation_la_lee_su_observadora ON regional_observation;
CREATE POLICY regional_observation_la_lee_su_observadora ON regional_observation
  FOR SELECT USING (observer_organization_id = vt_current_org());

DROP POLICY IF EXISTS regional_observation_se_lee_en_plataforma ON regional_observation;
CREATE POLICY regional_observation_se_lee_en_plataforma ON regional_observation
  FOR SELECT USING (vt_alcance_de_plataforma());

DROP POLICY IF EXISTS regional_observation_se_otorga_en_plataforma ON regional_observation;
CREATE POLICY regional_observation_se_otorga_en_plataforma ON regional_observation
  FOR INSERT WITH CHECK (vt_alcance_de_plataforma());

DROP POLICY IF EXISTS regional_observation_se_revoca_en_plataforma ON regional_observation;
CREATE POLICY regional_observation_se_revoca_en_plataforma ON regional_observation
  FOR UPDATE USING (vt_alcance_de_plataforma()) WITH CHECK (vt_alcance_de_plataforma());

REVOKE ALL ON regional_observation FROM PUBLIC;
REVOKE ALL ON regional_observation FROM vt_app_runtime;
GRANT SELECT, INSERT ON regional_observation TO vt_app_runtime;
GRANT UPDATE (revoked_at, revoked_by) ON regional_observation TO vt_app_runtime;

-- El disparador. De invocador: lee `organization`, que no lleva RLS.
CREATE OR REPLACE FUNCTION vt_regional_observation_valida() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  tipo       text;
  region_org text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT o.kind, o.region INTO tipo, region_org
      FROM public.organization o WHERE o.id = NEW.observer_organization_id;
    IF tipo IS DISTINCT FROM 'estado' THEN
      RAISE EXCEPTION 'Sólo un organismo del Estado observa su región.'
        USING ERRCODE = 'check_violation', TABLE = TG_TABLE_NAME,
              CONSTRAINT = 'regional_observation_la_observadora_es_del_estado';
    END IF;
    IF NULLIF(btrim(region_org), '') IS NULL OR NEW.region IS DISTINCT FROM btrim(region_org) THEN
      RAISE EXCEPTION 'La región de la relación es la que declara la organización que observa.'
        USING ERRCODE = 'check_violation', TABLE = TG_TABLE_NAME,
              CONSTRAINT = 'regional_observation_region_de_la_observadora';
    END IF;
    IF NEW.revoked_at IS NOT NULL OR NEW.revoked_by IS NOT NULL
       OR NEW.granted_by IS NULL OR NEW.granted_by IS DISTINCT FROM public.vt_current_identity()
       OR NEW.granted_at IS DISTINCT FROM now() THEN
      RAISE EXCEPTION 'La relación se otorga vigente, ahora y a nombre de quien la otorga.'
        USING ERRCODE = 'insufficient_privilege', TABLE = TG_TABLE_NAME,
              CONSTRAINT = 'regional_observation_se_otorga_con_sello';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.observer_organization_id IS DISTINCT FROM OLD.observer_organization_id
     OR NEW.region IS DISTINCT FROM OLD.region
     OR NEW.granted_by IS DISTINCT FROM OLD.granted_by
     OR NEW.granted_at IS DISTINCT FROM OLD.granted_at THEN
    RAISE EXCEPTION 'La organización, la región y el otorgamiento de una relación no se cambian.'
      USING ERRCODE = 'check_violation', TABLE = TG_TABLE_NAME,
            CONSTRAINT = 'regional_observation_inmutable';
  END IF;
  IF OLD.revoked_at IS NULL AND NEW.revoked_at = now()
     AND NEW.revoked_by IS NOT NULL AND NEW.revoked_by = public.vt_current_identity() THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Una relación de observación sólo se revoca, una vez, ahora y a nombre de quien la revoca.'
    USING ERRCODE = 'insufficient_privilege', TABLE = TG_TABLE_NAME,
          CONSTRAINT = 'regional_observation_solo_se_revoca';
END
$$;

COMMENT ON FUNCTION vt_regional_observation_valida() IS
  'La observadora es kind = estado, la región es la que ella declara (btrim), el sello es de la sesión '
  '(vt_current_identity(), now()), la relación no cambia y sólo se revoca una vez (0112, #355, I-29).';

ALTER FUNCTION vt_regional_observation_valida() OWNER TO vt_migrator;

DROP TRIGGER IF EXISTS regional_observation_valida ON regional_observation;
CREATE TRIGGER regional_observation_valida
  BEFORE INSERT OR UPDATE ON regional_observation
  FOR EACH ROW
  EXECUTE FUNCTION vt_regional_observation_valida();

-- ---------------------------------------------------------------------------
-- 1b. El tipo de una organización que observa no cambia mientras la relación
--     esté vigente. Lee `regional_observation` (forzada) con el inquilino de
--     la PROPIA organización, como la 0085 lee membership y need, y lo repone.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION vt_organization_tipo_no_cambia_si_observa()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_inquilino_previo text := current_setting('vt.organization_id', true);
  v_observa          boolean;
BEGIN
  IF NEW.kind IS NOT DISTINCT FROM OLD.kind THEN
    RETURN NEW;
  END IF;

  PERFORM set_config('vt.organization_id', OLD.id::text, true);
  SELECT EXISTS (SELECT 1 FROM public.regional_observation ro
                  WHERE ro.observer_organization_id = OLD.id AND ro.revoked_at IS NULL)
    INTO v_observa;
  PERFORM set_config('vt.organization_id', coalesce(v_inquilino_previo, ''), true);

  IF v_observa THEN
    RAISE EXCEPTION
      'El tipo de una organización no cambia mientras observe su región: revoca primero la relación de observación.'
      USING ERRCODE = 'check_violation',
            CONSTRAINT = 'organization_tipo_no_cambia_si_observa',
            TABLE = 'organization',
            COLUMN = 'kind';
  END IF;
  RETURN NEW;
END
$$;

COMMENT ON FUNCTION vt_organization_tipo_no_cambia_si_observa() IS
  'Disparador de organization (#355, I-29; CONTRA O-2): kind no cambia mientras la organización tenga '
  'una regional_observation vigente. Lee con el inquilino de la propia organización, que fija y repone '
  'dentro de la transacción, porque regional_observation lleva RLS forzada (como la 0085).';

ALTER FUNCTION vt_organization_tipo_no_cambia_si_observa() OWNER TO vt_migrator;

DROP TRIGGER IF EXISTS organization_tipo_no_cambia_si_observa ON organization;
CREATE TRIGGER organization_tipo_no_cambia_si_observa
  BEFORE UPDATE OF kind ON organization
  FOR EACH ROW EXECUTE FUNCTION vt_organization_tipo_no_cambia_si_observa();

-- ---------------------------------------------------------------------------
-- 2. La regla de lectura, en un solo sitio.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION vt_empresas_que_observa()
RETURNS uuid[]
LANGUAGE sql STABLE AS $$
  SELECT CASE
    WHEN current_setting('vt.alcance', true) IS DISTINCT FROM 'observacion'
      THEN '{}'::uuid[]
    ELSE COALESCE((
      SELECT array_agg(duena.id)
        FROM organization lectora
        JOIN organization duena ON duena.id <> lectora.id
       WHERE lectora.id = NULLIF(current_setting('vt.organization_id', true), '')::uuid
         AND lectora.kind = 'estado'
         AND duena.kind = 'empresa'
         AND NULLIF(btrim(duena.region), '') IS NOT NULL
         AND EXISTS (
           SELECT 1
             FROM regional_observation ro
            WHERE ro.observer_organization_id = lectora.id
              AND ro.revoked_at IS NULL
              AND lower(btrim(ro.region)) = lower(btrim(duena.region)))
    ), '{}'::uuid[])
  END
$$;

COMMENT ON FUNCTION vt_empresas_que_observa() IS
  'Empresas cuyas necesidades convertidas lee el inquilino como observador de su región (#355, I-29). '
  'Vacío salvo que el API declare vt.alcance = observacion, el inquilino sea kind = estado y tenga una '
  'regional_observation vigente cuya región fijada coincida (lower/btrim) con la región declarada de la '
  'empresa. De invocador: lee regional_observation con su RLS y organization, que no la lleva.';

ALTER FUNCTION vt_empresas_que_observa() OWNER TO vt_migrator;
GRANT EXECUTE ON FUNCTION vt_empresas_que_observa() TO vt_app_runtime;

-- ---------------------------------------------------------------------------
-- 3. `need`: sólo lectura, sólo lo convertido, sólo de una empresa de la región observada.
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS need_convertida_la_lee_quien_observa_su_region ON need;
CREATE POLICY need_convertida_la_lee_quien_observa_su_region ON need
  FOR SELECT
  USING (
    status = 'converted'
    AND organization_id = ANY ((SELECT vt_empresas_que_observa())::uuid[])
  );

-- ---------------------------------------------------------------- postcondición
-- Por VALORES EXACTOS (nada de LIKE). Lee el catálogo; no lee filas.
DO $post$
DECLARE
  rel regclass := 'public.regional_observation'::regclass;
  f   regprocedure := to_regprocedure('public.vt_empresas_que_observa()');
  t   regprocedure := to_regprocedure('public.vt_regional_observation_valida()');
  n   int;
BEGIN
  IF NOT (SELECT c.relrowsecurity AND c.relforcerowsecurity FROM pg_class c WHERE c.oid = rel)
     OR NOT (SELECT c.relrowsecurity AND c.relforcerowsecurity FROM pg_class c WHERE c.oid = 'public.need'::regclass) THEN
    RAISE EXCEPTION '0112: postcondición: regional_observation o need no tienen la RLS habilitada y forzada.';
  END IF;

  IF (SELECT string_agg(a.attname || ':' || format_type(a.atttypid, a.atttypmod) || ':' || a.attnotnull, ',' ORDER BY a.attnum)
        FROM pg_attribute a WHERE a.attrelid = rel AND a.attnum > 0 AND NOT a.attisdropped)
     IS DISTINCT FROM 'id:uuid:true,observer_organization_id:uuid:true,region:text:true,granted_by:uuid:true,granted_at:timestamp with time zone:true,revoked_by:uuid:false,revoked_at:timestamp with time zone:false' THEN
    RAISE EXCEPTION '0112: postcondición: las columnas de regional_observation no son las siete escritas.';
  END IF;

  IF (SELECT string_agg(k.conname || '=' || pg_get_constraintdef(k.oid), ' | ' ORDER BY k.conname)
        FROM pg_constraint k WHERE k.conrelid = rel AND k.contype <> 'n')
     IS DISTINCT FROM
       'regional_observation_granted_by_fkey=FOREIGN KEY (granted_by) REFERENCES vt_identity(id)'
       || ' | regional_observation_observer_organization_id_fkey=FOREIGN KEY (observer_organization_id) REFERENCES organization(id)'
       || ' | regional_observation_pkey=PRIMARY KEY (id)'
       || ' | regional_observation_region_declarada=CHECK (((region = btrim(region)) AND ((char_length(region) >= 1) AND (char_length(region) <= 120))))'
       || ' | regional_observation_revocacion_completa=CHECK (((revoked_at IS NULL) = (revoked_by IS NULL)))'
       || ' | regional_observation_revocada_despues=CHECK (((revoked_at IS NULL) OR (revoked_at >= granted_at)))'
       || ' | regional_observation_revoked_by_fkey=FOREIGN KEY (revoked_by) REFERENCES vt_identity(id)' THEN
    RAISE EXCEPTION '0112: postcondición: las restricciones de regional_observation no son las escritas.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_indexes i
                  WHERE i.schemaname = 'public' AND i.tablename = 'regional_observation'
                    AND i.indexname = 'regional_observation_una_vigente'
                    AND i.indexdef = 'CREATE UNIQUE INDEX regional_observation_una_vigente ON public.regional_observation USING btree (observer_organization_id) WHERE (revoked_at IS NULL)') THEN
    RAISE EXCEPTION '0112: postcondición: no está el índice único de una relación vigente por organización.';
  END IF;

  -- Las cuatro políticas, exactas y únicas.
  IF (SELECT string_agg(p.polname || ':' || p.polcmd::text || ':' || p.polpermissive || ':' || p.polroles::text
                        || ':' || COALESCE(pg_get_expr(p.polqual, p.polrelid), '-')
                        || ':' || COALESCE(pg_get_expr(p.polwithcheck, p.polrelid), '-'), ' | ' ORDER BY p.polname)
        FROM pg_policy p WHERE p.polrelid = rel)
     IS DISTINCT FROM
       'regional_observation_la_lee_su_observadora:r:true:{0}:(observer_organization_id = vt_current_org()):-'
       || ' | regional_observation_se_lee_en_plataforma:r:true:{0}:vt_alcance_de_plataforma():-'
       || ' | regional_observation_se_otorga_en_plataforma:a:true:{0}:-:vt_alcance_de_plataforma()'
       || ' | regional_observation_se_revoca_en_plataforma:w:true:{0}:vt_alcance_de_plataforma():vt_alcance_de_plataforma()' THEN
    RAISE EXCEPTION '0112: postcondición: las políticas de regional_observation no son exactamente las cuatro escritas.';
  END IF;

  -- Privilegios de la aplicación: leer, otorgar y revocar; nada más.
  IF NOT has_table_privilege('vt_app_runtime', rel, 'SELECT')
     OR NOT has_table_privilege('vt_app_runtime', rel, 'INSERT')
     OR has_table_privilege('vt_app_runtime', rel, 'UPDATE')
     OR has_table_privilege('vt_app_runtime', rel, 'DELETE')
     OR has_table_privilege('vt_app_runtime', rel, 'TRUNCATE')
     OR NOT has_column_privilege('vt_app_runtime', rel, 'revoked_at', 'UPDATE')
     OR NOT has_column_privilege('vt_app_runtime', rel, 'revoked_by', 'UPDATE')
     OR has_column_privilege('vt_app_runtime', rel, 'region', 'UPDATE')
     OR has_column_privilege('vt_app_runtime', rel, 'observer_organization_id', 'UPDATE')
     OR has_column_privilege('vt_app_runtime', rel, 'granted_by', 'UPDATE')
     OR has_column_privilege('vt_app_runtime', rel, 'granted_at', 'UPDATE') THEN
    RAISE EXCEPTION '0112: postcondición: vt_app_runtime no tiene exactamente SELECT, INSERT y UPDATE de revoked_at y revoked_by sobre regional_observation.';
  END IF;

  -- El disparador, exacto y único de usuario.
  IF t IS NULL
     OR (SELECT count(*) FROM pg_trigger x WHERE x.tgrelid = rel AND NOT x.tgisinternal) <> 1
     OR NOT EXISTS (SELECT 1 FROM pg_trigger x
                  WHERE x.tgrelid = rel AND x.tgname = 'regional_observation_valida' AND NOT x.tgisinternal
                    AND x.tgenabled = 'O' AND x.tgfoid = t
                    AND pg_get_triggerdef(x.oid) =
                        'CREATE TRIGGER regional_observation_valida BEFORE INSERT OR UPDATE ON public.regional_observation FOR EACH ROW EXECUTE FUNCTION vt_regional_observation_valida()') THEN
    RAISE EXCEPTION '0112: postcondición: el disparador regional_observation_valida no existe, está apagado, no es el único de usuario o no es exactamente el escrito.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_proc p
                  WHERE p.oid = t AND p.prolang = (SELECT oid FROM pg_language WHERE lanname = 'plpgsql')
                    AND NOT p.prosecdef AND p.proconfig IS NULL
                    AND md5(p.prosrc) = '11b46a944410a7af78de697f66bbfef2') THEN
    RAISE EXCEPTION '0112: postcondición: la función vt_regional_observation_valida no es exactamente la escrita (cuerpo o forma).';
  END IF;

  -- El tipo de quien observa no cambia (1b): el disparador de organization,
  -- exacto, y el de la 0085 sigue en su sitio con su función.
  IF NOT EXISTS (SELECT 1 FROM pg_trigger x
                  WHERE x.tgrelid = 'public.organization'::regclass
                    AND x.tgname = 'organization_tipo_no_cambia_si_observa' AND NOT x.tgisinternal
                    AND x.tgenabled = 'O'
                    AND x.tgfoid = 'public.vt_organization_tipo_no_cambia_si_observa()'::regprocedure
                    AND pg_get_triggerdef(x.oid) =
                        'CREATE TRIGGER organization_tipo_no_cambia_si_observa BEFORE UPDATE OF kind ON public.organization FOR EACH ROW EXECUTE FUNCTION vt_organization_tipo_no_cambia_si_observa()')
     OR NOT EXISTS (SELECT 1 FROM pg_proc p
                  WHERE p.oid = 'public.vt_organization_tipo_no_cambia_si_observa()'::regprocedure
                    AND p.prolang = (SELECT oid FROM pg_language WHERE lanname = 'plpgsql')
                    AND NOT p.prosecdef AND p.proconfig = '{"search_path=pg_catalog, public, pg_temp"}'::text[]
                    AND md5(p.prosrc) = '05de991ec4aecfef8b4a609bfa03df72') THEN
    RAISE EXCEPTION '0112: postcondición: el disparador organization_tipo_no_cambia_si_observa no existe, está apagado o no es exactamente el escrito (cuerpo o forma).';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger x
                  WHERE x.tgrelid = 'public.organization'::regclass
                    AND x.tgname = 'organization_tipo_no_cambia_con_historia' AND NOT x.tgisinternal
                    AND x.tgenabled = 'O'
                    AND x.tgfoid = 'public.vt_organization_tipo_no_cambia_con_historia()'::regprocedure) THEN
    RAISE EXCEPTION '0112: postcondición: el disparador de la 0085 organization_tipo_no_cambia_con_historia no está encendido con su función.';
  END IF;

  -- La regla: de invocador, STABLE, ejecutable por la aplicación y exacta.
  IF f IS NULL OR NOT EXISTS (SELECT 1 FROM pg_proc p
                  WHERE p.oid = f AND p.prolang = (SELECT oid FROM pg_language WHERE lanname = 'sql')
                    AND p.provolatile = 's' AND NOT p.prosecdef AND p.proconfig IS NULL
                    AND p.prorettype = 'uuid[]'::regtype
                    AND md5(p.prosrc) = 'f7f50b40011504f425cda5f4540b063c') THEN
    RAISE EXCEPTION '0112: postcondición: la función vt_empresas_que_observa no es exactamente la escrita (STABLE, de invocador, cuerpo).';
  END IF;
  IF NOT has_function_privilege('vt_app_runtime', f, 'EXECUTE') THEN
    RAISE EXCEPTION '0112: postcondición: vt_app_runtime no puede ejecutar vt_empresas_que_observa: toda lectura de need fallaría.';
  END IF;

  -- La política nueva de need, exacta.
  IF NOT EXISTS (SELECT 1 FROM pg_policy p
                  WHERE p.polrelid = 'public.need'::regclass
                    AND p.polname = 'need_convertida_la_lee_quien_observa_su_region'
                    AND p.polcmd = 'r' AND p.polpermissive AND p.polroles = '{0}'::oid[]
                    AND p.polwithcheck IS NULL
                    AND pg_get_expr(p.polqual, p.polrelid) = '((status = ''converted''::text) AND (organization_id = ANY (( SELECT vt_empresas_que_observa() AS vt_empresas_que_observa)::uuid[])))') THEN
    RAISE EXCEPTION '0112: postcondición: la política need_convertida_la_lee_quien_observa_su_region no es la escrita (sólo lectura, sin WITH CHECK, converted y la regla).';
  END IF;

  -- La regla sólo la usa ESA política: ninguna otra (de need o de una hija)
  -- depende de la función. Por el catálogo de dependencias, no por texto.
  SELECT count(*) INTO n
    FROM pg_depend d JOIN pg_policy p ON p.oid = d.objid
   WHERE d.classid = 'pg_policy'::regclass AND d.refclassid = 'pg_proc'::regclass AND d.refobjid = f
     AND NOT (p.polrelid = 'public.need'::regclass AND p.polname = 'need_convertida_la_lee_quien_observa_su_region');
  IF n <> 0 THEN
    RAISE EXCEPTION '0112: postcondición: % política(s) más usan vt_empresas_que_observa: ninguna hija se abre.', n;
  END IF;

  -- La de escritura de need no se tocó.
  IF NOT EXISTS (SELECT 1 FROM pg_policy p
                  WHERE p.polrelid = 'public.need'::regclass AND p.polname = 'need_tenant_isolation'
                    AND p.polcmd = '*' AND p.polpermissive
                    AND pg_get_expr(p.polqual, p.polrelid) = '(organization_id = vt_current_org())'
                    AND pg_get_expr(p.polwithcheck, p.polrelid) = '(organization_id = vt_current_org())') THEN
    RAISE EXCEPTION '0112: postcondición: need_tenant_isolation ya no es la política de la 0003.';
  END IF;
END
$post$;

COMMIT;
