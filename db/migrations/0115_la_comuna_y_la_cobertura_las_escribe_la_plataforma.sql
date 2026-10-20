-- =============================================================================
-- 0115 — la COMUNA de una organización y su COBERTURA territorial las escribe
--        la administración de la plataforma, como su región (#391, interina
--        I-32; O-3 del CONTRA de #388).
--
-- ─── QUÉ PASABA ─────────────────────────────────────────────────────────────
-- La 0113 dejó `region` en la lista de autoridad del disparador de
-- `organization`, pero `comuna_cut` siguió en la ficha propia
-- (`0113:181`, la lista de autoridad no la nombra): con su inquilino, una
-- organización cambiaba su propia comuna (`UPDATE 1`). Y la RLS de
-- `organization_cobertura` (0062, políticas `cobertura_solo_la_propia_se_escribe`
-- y `cobertura_solo_la_propia_se_retira`) le dejaba declarar y retirar su
-- cobertura. Las dos cosas las lee la aplicación:
--   · la afinidad territorial del matching (`match.service.ts`, el término de
--     peso 0.35: `region` = Ñuble, o `comuna_cut` 16xxx, o una fila de
--     cobertura de la región 16);
--   · el umbral small-N del directorio por territorio
--     (`umbral-territorial.ts`, `enLaCelda`: domicilio, o domicilio y
--     cobertura).
-- Una organización que cambia su comuna o declara cobertura gana afinidad en
-- el matching de otra región, o entra en una celda del directorio y mueve su
-- conteo. Por el API no se llega hoy (`organization.manage` es sólo de la
-- plataforma desde #342, `policy.guard.ts`): era la segunda barrera que
-- faltaba. El CONTRA del concilio del 15-10 lo dijo: cerrar sólo la comuna da
-- un verde falso, porque la cobertura pesa igual.
--
-- ─── QUÉ DECIDE I-32 (acta `gobernanza/gates/CONCILIO_2026-10-15_ACTA_314_391_384.md` §2)
--   · `comuna_cut` pasa a la lista de autoridad del disparador de la 0113;
--   · escribir la cobertura pasa al alcance de plataforma;
--   · la LECTURA no cambia (se descartó dejar de leer la comuna: rompe la
--     paridad entre el listado y el umbral y quita afinidad legítima).
--
-- ─── QUÉ HACE ───────────────────────────────────────────────────────────────
-- 1. `vt_organization_la_escribe_su_duena_o_la_plataforma()` (0113), con
--    CREATE OR REPLACE: la misma función, con `comuna_cut` en la lista de
--    autoridad. Con el inquilino, la propia organización que cambia su comuna →
--    42501 `organization_autoridad_de_la_plataforma` (la misma restricción que
--    la región: el API ya la traduce a 403). El alta ya era sólo de la
--    plataforma (0113). El propietario y el superusuario siguen exentos (el
--    mantenimiento, como en la 0113).
-- 2. `organization_cobertura`: se retiran las dos políticas de escritura de la
--    0062 y se crean
--      `cobertura_la_declara_la_plataforma` FOR INSERT WITH CHECK (vt_alcance_de_plataforma())
--      `cobertura_la_retira_la_plataforma`  FOR DELETE USING      (vt_alcance_de_plataforma())
--    `cobertura_la_lee_cualquiera` (FOR SELECT) no se toca. Qué ve cada quien
--    al intentar escribir sin el alcance:
--      · INSERT → 42501 «new row violates row-level security policy» (WITH CHECK);
--      · DELETE → 0 filas y sin error: la RLS no rechaza un DELETE, lo filtra
--        (como ya pasaba con la cobertura ajena, `cobertura-territorial.sql` 4);
--      · UPDATE → 42501 por privilegio: la aplicación nunca tuvo UPDATE sobre la
--        tabla (0062: «una cobertura se declara o se retira»). Se revoca otra
--        vez, con TRUNCATE, por si una mano lo hubiera concedido.
--
-- ─── PRIVILEGIOS: NINGUNO SE QUITA, Y POR QUÉ ───────────────────────────────
-- `vt_app_runtime` conserva `UPDATE (comuna_cut)` e `INSERT (comuna_cut)` sobre
-- `organization` (0113) e `INSERT`, `DELETE` sobre `organization_cobertura`
-- (0062): la administración escribe por la MISMA aplicación, con el alcance de
-- plataforma (`PATCH /admin/organizations/:id`, `POST /admin/organizations`,
-- `PUT /organizations/mine/cobertura`). Quitar el privilegio la dejaría sin
-- poder corregir una comuna. La autoridad la pone el disparador y la política,
-- no el privilegio de columna, igual que para `region` desde la 0113.
--
-- ─── POR QUÉ NO SE EXIME AL PROPIETARIO EN LA COBERTURA ─────────────────────
-- `organization` no lleva RLS, y la 0113 exime al propietario dentro del
-- disparador. `organization_cobertura` lleva RLS FORZADA (ADR-043: la política
-- alcanza también al propietario), y la 0062 lo dejó así a propósito. Esta
-- migración no lo cambia: el mantenimiento declara la cobertura con el alcance
-- de plataforma, como los fixtures de las pruebas desde esta pieza.
--
-- ─── LO QUE NO CIERRA ───────────────────────────────────────────────────────
--   · La LECTURA de la comuna y de la cobertura sigue igual (I-32).
--   · Lo que ya se escribió antes no se corrige: no toca filas. Si una
--     organización ya se declaró otra comuna o una cobertura falsa, lo ve el
--     paso 0 sólo como recuento (D14) y lo corrige la administración.
--   · No ata al propietario ni al superusuario (ADR-042).
--
-- ─── #339 / LEARN-061 ───────────────────────────────────────────────────────
-- No lee ni toca filas al aplicarse: reemplaza una función y dos políticas, y
-- comprueba el catálogo. NO lleva `SET LOCAL row_security = off` (no lo
-- necesita).
--
-- ─── ORDEN Y CANDADOS ───────────────────────────────────────────────────────
-- EXIGE la 0113 (la función, exacta, o ya ésta: idempotente) y la 0062. Va
-- RETENIDA detrás de la 0113 (`RETENIDAS.txt`), con el paso 0 D14. En las bases
-- ya migradas queda DESPUÉS de la 0116 (su número es menor, pero se aplica
-- después): no cambia nada de lo que el cable trampa de la 0116 comprueba
-- (propietarios, RLS de `organization` y de las tablas del proceso, la regla de
-- la 0112, `challenge_tenant_isolation`, `collaboration_invitation_la_lee_su_duena`).
-- Candados, en este orden y con 10 s de espera:
--   · SHARE ROW EXCLUSIVE sobre `organization` (como la 0113: no frena
--     lecturas; mientras espera nadie escribe organizaciones);
--   · ACCESS EXCLUSIVE sobre `organization_cobertura` (lo exigen DROP y CREATE
--     POLICY; la leen el directorio territorial, el matching y el umbral: se
--     aplica en ventana sin tráfico).
-- Va con el API de #391, o después de él: el API anterior escribe la cobertura
-- con el inquilino y, con la base migrada, `PUT /organizations/mine/cobertura`
-- daría 500 (el INSERT lo rechaza la política); y `PATCH /organizations/mine`
-- con `comunaCut` daría 403 (ya traducido desde #388). El API de #391 funciona
-- igual sin la 0115 (declara el alcance de plataforma y la política vieja no lo
-- impide, porque además lleva el inquilino de la organización).
--
-- ─── CÓMO SE REVIERTE (otra migración, como propietario; no se pierde nada) ─
--   Volver a crear la función de la 0113 tal cual (md5 74d7e3c0d6ce8bcb06818cf6044f4845), y
--   DROP POLICY IF EXISTS cobertura_la_declara_la_plataforma ON organization_cobertura;
--   DROP POLICY IF EXISTS cobertura_la_retira_la_plataforma  ON organization_cobertura;
--   CREATE POLICY cobertura_solo_la_propia_se_escribe ON organization_cobertura
--     FOR INSERT WITH CHECK (organization_id = vt_current_org());
--   CREATE POLICY cobertura_solo_la_propia_se_retira ON organization_cobertura
--     FOR DELETE USING (organization_id = vt_current_org());
--
-- Idempotente: CREATE OR REPLACE, DROP POLICY IF EXISTS antes de cada CREATE
-- POLICY, REVOKE repetible; el cable trampa acepta la función de la 0113 o la
-- de esta migración, y las políticas de la 0062 o las de ésta.
-- =============================================================================

BEGIN;

SET LOCAL lock_timeout = '10s';

-- ---------------------------------------------------------------------------
-- 0. Cable trampa: propietario de las dos tablas; `organization` sin RLS y
--    `organization_cobertura` con RLS habilitada y forzada; los disparadores de
--    usuario de `organization`, los tres conocidos; la función de la 0113
--    exacta (o ya la de ésta); las políticas de la cobertura, las de la 0062
--    (o ya las de ésta) y ninguna más; y nadie que actúe como la aplicación es
--    superusuario, tiene BYPASSRLS o es miembro del propietario.
-- ---------------------------------------------------------------------------
DO $propietario$
DECLARE
  org     regclass := to_regclass('public.organization');
  cob     regclass := to_regclass('public.organization_cobertura');
  ajenas  text;
  otros   text;
  puertas text;
  f       regprocedure := to_regprocedure('public.vt_organization_la_escribe_su_duena_o_la_plataforma()');
BEGIN
  IF org IS NULL OR cob IS NULL THEN
    RAISE EXCEPTION '0115: falta public.organization o public.organization_cobertura (0062).';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'vt_app_runtime') THEN
    RAISE EXCEPTION '0115: no existe el rol vt_app_runtime.';
  END IF;

  SELECT string_agg(format('%I (de %I)', c.relname, pg_get_userbyid(c.relowner)), ', ' ORDER BY c.relname)
    INTO ajenas
    FROM pg_class c
   WHERE c.oid IN (org, cob)
     AND NOT (pg_has_role(current_user, c.relowner, 'USAGE')
              OR (SELECT r.rolsuper FROM pg_roles r WHERE r.rolname = current_user));
  IF ajenas IS NOT NULL THEN
    RAISE EXCEPTION USING
      ERRCODE = 'insufficient_privilege',
      MESSAGE = format('0115: %s no es propietario de: %s.', current_user, ajenas),
      HINT    = 'La aplica el propietario de las tablas o un superusuario, a mano y con su recibo (runbook de migraciones, §4.2).';
  END IF;

  IF (SELECT c.relrowsecurity OR c.relforcerowsecurity FROM pg_class c WHERE c.oid = org) THEN
    RAISE EXCEPTION '0115: organization lleva RLS: esta migración se escribió para el directorio sin RLS (0050, 0112, 0113). Se mide otra vez antes de aplicar.';
  END IF;
  IF NOT (SELECT c.relrowsecurity AND c.relforcerowsecurity FROM pg_class c WHERE c.oid = cob) THEN
    RAISE EXCEPTION '0115: organization_cobertura llega sin la RLS habilitada y forzada de la 0062.';
  END IF;

  SELECT string_agg(t.tgname, ', ' ORDER BY t.tgname) INTO otros
    FROM pg_trigger t
   WHERE t.tgrelid = org AND NOT t.tgisinternal
     AND t.tgname NOT IN ('organization_tipo_no_cambia_con_historia',
                          'organization_tipo_no_cambia_si_observa',
                          'organization_la_escribe_su_duena_o_la_plataforma');
  IF otros IS NOT NULL THEN
    RAISE EXCEPTION '0115: organization tiene disparadores de usuario que esta migración no conoce: %. Se mide otra vez antes de aplicar.', otros;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger t
                  WHERE t.tgrelid = org AND t.tgname = 'organization_la_escribe_su_duena_o_la_plataforma'
                    AND NOT t.tgisinternal AND t.tgfoid = f) THEN
    RAISE EXCEPTION '0115: falta el disparador organization_la_escribe_su_duena_o_la_plataforma de la 0113: esta migración la exige.';
  END IF;

  -- La función: la de la 0113 tal como se escribió, o ya la de esta migración.
  IF f IS NULL OR NOT EXISTS (
       SELECT 1 FROM pg_proc p
        WHERE p.oid = f AND NOT p.prosecdef
          AND p.proconfig = '{"search_path=pg_catalog, public, pg_temp"}'::text[]
          AND md5(p.prosrc) IN ('74d7e3c0d6ce8bcb06818cf6044f4845',   -- 0113
                                'ffa1ba7988f0bf2af93b85c71407d1cb')) THEN -- 0115 (ver postcondición)
    RAISE EXCEPTION '0115: vt_organization_la_escribe_su_duena_o_la_plataforma no es la de la 0113 ni la de esta migración (o falta). Se mide otra vez antes de aplicar.';
  END IF;

  IF to_regprocedure('public.vt_alcance_de_plataforma()') IS NULL
     OR to_regprocedure('public.vt_current_org()') IS NULL THEN
    RAISE EXCEPTION '0115: faltan vt_alcance_de_plataforma() (0075) o vt_current_org() (0003).';
  END IF;

  -- Las políticas de la cobertura: sólo las conocidas.
  SELECT string_agg(p.polname, ', ' ORDER BY p.polname) INTO otros
    FROM pg_policy p
   WHERE p.polrelid = cob
     AND p.polname NOT IN ('cobertura_la_lee_cualquiera',
                           'cobertura_solo_la_propia_se_escribe', 'cobertura_solo_la_propia_se_retira',
                           'cobertura_la_declara_la_plataforma', 'cobertura_la_retira_la_plataforma');
  IF otros IS NOT NULL THEN
    RAISE EXCEPTION '0115: organization_cobertura tiene políticas que esta migración no conoce: %. Se mide otra vez antes de aplicar.', otros;
  END IF;

  WITH RECURSIVE miembros(oid) AS (
    SELECT r.oid FROM pg_roles r WHERE r.rolname = 'vt_app_runtime'
    UNION
    SELECT am.member FROM pg_auth_members am JOIN miembros m ON am.roleid = m.oid
  )
  SELECT string_agg(r.rolname, ', ' ORDER BY r.rolname) INTO puertas
    FROM miembros m JOIN pg_roles r ON r.oid = m.oid
   WHERE r.rolsuper OR r.rolbypassrls
      OR pg_has_role(r.oid, (SELECT relowner FROM pg_class WHERE oid = org), 'MEMBER')
      OR pg_has_role(r.oid, (SELECT relowner FROM pg_class WHERE oid = cob), 'MEMBER');
  IF puertas IS NOT NULL THEN
    RAISE EXCEPTION '0115: actúan como vt_app_runtime y son superusuario, tienen BYPASSRLS o son miembros del propietario: %. La exención del mantenimiento sería su puerta.', puertas;
  END IF;
END
$propietario$;

-- ---------------------------------------------------------------------------
-- 1. Los candados, en orden (organization antes que su hija).
-- ---------------------------------------------------------------------------
LOCK TABLE organization IN SHARE ROW EXCLUSIVE MODE;
LOCK TABLE organization_cobertura IN ACCESS EXCLUSIVE MODE;

-- ---------------------------------------------------------------------------
-- 2. La comuna, en la lista de autoridad. De invocador: `current_user` es
--    quien escribe. Sólo cambian la lista y el mensaje respecto de la 0113.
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
     OR NEW.comuna_cut IS DISTINCT FROM OLD.comuna_cut
     OR NEW.ecosystem_id IS DISTINCT FROM OLD.ecosystem_id
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'El nombre legal, el tipo, la región y la comuna de una organización los cambia la administración de la plataforma.'
      USING ERRCODE = 'insufficient_privilege', TABLE = 'organization',
            CONSTRAINT = 'organization_autoridad_de_la_plataforma';
  END IF;
  RETURN NEW;
END
$$;

COMMENT ON FUNCTION vt_organization_la_escribe_su_duena_o_la_plataforma() IS
  'Disparador de organization (0113, #388; 0115, #391): fuera del propietario y del superusuario, el alta y '
  'el nombre legal, el tipo, la región y la comuna sólo con vt_alcance_de_plataforma(); con el inquilino, la '
  'propia organización edita el resto de su ficha y ninguna ajena, declare el alcance que declare.';

ALTER FUNCTION vt_organization_la_escribe_su_duena_o_la_plataforma() OWNER TO vt_migrator;

-- ---------------------------------------------------------------------------
-- 3. La cobertura la escribe la plataforma. La lectura no cambia.
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS cobertura_solo_la_propia_se_escribe ON organization_cobertura;
DROP POLICY IF EXISTS cobertura_solo_la_propia_se_retira  ON organization_cobertura;

DROP POLICY IF EXISTS cobertura_la_declara_la_plataforma ON organization_cobertura;
CREATE POLICY cobertura_la_declara_la_plataforma ON organization_cobertura
  FOR INSERT WITH CHECK (vt_alcance_de_plataforma());

DROP POLICY IF EXISTS cobertura_la_retira_la_plataforma ON organization_cobertura;
CREATE POLICY cobertura_la_retira_la_plataforma ON organization_cobertura
  FOR DELETE USING (vt_alcance_de_plataforma());

REVOKE UPDATE, TRUNCATE ON organization_cobertura FROM vt_app_runtime;

COMMENT ON TABLE organization_cobertura IS
  'Dónde OPERA una organización (ADR-075). El domicilio es organization.comuna_cut y es otra cosa. Una fila con '
  'comuna_cut NULL cubre la region entera. La lee cualquiera con sesión; la declara y la retira sólo la '
  'administración de la plataforma (0115, #391, I-32).';

-- ---------------------------------------------------------------- postcondición
-- Por VALORES EXACTOS (nada de LIKE). Lee el catálogo; no lee filas.
DO $post$
DECLARE
  org      regclass := 'public.organization'::regclass;
  cob      regclass := 'public.organization_cobertura'::regclass;
  f        regprocedure := to_regprocedure('public.vt_organization_la_escribe_su_duena_o_la_plataforma()');
  en_alta  constant text[] := ARRAY['legal_name','kind','comuna_cut'];
  en_ficha constant text[] := ARRAY['legal_name','kind','region','abbreviation','email','website',
                                    'description','comuna_cut','updated_at'];
  rol      record;
  col      record;
  publicos text;
  fallos   text := '';
BEGIN
  -- La función, exacta, y el disparador de la 0113 apuntándola.
  IF f IS NULL OR NOT EXISTS (
       SELECT 1 FROM pg_proc p
        WHERE p.oid = f AND p.prolang = (SELECT oid FROM pg_language WHERE lanname = 'plpgsql')
          AND NOT p.prosecdef AND p.proconfig = '{"search_path=pg_catalog, public, pg_temp"}'::text[]
          AND pg_get_userbyid(p.proowner) = 'vt_migrator'
          AND md5(p.prosrc) = 'ffa1ba7988f0bf2af93b85c71407d1cb') THEN
    RAISE EXCEPTION '0115: postcondición: la función vt_organization_la_escribe_su_duena_o_la_plataforma no es exactamente la escrita (cuerpo, forma o propietario).';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger x
                  WHERE x.tgrelid = org AND x.tgname = 'organization_la_escribe_su_duena_o_la_plataforma'
                    AND NOT x.tgisinternal AND x.tgenabled = 'O' AND x.tgfoid = f
                    AND pg_get_triggerdef(x.oid) =
                        'CREATE TRIGGER organization_la_escribe_su_duena_o_la_plataforma BEFORE INSERT OR UPDATE ON public.organization FOR EACH ROW EXECUTE FUNCTION vt_organization_la_escribe_su_duena_o_la_plataforma()')
     OR (SELECT count(*) FROM pg_trigger x WHERE x.tgrelid = org AND NOT x.tgisinternal AND x.tgenabled = 'O') <> 3 THEN
    RAISE EXCEPTION '0115: postcondición: organization no tiene exactamente sus tres disparadores de usuario encendidos, o el de la 0113 no apunta a la función.';
  END IF;

  IF (SELECT c.relrowsecurity OR c.relforcerowsecurity FROM pg_class c WHERE c.oid = org) THEN
    RAISE EXCEPTION '0115: postcondición: organization lleva RLS.';
  END IF;
  IF NOT (SELECT c.relrowsecurity AND c.relforcerowsecurity FROM pg_class c WHERE c.oid = cob) THEN
    RAISE EXCEPTION '0115: postcondición: organization_cobertura perdió la RLS habilitada y forzada.';
  END IF;

  -- Las políticas de la cobertura: exactamente tres, permisivas, para todos.
  IF (SELECT count(*) FROM pg_policy p WHERE p.polrelid = cob) <> 3
     OR (SELECT count(*) FROM pg_policy p
          WHERE p.polrelid = cob AND p.polpermissive AND p.polroles = '{0}'::oid[]
            AND ((p.polname = 'cobertura_la_lee_cualquiera' AND p.polcmd = 'r'
                  AND pg_get_expr(p.polqual, p.polrelid) = 'true' AND p.polwithcheck IS NULL)
              OR (p.polname = 'cobertura_la_declara_la_plataforma' AND p.polcmd = 'a'
                  AND p.polqual IS NULL
                  AND pg_get_expr(p.polwithcheck, p.polrelid) = 'vt_alcance_de_plataforma()')
              OR (p.polname = 'cobertura_la_retira_la_plataforma' AND p.polcmd = 'd'
                  AND pg_get_expr(p.polqual, p.polrelid) = 'vt_alcance_de_plataforma()'
                  AND p.polwithcheck IS NULL))) <> 3 THEN
    RAISE EXCEPTION '0115: postcondición: las políticas de organization_cobertura no son exactamente cobertura_la_lee_cualquiera, cobertura_la_declara_la_plataforma y cobertura_la_retira_la_plataforma.';
  END IF;

  -- PUBLIC: ninguna escritura sobre la cobertura.
  SELECT string_agg(DISTINCT e.privilege_type, ', ') INTO publicos
    FROM pg_class c, aclexplode(c.relacl) e
   WHERE c.oid = cob AND e.grantee = 0 AND e.privilege_type IN ('INSERT','UPDATE','DELETE','TRUNCATE');
  IF publicos IS NOT NULL THEN
    fallos := fallos || format(' [PUBLIC tiene %s sobre organization_cobertura]', publicos);
  END IF;

  -- `vt_app_runtime` y quien actúa como él: los de la 0113 sobre organization
  -- (no cambian: la administración escribe la comuna por la aplicación) y
  -- SELECT, INSERT y DELETE sobre la cobertura, sin UPDATE ni TRUNCATE.
  FOR rol IN
    WITH RECURSIVE miembros(oid) AS (
      SELECT r.oid FROM pg_roles r WHERE r.rolname = 'vt_app_runtime'
      UNION
      SELECT am.member FROM pg_auth_members am JOIN miembros m ON am.roleid = m.oid
    )
    SELECT r.oid, r.rolname, r.rolsuper, r.rolbypassrls,
           pg_has_role(r.oid, (SELECT relowner FROM pg_class WHERE oid = org), 'MEMBER')
             OR pg_has_role(r.oid, (SELECT relowner FROM pg_class WHERE oid = cob), 'MEMBER') AS dueno
      FROM miembros m JOIN pg_roles r ON r.oid = m.oid
     ORDER BY r.rolname
  LOOP
    IF rol.rolsuper OR rol.rolbypassrls OR rol.dueno THEN
      fallos := fallos || format(' [%s, que es o actúa como vt_app_runtime, es superusuario, BYPASSRLS o miembro del propietario]', rol.rolname);
      CONTINUE;
    END IF;
    IF NOT (has_table_privilege(rol.oid, cob, 'SELECT') AND has_table_privilege(rol.oid, cob, 'INSERT')
            AND has_table_privilege(rol.oid, cob, 'DELETE')) THEN
      fallos := fallos || format(' [%s perdió SELECT, INSERT o DELETE sobre organization_cobertura]', rol.rolname);
    END IF;
    IF has_table_privilege(rol.oid, cob, 'UPDATE') OR has_table_privilege(rol.oid, cob, 'TRUNCATE') THEN
      fallos := fallos || format(' [%s tiene UPDATE o TRUNCATE sobre organization_cobertura]', rol.rolname);
    END IF;
    IF has_table_privilege(rol.oid, org, 'INSERT') OR has_table_privilege(rol.oid, org, 'UPDATE')
       OR has_table_privilege(rol.oid, org, 'DELETE') OR has_table_privilege(rol.oid, org, 'TRUNCATE') THEN
      fallos := fallos || format(' [%s tiene INSERT, UPDATE, DELETE o TRUNCATE sobre organization entera]', rol.rolname);
    END IF;
    FOR col IN
      SELECT a.attname::text AS nombre FROM pg_attribute a
       WHERE a.attrelid = org AND a.attnum > 0 AND NOT a.attisdropped ORDER BY a.attnum
    LOOP
      IF has_column_privilege(rol.oid, org, col.nombre, 'INSERT') <> (col.nombre = ANY (en_alta))
         OR has_column_privilege(rol.oid, org, col.nombre, 'UPDATE') <> (col.nombre = ANY (en_ficha)) THEN
        fallos := fallos || format(' [%s organization.%s no es el de la 0113]', rol.rolname, col.nombre);
      END IF;
    END LOOP;
  END LOOP;

  IF fallos <> '' THEN
    RAISE EXCEPTION USING
      MESSAGE = '0115: postcondición: los privilegios no son los declarados:' || fallos,
      HINT    = 'Mira quién concedió qué: \dp organization y \dp organization_cobertura.';
  END IF;
END
$post$;

COMMIT;
