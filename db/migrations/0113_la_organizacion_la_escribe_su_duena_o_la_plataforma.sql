-- =============================================================================
-- 0113 — la ficha de una organización la escribe la PROPIA organización, y
--        sólo en lo que es suyo; la autoridad (nombre legal, tipo, región) y el
--        alta, sólo la administración de la plataforma (#388, O-1 del CONTRA
--        de #355).
--
-- ─── QUÉ PASABA ─────────────────────────────────────────────────────────────
-- `organization` no lleva RLS (es el directorio y se lee entre organizaciones
-- a propósito, 0050) y `vt_app_runtime` tenía `UPDATE` sobre la tabla entera
-- (`0050_organizacion_ficha.sql:72`) e `INSERT` entero (`0010`). Medido en un
-- clon con 98 migraciones: una sesión de inquilino —el gobierno regional, con
-- su inquilino y sin alcance— cambiaba la `region` de una empresa ajena
-- (`UPDATE 1`, A1: la metía en su ventana de la 0112) y el `kind` de una
-- organización ajena sin historia (A2). La región la leen las reglas de la
-- 0081, la 0083/0092/0093 y la 0112, y el tipo, la 0085, la 0095 y la 0112: era
-- la segunda barrera que faltaba. Por el API no se llega (la región y el tipo
-- sólo los escribe `platform.admin`; la ficha propia no los admite).
--
-- ─── QUÉ ESCRIBE CADA QUIEN (medido el 15-10-2026 en `apps/api`) ────────────
--   · Ficha propia, `PATCH /organizations/mine` (organizations.controller.ts):
--     abbreviation, email, website, description, comuna_cut y updated_at, de
--     `ctx.organizationId` y desde esta pieza con el inquilino de esa misma
--     organización (antes corría sin inquilino).
--   · Administración, `PATCH /admin/organizations/:id`: además legal_name,
--     kind y region, de cualquier organización; `POST /admin/organizations` y
--     `/import`: el alta (legal_name, kind, comuna_cut). Desde esta pieza, las
--     tres con el alcance de plataforma (`vt_alcance_de_plataforma()`, 0075).
--   · Nadie más en el API: ni el ingreso JIT, ni las herramientas, ni los
--     servicios. Los guiones de datos (`scripts/datos/359-*`), las semillas y
--     las pruebas escriben como propietario o superusuario.
--   · DELETE y TRUNCATE: la aplicación no los tiene (desde la 0003) y siguen así.
--
-- ─── QUÉ HACE ───────────────────────────────────────────────────────────────
-- 1. Privilegios por columna para `vt_app_runtime` (y quien actúa como él):
--      INSERT (legal_name, kind, comuna_cut)                — el alta del API;
--      UPDATE (legal_name, kind, region, abbreviation, email, website,
--              description, comuna_cut, updated_at)          — la ficha.
--    Fuera para siempre de la aplicación: id, ecosystem_id, created_at y
--    busqueda (generada).
-- 2. Disparador `organization_la_escribe_su_duena_o_la_plataforma`
--    (BEFORE INSERT OR UPDATE, por fila), para toda sesión que no sea el
--    propietario de la tabla ni un superusuario:
--      · con el alcance de plataforma verificado, pasa (es la administración);
--      · el alta sin ese alcance → 42501 `organization_la_da_de_alta_la_plataforma`;
--      · reescribir una organización que no es la del inquilino (o sin
--        inquilino) → 42501 `organization_solo_la_propia`, declare el alcance
--        que declare (`region`, `observacion`, `admisibilidad`, `matching`,
--        `invitacion`);
--      · la propia que cambia su nombre legal, su tipo o su región (o id,
--        ecosystem_id, created_at) → 42501 `organization_autoridad_de_la_plataforma`.
--    Se llama con «la» para que corra ANTES que los dos de la 0085 y la 0112
--    (los BEFORE corren por orden alfabético): el intento de un inquilino se
--    rechaza por autoridad, no por historia.
--
-- ─── POR QUÉ NO RLS EN `organization` ───────────────────────────────────────
-- La tabla se lee entre organizaciones a propósito (directorio, 0050), y las
-- reglas de la 0081/0083/0092/0095/0112 la leen como quien consulta: la 0112
-- aborta si `organization` lleva RLS. Habilitarla obligaría a una política
-- `FOR SELECT USING (true)` para no romper esas lecturas. Privilegio por
-- columna + disparador cierra la escritura sin tocar ninguna lectura.
--
-- ─── POR QUÉ SE EXIME AL PROPIETARIO Y AL SUPERUSUARIO ──────────────────────
-- Son el mantenimiento (migraciones, `scripts/datos/359-*`, semillas, ensayos).
-- La aplicación no es ninguno de los dos: la cable trampa de abajo y la
-- postcondición abortan si `vt_app_runtime`, o un rol que actúe como él (el de
-- login del API), es superusuario, tiene BYPASSRLS o es miembro del propietario
-- (A8 de la 0106). Sin esa exención, el dueño no podría corregir un tipo a mano
-- con su recibo, que es lo que exige el runbook.
--
-- ─── LO QUE NO CIERRA ───────────────────────────────────────────────────────
--   · `comuna_cut` sigue siendo de la ficha propia (la organización declara su
--     comuna, organizations.controller.ts). Ninguna política de RLS la lee,
--     pero la APLICACIÓN sí: para la afinidad territorial del matching
--     (`match.service.ts:640-648`) y para el umbral territorial de la red
--     (`umbral-territorial.ts:68`). Que una organización declare otra comuna
--     mueve lo que esas lecturas le atribuyen. No es una regresión (antes de la
--     0113 también la escribía cualquiera); si debe pasar a la lista de
--     autoridad es una decisión aparte (CONTRA de #388, O-3).
--   · `updated_at` lo pone el API (NOW()); la base no lo fija.
--   · No ata al propietario (ADR-042).
--
-- ─── PRODUCCIÓN: EL API ANTES QUE LA MIGRACIÓN ──────────────────────────────
-- EXCEPCIÓN al orden general (migraciones → API): **se despliega primero el
-- API de #388 y después se aplica la 0113.** El API de #388 funciona igual
-- sobre la base sin la 0113 (medido en el CONTRA); el API anterior sobre la
-- base migrada da 500 en cuatro rutas:
--   · PATCH /organizations/mine            (escribía sin inquilino);
--   · POST  /admin/organizations           (sin alcance de plataforma);
--   · POST  /admin/organizations/import    con aplicar=1 (ídem);
--   · PATCH /admin/organizations/:id       (ídem).
-- No toca filas. Va RETENIDA detrás de la 0112 (`RETENIDAS.txt`), con el paso 0
-- (D12) del runbook.
--
-- ─── CÓMO SE REVIERTE (como propietario; no se pierde ningún dato) ──────────
--   DROP TRIGGER IF EXISTS organization_la_escribe_su_duena_o_la_plataforma ON organization;
--   DROP FUNCTION IF EXISTS vt_organization_la_escribe_su_duena_o_la_plataforma();
--   GRANT INSERT, UPDATE ON organization TO vt_app_runtime;
-- El GRANT de tabla devuelve el privilegio; las concesiones por columna de
-- esta migración quedan en `attacl` (redundantes: no abren nada más). Para
-- dejar el catálogo como antes, además, `REVOKE INSERT, UPDATE ON organization
-- FROM vt_app_runtime` ANTES del GRANT de tabla (retira las de columna).
--
-- Idempotente: el REVOKE a nivel de tabla retira también los privilegios por
-- columna, los GRANT dejan siempre las mismas listas, CREATE OR REPLACE y
-- DROP TRIGGER IF EXISTS antes del CREATE TRIGGER.
-- =============================================================================

BEGIN;

SET LOCAL lock_timeout = '10s';

-- ---------------------------------------------------------------------------
-- 0. Cable trampa: propietario de `organization`; sin RLS (las reglas la leen
--    entera); sólo los disparadores de usuario conocidos; la función de
--    plataforma existe; y nadie que actúe como la aplicación es superusuario,
--    tiene BYPASSRLS o es miembro del propietario (la exención de abajo sería
--    su puerta).
-- ---------------------------------------------------------------------------
DO $propietario$
DECLARE
  rel     regclass := to_regclass('public.organization');
  dueno   oid;
  otros   text;
  puertas text;
BEGIN
  IF rel IS NULL THEN
    RAISE EXCEPTION '0113: no existe public.organization.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'vt_app_runtime') THEN
    RAISE EXCEPTION '0113: no existe el rol vt_app_runtime.';
  END IF;
  SELECT c.relowner INTO dueno FROM pg_class c WHERE c.oid = rel;
  IF NOT (pg_has_role(current_user, dueno, 'USAGE')
          OR (SELECT r.rolsuper FROM pg_roles r WHERE r.rolname = current_user)) THEN
    RAISE EXCEPTION USING
      ERRCODE = 'insufficient_privilege',
      MESSAGE = format('0113: %s no es propietario de: organization (de %s).', current_user, pg_get_userbyid(dueno)),
      HINT    = 'Un REVOKE de quien no es propietario no revoca nada y no da error. La aplica el '
                'propietario de la tabla o un superusuario, a mano y con su recibo (runbook de migraciones, §4.2).';
  END IF;

  IF (SELECT c.relrowsecurity OR c.relforcerowsecurity FROM pg_class c WHERE c.oid = rel) THEN
    RAISE EXCEPTION '0113: organization lleva RLS: esta migración se escribió para el directorio sin RLS (0050, 0112). Se mide otra vez antes de aplicar.';
  END IF;

  SELECT string_agg(t.tgname, ', ' ORDER BY t.tgname) INTO otros
    FROM pg_trigger t
   WHERE t.tgrelid = rel AND NOT t.tgisinternal
     AND t.tgname NOT IN ('organization_tipo_no_cambia_con_historia',
                          'organization_tipo_no_cambia_si_observa',
                          'organization_la_escribe_su_duena_o_la_plataforma');
  IF otros IS NOT NULL THEN
    RAISE EXCEPTION '0113: organization tiene disparadores de usuario que esta migración no conoce: %. Se mide otra vez antes de aplicar.', otros;
  END IF;

  IF to_regprocedure('public.vt_alcance_de_plataforma()') IS NULL
     OR to_regprocedure('public.vt_current_org()') IS NULL THEN
    RAISE EXCEPTION '0113: faltan vt_alcance_de_plataforma() (0075) o vt_current_org() (0003).';
  END IF;

  WITH RECURSIVE miembros(oid) AS (
    SELECT r.oid FROM pg_roles r WHERE r.rolname = 'vt_app_runtime'
    UNION
    SELECT am.member FROM pg_auth_members am JOIN miembros m ON am.roleid = m.oid
  )
  SELECT string_agg(r.rolname, ', ' ORDER BY r.rolname) INTO puertas
    FROM miembros m JOIN pg_roles r ON r.oid = m.oid
   WHERE r.rolsuper OR r.rolbypassrls OR pg_has_role(r.oid, dueno, 'MEMBER');
  IF puertas IS NOT NULL THEN
    RAISE EXCEPTION '0113: actúan como vt_app_runtime y son superusuario, tienen BYPASSRLS o son miembros del propietario de organization: %. La exención del mantenimiento sería su puerta.', puertas;
  END IF;
END
$propietario$;

-- ---------------------------------------------------------------------------
-- 1. Los privilegios.
-- ---------------------------------------------------------------------------
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON organization FROM vt_app_runtime;

GRANT INSERT (legal_name, kind, comuna_cut) ON organization TO vt_app_runtime;
GRANT UPDATE (legal_name, kind, region, abbreviation, email, website, description, comuna_cut, updated_at)
  ON organization TO vt_app_runtime;

-- ---------------------------------------------------------------------------
-- 2. El disparador. De invocador: `current_user` es quien escribe.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION vt_organization_la_escribe_su_duena_o_la_plataforma()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_mantenimiento boolean;
BEGIN
  SELECT r.rolsuper OR pg_has_role(r.oid, c.relowner, 'USAGE') INTO v_mantenimiento
    FROM pg_roles r, pg_class c
   WHERE r.rolname = current_user AND c.oid = TG_RELID;
  IF v_mantenimiento THEN
    RETURN NEW;
  END IF;

  IF public.vt_alcance_de_plataforma() THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    RAISE EXCEPTION 'Una organización la da de alta la administración de la plataforma.'
      USING ERRCODE = 'insufficient_privilege', TABLE = 'organization',
            CONSTRAINT = 'organization_la_da_de_alta_la_plataforma';
  END IF;

  IF public.vt_current_org() IS NULL OR OLD.id IS DISTINCT FROM public.vt_current_org() THEN
    RAISE EXCEPTION 'Una organización sólo edita su propia ficha.'
      USING ERRCODE = 'insufficient_privilege', TABLE = 'organization',
            CONSTRAINT = 'organization_solo_la_propia';
  END IF;

  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.legal_name IS DISTINCT FROM OLD.legal_name
     OR NEW.kind IS DISTINCT FROM OLD.kind
     OR NEW.region IS DISTINCT FROM OLD.region
     OR NEW.ecosystem_id IS DISTINCT FROM OLD.ecosystem_id
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'El nombre legal, el tipo y la región de una organización los cambia la administración de la plataforma.'
      USING ERRCODE = 'insufficient_privilege', TABLE = 'organization',
            CONSTRAINT = 'organization_autoridad_de_la_plataforma';
  END IF;
  RETURN NEW;
END
$$;

COMMENT ON FUNCTION vt_organization_la_escribe_su_duena_o_la_plataforma() IS
  'Disparador de organization (0113, #388): fuera del propietario y del superusuario, el alta y el nombre '
  'legal, el tipo y la región sólo con vt_alcance_de_plataforma(); con el inquilino, la propia organización '
  'edita el resto de su ficha y ninguna ajena, declare el alcance que declare.';

ALTER FUNCTION vt_organization_la_escribe_su_duena_o_la_plataforma() OWNER TO vt_migrator;

DROP TRIGGER IF EXISTS organization_la_escribe_su_duena_o_la_plataforma ON organization;
CREATE TRIGGER organization_la_escribe_su_duena_o_la_plataforma
  BEFORE INSERT OR UPDATE ON organization
  FOR EACH ROW EXECUTE FUNCTION vt_organization_la_escribe_su_duena_o_la_plataforma();

-- ---------------------------------------------------------------- postcondición
-- Por VALORES EXACTOS (nada de LIKE). Lee el catálogo; no lee filas.
DO $post$
DECLARE
  rel         regclass := 'public.organization'::regclass;
  f           regprocedure := to_regprocedure('public.vt_organization_la_escribe_su_duena_o_la_plataforma()');
  en_alta     constant text[] := ARRAY['legal_name','kind','comuna_cut'];
  en_ficha    constant text[] := ARRAY['legal_name','kind','region','abbreviation','email','website',
                                       'description','comuna_cut','updated_at'];
  cerradas    constant text[] := ARRAY['id','ecosystem_id','created_at','busqueda'];
  escritura   constant text[] := ARRAY['INSERT','UPDATE','DELETE','TRUNCATE'];
  sin_clasificar text;
  publicos       text;
  rol            record;
  col            record;
  fallos         text := '';
BEGIN
  SELECT string_agg(a.attname, ', ' ORDER BY a.attnum) INTO sin_clasificar
    FROM pg_attribute a
   WHERE a.attrelid = rel AND a.attnum > 0 AND NOT a.attisdropped
     AND a.attname <> ALL (en_ficha || cerradas);
  IF sin_clasificar IS NOT NULL THEN
    RAISE EXCEPTION '0113: postcondición: columnas de organization sin clasificar: %. Cada columna se declara de la ficha o cerrada.', sin_clasificar;
  END IF;
  IF (SELECT count(*) FROM pg_attribute a
       WHERE a.attrelid = rel AND a.attnum > 0 AND NOT a.attisdropped
         AND a.attname = ANY (en_ficha || cerradas)) <> cardinality(en_ficha || cerradas) THEN
    RAISE EXCEPTION '0113: postcondición: organization no tiene alguna de las columnas clasificadas.';
  END IF;

  IF (SELECT c.relrowsecurity OR c.relforcerowsecurity FROM pg_class c WHERE c.oid = rel) THEN
    RAISE EXCEPTION '0113: postcondición: organization lleva RLS.';
  END IF;

  -- PUBLIC: ningún privilegio de escritura, ni de tabla ni de columna.
  SELECT string_agg(DISTINCT p.donde || ' ' || p.privilegio, ', ') INTO publicos
    FROM (
      SELECT 'organization'::text AS donde, e.privilege_type AS privilegio
        FROM pg_class c, aclexplode(c.relacl) e
       WHERE c.oid = rel AND e.grantee = 0 AND e.privilege_type = ANY (escritura)
      UNION ALL
      SELECT 'organization.' || a.attname, e.privilege_type
        FROM pg_attribute a, aclexplode(a.attacl) e
       WHERE a.attrelid = rel AND a.attnum > 0 AND NOT a.attisdropped
         AND e.grantee = 0 AND e.privilege_type = ANY (escritura)
    ) p;
  IF publicos IS NOT NULL THEN
    fallos := fallos || format(' [PUBLIC tiene %s]', publicos);
  END IF;

  -- Quién concedió (CONTRA de #388, O-4): toda entrada de escritura de
  -- `vt_app_runtime` o de un rol que actúa como él, de tabla o de columna, la
  -- concedió el propietario (lo que concedió otro, el propietario no lo
  -- revoca); y `vt_app` no tiene ninguna entrada directa (lo suyo le llega por
  -- ser miembro de `vt_app_runtime`).
  WITH RECURSIVE miembros(oid) AS (
    SELECT r.oid FROM pg_roles r WHERE r.rolname = 'vt_app_runtime'
    UNION
    SELECT am.member FROM pg_auth_members am JOIN miembros m ON am.roleid = m.oid
  ), entradas AS (
    SELECT 'organization'::text AS donde, e.grantee, e.grantor, e.privilege_type AS privilegio, c.relowner AS dueno
      FROM pg_class c, aclexplode(c.relacl) e
     WHERE c.oid = rel
    UNION ALL
    SELECT 'organization.' || a.attname, e.grantee, e.grantor, e.privilege_type, c.relowner
      FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid, aclexplode(a.attacl) e
     WHERE a.attrelid = rel AND a.attnum > 0 AND NOT a.attisdropped
  )
  SELECT string_agg(DISTINCT format('%s %s a %s concedido por %s', x.donde, x.privilegio,
                                    pg_get_userbyid(x.grantee), pg_get_userbyid(x.grantor)), ', ') INTO publicos
    FROM entradas x
   WHERE x.grantee IN (SELECT oid FROM miembros)
     AND x.privilegio = ANY (escritura) AND x.grantor <> x.dueno;
  IF publicos IS NOT NULL THEN
    fallos := fallos || format(' [concedido por quien no es el propietario: %s]', publicos);
  END IF;
  SELECT string_agg(DISTINCT x.donde || ' ' || x.privilegio, ', ') INTO publicos
    FROM (
      SELECT 'organization'::text AS donde, e.privilege_type AS privilegio
        FROM pg_class c, aclexplode(c.relacl) e
       WHERE c.oid = rel AND e.grantee = (SELECT oid FROM pg_roles WHERE rolname = 'vt_app')
      UNION ALL
      SELECT 'organization.' || a.attname, e.privilege_type
        FROM pg_attribute a, aclexplode(a.attacl) e
       WHERE a.attrelid = rel AND a.attnum > 0 AND NOT a.attisdropped
         AND e.grantee = (SELECT oid FROM pg_roles WHERE rolname = 'vt_app')
    ) x;
  IF publicos IS NOT NULL THEN
    fallos := fallos || format(' [vt_app tiene entradas directas: %s]', publicos);
  END IF;

  -- `vt_app_runtime` y todo rol que actúe como él: exactamente las listas.
  FOR rol IN
    WITH RECURSIVE miembros(oid) AS (
      SELECT r.oid FROM pg_roles r WHERE r.rolname = 'vt_app_runtime'
      UNION
      SELECT am.member FROM pg_auth_members am JOIN miembros m ON am.roleid = m.oid
    )
    SELECT r.oid, r.rolname, r.rolsuper, r.rolbypassrls,
           pg_has_role(r.oid, (SELECT relowner FROM pg_class WHERE oid = rel), 'MEMBER') AS dueno
      FROM miembros m JOIN pg_roles r ON r.oid = m.oid
     ORDER BY r.rolname
  LOOP
    IF rol.rolsuper OR rol.rolbypassrls OR rol.dueno THEN
      fallos := fallos || format(' [%s, que es o actúa como vt_app_runtime, es superusuario, BYPASSRLS o miembro del propietario]', rol.rolname);
      CONTINUE;
    END IF;
    IF NOT has_table_privilege(rol.oid, rel, 'SELECT') THEN
      fallos := fallos || format(' [%s perdió SELECT sobre organization]', rol.rolname);
    END IF;
    IF has_table_privilege(rol.oid, rel, 'INSERT') OR has_table_privilege(rol.oid, rel, 'UPDATE')
       OR has_table_privilege(rol.oid, rel, 'DELETE') OR has_table_privilege(rol.oid, rel, 'TRUNCATE') THEN
      fallos := fallos || format(' [%s conserva INSERT, UPDATE, DELETE o TRUNCATE sobre organization entera]', rol.rolname);
    END IF;
    FOR col IN
      SELECT a.attname::text AS nombre FROM pg_attribute a
       WHERE a.attrelid = rel AND a.attnum > 0 AND NOT a.attisdropped ORDER BY a.attnum
    LOOP
      IF has_column_privilege(rol.oid, rel, col.nombre, 'INSERT') <> (col.nombre = ANY (en_alta)) THEN
        fallos := fallos || format(' [%s INSERT(%s) = %s]', rol.rolname, col.nombre,
                                   has_column_privilege(rol.oid, rel, col.nombre, 'INSERT'));
      END IF;
      IF has_column_privilege(rol.oid, rel, col.nombre, 'UPDATE') <> (col.nombre = ANY (en_ficha)) THEN
        fallos := fallos || format(' [%s UPDATE(%s) = %s]', rol.rolname, col.nombre,
                                   has_column_privilege(rol.oid, rel, col.nombre, 'UPDATE'));
      END IF;
    END LOOP;
  END LOOP;

  IF fallos <> '' THEN
    RAISE EXCEPTION USING
      MESSAGE = '0113: postcondición: los privilegios de organization no son los declarados:' || fallos,
      HINT    = 'Mira quién concedió qué: \dp organization. Un privilegio concedido por otro rol con '
                'opción de concesión no lo revoca el propietario: lo revoca quien lo concedió.';
  END IF;

  -- El disparador, exacto, encendido y con su función exacta.
  IF f IS NULL
     OR NOT EXISTS (SELECT 1 FROM pg_trigger x
                  WHERE x.tgrelid = rel AND x.tgname = 'organization_la_escribe_su_duena_o_la_plataforma'
                    AND NOT x.tgisinternal AND x.tgenabled = 'O' AND x.tgfoid = f
                    AND pg_get_triggerdef(x.oid) =
                        'CREATE TRIGGER organization_la_escribe_su_duena_o_la_plataforma BEFORE INSERT OR UPDATE ON public.organization FOR EACH ROW EXECUTE FUNCTION vt_organization_la_escribe_su_duena_o_la_plataforma()') THEN
    RAISE EXCEPTION '0113: postcondición: el disparador organization_la_escribe_su_duena_o_la_plataforma no existe, está apagado o no es exactamente el escrito.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_proc p
                  WHERE p.oid = f AND p.prolang = (SELECT oid FROM pg_language WHERE lanname = 'plpgsql')
                    AND NOT p.prosecdef AND p.proconfig = '{"search_path=pg_catalog, public, pg_temp"}'::text[]
                    AND md5(p.prosrc) = '74d7e3c0d6ce8bcb06818cf6044f4845') THEN
    RAISE EXCEPTION '0113: postcondición: la función vt_organization_la_escribe_su_duena_o_la_plataforma no es exactamente la escrita (cuerpo o forma).';
  END IF;

  -- Los dos disparadores anteriores siguen encendidos con su función.
  IF (SELECT count(*) FROM pg_trigger x
       WHERE x.tgrelid = rel AND NOT x.tgisinternal AND x.tgenabled = 'O'
         AND ((x.tgname = 'organization_tipo_no_cambia_con_historia'
               AND x.tgfoid = 'public.vt_organization_tipo_no_cambia_con_historia()'::regprocedure)
           OR (x.tgname = 'organization_tipo_no_cambia_si_observa'
               AND x.tgfoid = 'public.vt_organization_tipo_no_cambia_si_observa()'::regprocedure))) <> 2
     OR (SELECT count(*) FROM pg_trigger x WHERE x.tgrelid = rel AND NOT x.tgisinternal) <> 3 THEN
    RAISE EXCEPTION '0113: postcondición: organization no tiene exactamente sus tres disparadores de usuario (0085, 0112 y éste) encendidos.';
  END IF;
END
$post$;

COMMIT;
