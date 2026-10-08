-- =============================================================================
-- 0087 — la administración de la plataforma sólo se otorga por su función, y
--        nunca más por reclamo (#342 paso C; cierra un criterio de #346).
--
-- Requisitos: VT-SEC-IAM-001 (default deny), ADR-042 (dos barreras), ADR-043
-- (el rol de la aplicación no es dueño ni salta la RLS). Decisión del dueño del
-- 07-10-2026 sobre el reclamo («esto jamás debe y puede ser un ofrecimiento
-- real», #346) y del 08-10-2026: el endurecimiento de `platform_admin` va con
-- #342.
--
-- ─── EL HALLAZGO ────────────────────────────────────────────────────────────
-- Revisión de QA de #346, 08-10-2026. La 0009 concedió a `vt_app_runtime`
-- `INSERT` y `DELETE` sobre `platform_admin`, y la tabla no lleva RLS. La única
-- garantía de que nadie se queda la plataforma era «un solo sitio del código
-- inserta» (`concederPlataformaPendiente`). QA escondió un `INSERT` como efecto
-- lateral de una ruta que ya existía (`GET /contexts`): entregó el puesto y dejó
-- en verde todas las pruebas. ADR-042 pide dos barreras y había una, escrita en
-- TypeScript.
--
-- Y un segundo, del mismo criterio de #346 («la base no admite un otorgamiento
-- con origen de reclamo nuevo»): la 0076 dejó `CHECK (origen IN ('pendiente',
-- 'reclamo'))`. El reclamo se retiró del código en #346; la base lo seguía
-- aceptando de quien pudiera insertar.
--
-- ─── QUÉ HACE ───────────────────────────────────────────────────────────────
-- 1. `vt_conceder_plataforma_pendiente(identidad, correo, correo_verificado)`:
--    hace EN UN SOLO ACTO lo que hacía `concederPlataformaPendiente` en cuatro
--    sentencias del API: comprueba el otorgamiento pendiente VIVO de ese correo
--    (y que venga verificado), inserta en `platform_admin` con quién lo registró
--    y `origen = 'pendiente'`, deja `PlatformAdminGranted` en `auth_event` y
--    consume el pendiente. Devuelve true sólo si ESTA llamada consumió uno.
--    Añade una comprobación que el API hacía antes, en el ingreso, y aquí queda
--    junto al acto: la identidad existe y su persona está habilitada.
--
-- 2. Retira a `vt_app_runtime` `INSERT` y `DELETE` sobre `platform_admin`. Le
--    queda `SELECT`, que usan `isPlatformAdmin` en cada petición y
--    `vt_alcance_de_plataforma()` (0075), que es de invocador.
--
-- 3. Retira a `vt_app_runtime` el `UPDATE (concedida_a, concedida_en)` sobre
--    `platform_admin_pendiente` (0052). NO ESTABA EN EL ENCARGO y hace falta:
--    sin esto la función es rodeable. Con ese permiso, cualquier sentencia del
--    runtime puede poner a NULL esas dos columnas de un otorgamiento YA
--    consumido —el CHECK de consumo lo acepta— y volver a llamar a la función
--    con otra identidad. «Sólo con un pendiente que registró operación» pasaría
--    a ser «con cualquier pendiente que haya existido alguna vez». Desde aquí el
--    pendiente lo consume la función y nadie más; el runtime sólo lo lee.
--
-- 4. Disparador `platform_admin_sin_reclamo_nuevo`: ninguna fila NUEVA nace con
--    `origen = 'reclamo'`, ni una existente pasa a tenerlo, ni una reclamada se
--    muda a otra identidad. Vale para todo rol mientras el disparador esté
--    encendido: protege de un descuido, no de quien lo apaga. El dueño de la
--    tabla puede deshabilitarlo (`ALTER TABLE … DISABLE TRIGGER`) y un
--    superusuario saltárselo (`session_replication_role = replica`); medido en
--    el CONTRA del 08-10-2026.
--
-- ─── POR QUÉ `SECURITY DEFINER`, Y POR QUÉ AQUÍ NO ES EL DEFECTO DE LA 0064 ──
-- La función tiene que escribir donde el runtime ya no puede: corre con los
-- privilegios de su dueño, `vt_migrator`, que es dueño de las tablas.
--
-- LEARN-040: `SECURITY DEFINER` no salta `FORCE ROW LEVEL SECURITY` si el dueño
-- no es superusuario, y `vt_migrator` no lo es ni tiene BYPASSRLS. Ése fue el
-- defecto de los triggers de la 0064 (corregido en la 0071): escribían en
-- `audit_event`, que lleva RLS forzada, sin inquilino. Esta función NO toca
-- `audit_event`. Las tres tablas en las que escribe o lee con bloqueo
-- —`platform_admin`, `platform_admin_pendiente` y `auth_event`— NO llevan RLS
-- (medido el 08-10-2026: `relrowsecurity = f` en las tres; son las líneas `|0|0`
-- de `db/huella-rls.txt`), y las dos que sólo lee —`vt_identity` y `person`—
-- tampoco. El evento va en `auth_event` por lo mismo que en la 0074 y la 0076:
-- la capacidad de plataforma no es de ninguna organización. Por eso el evento
-- se puede garantizar DESDE la función y no hace falta que lo escriba el API.
--
-- Si un día alguna de esas tablas pasa a llevar RLS, la función dejaría de ver
-- el pendiente o de poder insertar, en silencio. La postcondición de abajo lo
-- comprueba y ABORTA: quien lo cambie tendrá que volver a pensar esta función.
--
-- `search_path` fijo y nombres con esquema: una tabla temporal llamada
-- `platform_admin` no puede responder por la de verdad. `EXECUTE` se retira a
-- PUBLIC y se concede sólo a `vt_app_runtime`.
--
-- ─── QUÉ GARANTIZA Y QUÉ NO ─────────────────────────────────────────────────
-- Garantiza, EN LA BASE: el rol de la aplicación no puede dar ni quitar la
-- capacidad de plataforma escribiendo en la tabla; sólo puede CONSUMIR un
-- otorgamiento vivo que registró operación con el rol migrador (el runtime no
-- tiene `INSERT` sobre `platform_admin_pendiente`, 0052), una vez, y deja
-- evento con quién lo registró.
--
-- NO garantiza que el correo esté verificado: eso lo afirma quien llama, con el
-- token del proveedor de identidad en la mano, y la base no tiene con qué
-- comprobarlo. Un código de la aplicación que mintiera en ese argumento podría
-- consumir un pendiente vivo a nombre de otra identidad MIENTRAS esté vivo
-- —entre que operación lo registra y la persona entra—. Atar la concesión al
-- correo guardado en `authentication_identity` no lo cierra: el runtime tiene
-- INSERT y UPDATE sobre esa tabla, y además ese correo sólo se escribe en el
-- primer ingreso, así que se negaría la capacidad a quien hoy la recibe.
--
-- ─── POR QUÉ UN DISPARADOR PARA EL RECLAMO, Y NO UN CHECK ───────────────────
-- En producción puede haber filas con `origen = 'reclamo'` anteriores a #346
-- (NO MEDIDO). Siguen siendo válidas: no se corrigen, no se reescriben y no se
-- borran aquí.
--   · Estrechar `platform_admin_origen_check` a sólo 'pendiente' se validaría
--     contra toda la tabla y abortaría en una base con una de esas filas.
--   · Un CHECK `NOT VALID` deja pasar las filas viejas al crearlo, pero se
--     evalúa en CADA UPDATE de la fila: una reclamada no podría volver a tocarse
--     ni para corregirle otra columna. Y `convalidated = false` para siempre es
--     deuda que se lee como «a medio migrar».
--   · «Que la función sea el único camino y sólo escriba 'pendiente'» cubre al
--     runtime, no al dueño de la tabla ni a un superusuario.
-- El disparador mira sólo lo que NACE: rechaza el INSERT, el UPDATE que pone
-- 'reclamo' donde no lo había y el que muda de identidad una fila reclamada. Una
-- fila reclamada anterior se sigue leyendo, se le puede actualizar cualquier
-- otra columna (también pasarla a 'pendiente') y se puede retirar con DELETE.
--
-- ─── #339 / LEARN-061 ───────────────────────────────────────────────────────
-- Lleva `SET LOCAL row_security = off`, aunque ninguna de las tablas que toca
-- al migrar lleva RLS hoy: la postcondición prueba el disparador con un INSERT,
-- y si `platform_admin` pasara a llevar RLS esa prueba tiene que FALLAR en voz
-- alta y no ver cero filas. Con RLS apagada para quien no puede saltársela, una
-- sentencia afectada por una política aborta.
--
-- No añade ni valida claves, no hace UPDATE, DELETE ni INSERT … SELECT sobre
-- datos: crea dos funciones y un disparador y cambia permisos. La postcondición
-- lee el catálogo y hace UN INSERT que tiene que ser rechazado.
--
-- ─── ORDEN DE DESPLIEGUE ────────────────────────────────────────────────────
-- Esta migración ANTES que el API de #342. Medido el 08-10-2026 ejecutando las
-- sentencias del API anterior, como `vt_app_runtime`, sobre una base ya migrada:
--   · API VIEJO sobre la base migrada: `concederPlataformaPendiente` falla en
--     su PRIMER paso, el `SELECT … FOR UPDATE` sobre `platform_admin_pendiente`
--     («permission denied», 42501: sin el UPDATE del punto 3 no puede bloquear
--     la fila), y falla EN CADA INGRESO con correo verificado, haya o no un
--     otorgamiento para esa persona. El ingreso NO se cae: es el camino que ya
--     existe para ese fallo (#267). A quien no tenía otorgamiento no le pasa
--     nada —entra igual, sin aviso— y queda una línea de error en el log del
--     API por ingreso. A quien SÍ tenía uno vivo no se le aplica: entra sin la
--     capacidad, queda `PlatformGrantNotApplied` y ve el aviso; se aplica en su
--     primer ingreso tras desplegar el API. Quien ya administra sigue
--     administrando: leer la tabla no cambia. Conviene que la ventana entre
--     migrar y desplegar sea corta, por el ruido en el log.
--   · API NUEVO sobre la base sin migrar: llama a una función que no existe;
--     mismo camino de fallo, mismo efecto.
--
-- ─── VUELTA ATRÁS (como dueño de las tablas, en una transacción) ────────────
--   GRANT INSERT, DELETE ON platform_admin TO vt_app_runtime;
--   GRANT UPDATE (concedida_a, concedida_en) ON platform_admin_pendiente TO vt_app_runtime;
--   DROP TRIGGER platform_admin_sin_reclamo_nuevo ON platform_admin;
--   DROP FUNCTION vt_platform_admin_sin_reclamo_nuevo();
--   DROP FUNCTION vt_conceder_plataforma_pendiente(uuid, text, boolean);
-- y el API anterior a #342. No hay datos que deshacer.
--
-- Idempotente: CREATE OR REPLACE, DROP TRIGGER IF EXISTS antes del CREATE;
-- REVOKE y GRANT lo son.
-- =============================================================================

BEGIN;

-- CREATE TRIGGER toma SHARE ROW EXCLUSIVE sobre `platform_admin`. Si alguien
-- la tiene ocupada, se falla pronto en vez de encolar a la aplicación detrás.
SET LOCAL lock_timeout = '5s';

-- #339: ver la cabecera.
SET LOCAL row_security = off;

-- ─────────────────────────────────────────────── 1. la función de concesión
CREATE OR REPLACE FUNCTION vt_conceder_plataforma_pendiente(
  p_identidad         uuid,
  p_correo            text,
  p_correo_verificado boolean
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_correo         text := lower(btrim(p_correo));
  v_registrada_por uuid;
BEGIN
  -- Sin identidad, sin correo o sin verificación no se otorga nada: un correo
  -- sin verificar no prueba que la persona controle esa dirección. NULL en el
  -- tercer argumento es «no verificado»: falla cerrado.
  IF p_identidad IS NULL
     OR p_correo_verificado IS NOT TRUE
     OR v_correo IS NULL
     OR v_correo = '' THEN
    RETURN false;
  END IF;

  -- La identidad existe y su persona está habilitada. A una cuenta
  -- deshabilitada no se le da la plataforma «para cuando vuelva».
  IF NOT EXISTS (
       SELECT 1
         FROM public.vt_identity vi
         JOIN public.person pe ON pe.id = vi.person_id
        WHERE vi.id = p_identidad
          AND pe.deactivated_at IS NULL
     ) THEN
    RETURN false;
  END IF;

  -- El otorgamiento VIVO de ese correo, bloqueado: dos ingresos a la vez no lo
  -- consumen dos veces.
  SELECT pp.registrada_por
    INTO v_registrada_por
    FROM public.platform_admin_pendiente pp
   WHERE pp.email = v_correo
     AND pp.concedida_a IS NULL
     FOR UPDATE;
  IF NOT FOUND THEN
    RETURN false;
  END IF;

  -- La capacidad, con quién la registró y por qué vía. Si la identidad YA la
  -- tenía, no hay fila nueva ni evento —no se otorgó nada, y la fila vigente
  -- conserva quién se la dio de verdad—, pero el pendiente se consume igual.
  INSERT INTO public.platform_admin (vt_identity_id, granted_by, origen)
  VALUES (p_identidad, v_registrada_por, 'pendiente')
  ON CONFLICT (vt_identity_id) DO NOTHING;

  IF FOUND THEN
    -- Identificadores y un código: ni correo ni texto libre (privacidad.md §2).
    INSERT INTO public.auth_event (event_type, vt_identity_id, actor_identity, outcome_code)
    VALUES ('PlatformAdminGranted', p_identidad, v_registrada_por, 'VT_PLATFORM_GRANT_PENDIENTE');
  END IF;

  UPDATE public.platform_admin_pendiente
     SET concedida_a = p_identidad,
         concedida_en = now()
   WHERE email = v_correo
     AND concedida_a IS NULL;

  RETURN true;
END
$$;

COMMENT ON FUNCTION vt_conceder_plataforma_pendiente(uuid, text, boolean) IS
  'El ÚNICO camino por el que el rol de la aplicación da la capacidad de plataforma (0087, #342): '
  'consume un otorgamiento pendiente VIVO de ese correo —que sólo registra operación, con el rol '
  'migrador—, inserta en platform_admin con granted_by y origen = pendiente, deja '
  'PlatformAdminGranted en auth_event y marca el pendiente, todo en un acto. SECURITY DEFINER con '
  'dueño vt_migrator: las tablas que toca no llevan RLS (LEARN-040). Que el correo esté verificado '
  'lo afirma quien llama; la base no puede comprobarlo.';

-- El dueño es quien presta los privilegios. Si la migración la aplica un
-- superusuario, la función NO puede quedar a su nombre: correría por encima de
-- todo. Aplicada por `vt_migrator`, esta línea no cambia nada.
ALTER FUNCTION vt_conceder_plataforma_pendiente(uuid, text, boolean) OWNER TO vt_migrator;

REVOKE ALL ON FUNCTION vt_conceder_plataforma_pendiente(uuid, text, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION vt_conceder_plataforma_pendiente(uuid, text, boolean) TO vt_app_runtime;

-- ───────────────────────────────────────── 2 y 3. lo que el runtime ya no escribe
REVOKE INSERT, DELETE ON platform_admin FROM vt_app_runtime;
REVOKE UPDATE (concedida_a, concedida_en) ON platform_admin_pendiente FROM vt_app_runtime;

COMMENT ON TABLE platform_admin IS
  'Capacidad de plataforma, no un rol de membresía. Puede haber varias identidades (0052). '
  'El rol de la aplicación sólo la LEE (0087): la da vt_conceder_plataforma_pendiente() al consumir '
  'un otorgamiento que registró operación, y la retira operación con el rol migrador. Ninguna fila '
  'nueva nace con origen = reclamo (disparador platform_admin_sin_reclamo_nuevo). Cero PII.';

COMMENT ON TABLE platform_admin_pendiente IS
  'Otorgamiento de capacidad de plataforma a un correo aún sin identidad. Lo escribe operación '
  '(migrador). El rol de la aplicación sólo lo LEE (0087): lo consume '
  'vt_conceder_plataforma_pendiente() en el ingreso con correo verificado. Sin tenant: se resuelve '
  'antes de cualquier contexto.';

-- ───────────────────────────────────────────── 4. ningún reclamo NUEVO
CREATE OR REPLACE FUNCTION vt_platform_admin_sin_reclamo_nuevo()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  -- Sólo se mira lo que NACE como reclamo: una fila nueva, una que no lo era y
  -- pasa a serlo, o una reclamada que se muda a otra identidad (que es darle un
  -- reclamo a otra persona con otro nombre). Una reclamada anterior a #346 se
  -- puede seguir actualizando en lo demás —también corregirle el origen— y
  -- retirar: el DELETE no pasa por aquí.
  IF NEW.origen = 'reclamo'
     AND (
           TG_OP = 'INSERT'
        OR OLD.origen IS DISTINCT FROM 'reclamo'
        OR NEW.vt_identity_id IS DISTINCT FROM OLD.vt_identity_id
         )
  THEN
    RAISE EXCEPTION
      'La administración de la plataforma no se reclama: la otorga operación con un otorgamiento pendiente. No se admite una fila nueva con origen reclamo.'
      USING ERRCODE = 'check_violation',
            CONSTRAINT = 'platform_admin_sin_reclamo_nuevo',
            TABLE = 'platform_admin',
            COLUMN = 'origen';
  END IF;

  RETURN NEW;
END
$$;

COMMENT ON FUNCTION vt_platform_admin_sin_reclamo_nuevo() IS
  'Disparador de platform_admin (0087, criterio de #346): ninguna fila nueva nace con origen = '
  'reclamo, ninguna existente pasa a tenerlo y una reclamada no cambia de identidad. No toca las '
  'filas reclamadas anteriores a #346: se leen, se actualizan en lo demás y se retiran.';

-- De invocador, así que el dueño no le presta nada. Se alinea igual con el de
-- las tablas: si esta migración se aplicara a mano como superusuario, la función
-- quedaría a su nombre y la siguiente migración que la reemplace —aplicada como
-- `vt_migrator`— fallaría con «must be owner of function». Medido el 08-10-2026
-- aplicándola como superusuario sobre una copia.
ALTER FUNCTION vt_platform_admin_sin_reclamo_nuevo() OWNER TO vt_migrator;

DROP TRIGGER IF EXISTS platform_admin_sin_reclamo_nuevo ON platform_admin;
CREATE TRIGGER platform_admin_sin_reclamo_nuevo
  BEFORE INSERT OR UPDATE ON platform_admin
  FOR EACH ROW EXECUTE FUNCTION vt_platform_admin_sin_reclamo_nuevo();

-- ────────────────────────────────────────────────────────── postcondición
-- Aborta —y deshace todo— si algo de lo de arriba no quedó como se describe.
-- Lee el catálogo, no filas: no depende de cuántos administradores ni cuántas
-- filas reclamadas tenga la base. La única escritura es un INSERT que tiene que
-- ser RECHAZADO por el disparador.
DO $$
DECLARE
  v_funcion  oid := to_regprocedure('public.vt_conceder_plataforma_pendiente(uuid, text, boolean)');
  v_dueno    text;
  v_nadie    uuid := gen_random_uuid();
  v_regla    text;
  t          text;
  n          int;
BEGIN
  -- 1. El rol de la aplicación ya no escribe la tabla. Sólo la lee.
  IF has_table_privilege('vt_app_runtime', 'public.platform_admin', 'INSERT')
  OR has_table_privilege('vt_app_runtime', 'public.platform_admin', 'DELETE')
  OR has_table_privilege('vt_app_runtime', 'public.platform_admin', 'UPDATE')
  OR has_table_privilege('vt_app_runtime', 'public.platform_admin', 'TRUNCATE') THEN
    RAISE EXCEPTION '0087: vt_app_runtime todavía puede escribir en platform_admin (¿un GRANT a PUBLIC, o hecho por otro rol que no se pudo retirar?)';
  END IF;
  IF NOT has_table_privilege('vt_app_runtime', 'public.platform_admin', 'SELECT') THEN
    RAISE EXCEPTION '0087: vt_app_runtime perdió SELECT sobre platform_admin: isPlatformAdmin y vt_alcance_de_plataforma() dejarían de ver quién administra';
  END IF;

  -- 2. Ni reabre un otorgamiento ya consumido, ni los crea ni los borra.
  IF has_column_privilege('vt_app_runtime', 'public.platform_admin_pendiente', 'concedida_a', 'UPDATE')
  OR has_column_privilege('vt_app_runtime', 'public.platform_admin_pendiente', 'concedida_en', 'UPDATE')
  OR has_table_privilege('vt_app_runtime', 'public.platform_admin_pendiente', 'INSERT')
  OR has_table_privilege('vt_app_runtime', 'public.platform_admin_pendiente', 'DELETE') THEN
    RAISE EXCEPTION '0087: vt_app_runtime todavía puede escribir en platform_admin_pendiente';
  END IF;
  IF NOT has_table_privilege('vt_app_runtime', 'public.platform_admin_pendiente', 'SELECT') THEN
    RAISE EXCEPTION '0087: vt_app_runtime perdió SELECT sobre platform_admin_pendiente: el ingreso de una persona preautorizada dejaría de reconocerla';
  END IF;

  -- 3. El rol con el que la aplicación se CONECTA (miembro de vt_app_runtime)
  --    tampoco, si existe en este clúster.
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'vt_app')
     AND (   has_table_privilege('vt_app', 'public.platform_admin', 'INSERT')
          OR has_table_privilege('vt_app', 'public.platform_admin', 'DELETE')) THEN
    RAISE EXCEPTION '0087: el rol de conexión vt_app todavía puede escribir en platform_admin';
  END IF;

  -- 4. La función existe, es SECURITY DEFINER con search_path fijo, su dueño es
  --    vt_migrator —que no es superusuario ni salta la RLS— y sólo la ejecuta
  --    el rol de la aplicación.
  IF v_funcion IS NULL THEN
    RAISE EXCEPTION '0087: vt_conceder_plataforma_pendiente(uuid, text, boolean) no existe';
  END IF;
  SELECT pg_get_userbyid(p.proowner) INTO v_dueno FROM pg_proc p WHERE p.oid = v_funcion;
  IF v_dueno IS DISTINCT FROM 'vt_migrator' THEN
    RAISE EXCEPTION '0087: la función es de %, y tiene que ser de vt_migrator', v_dueno;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = v_dueno AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION '0087: el dueño de la función (%) es superusuario o salta la RLS: SECURITY DEFINER correría por encima de todo', v_dueno;
  END IF;
  IF NOT EXISTS (
       SELECT 1 FROM pg_proc p
        WHERE p.oid = v_funcion
          AND p.prosecdef
          AND p.proconfig @> ARRAY['search_path=pg_catalog, public, pg_temp']
     ) THEN
    RAISE EXCEPTION '0087: la función no es SECURITY DEFINER o no lleva el search_path fijo';
  END IF;
  IF NOT has_function_privilege('vt_app_runtime', v_funcion, 'EXECUTE') THEN
    RAISE EXCEPTION '0087: vt_app_runtime no puede ejecutar la función: ningún otorgamiento se aplicaría';
  END IF;
  IF EXISTS (
       SELECT 1 FROM pg_proc p, aclexplode(p.proacl) a
        WHERE p.oid = v_funcion AND a.grantee = 0 AND a.privilege_type = 'EXECUTE'
     ) THEN
    RAISE EXCEPTION '0087: PUBLIC puede ejecutar la función';
  END IF;

  -- 5. Lo que la función necesita de su dueño, y la premisa de LEARN-040: las
  --    tablas que toca NO llevan RLS. Con RLS, un dueño que no la salta dejaría
  --    de ver el pendiente o de poder insertar, sin error.
  FOREACH t IN ARRAY ARRAY['platform_admin', 'platform_admin_pendiente', 'auth_event', 'vt_identity', 'person'] LOOP
    IF (SELECT c.relrowsecurity FROM pg_class c WHERE c.oid = ('public.' || t)::regclass) THEN
      RAISE EXCEPTION '0087: % lleva RLS: vt_conceder_plataforma_pendiente() (SECURITY DEFINER, dueño sin BYPASSRLS) dejaría de verla o de escribirla. Hay que rehacer la función antes', t;
    END IF;
  END LOOP;
  IF NOT (    has_table_privilege(v_dueno, 'public.platform_admin', 'INSERT')
          AND has_table_privilege(v_dueno, 'public.platform_admin_pendiente', 'SELECT')
          AND has_table_privilege(v_dueno, 'public.platform_admin_pendiente', 'UPDATE')
          AND has_table_privilege(v_dueno, 'public.auth_event', 'INSERT')
          AND has_table_privilege(v_dueno, 'public.vt_identity', 'SELECT')
          AND has_table_privilege(v_dueno, 'public.person', 'SELECT')) THEN
    RAISE EXCEPTION '0087: % no tiene sobre las tablas los privilegios que la función le presta al runtime', v_dueno;
  END IF;

  -- 6. El disparador: por fila, ANTES, encendido, en INSERT y UPDATE, con su
  --    función.  tgtype: 1 = por fila · 2 = BEFORE · 4 = INSERT · 16 = UPDATE.
  SELECT count(*) INTO n
    FROM pg_trigger g
    JOIN pg_proc p ON p.oid = g.tgfoid
   WHERE g.tgrelid = 'public.platform_admin'::regclass
     AND g.tgname = 'platform_admin_sin_reclamo_nuevo'
     AND NOT g.tgisinternal
     AND g.tgenabled = 'O'
     AND p.proname = 'vt_platform_admin_sin_reclamo_nuevo'
     AND (g.tgtype & 1) = 1
     AND (g.tgtype & 2) = 2
     AND (g.tgtype & 4) = 4
     AND (g.tgtype & 16) = 16;
  IF n <> 1 THEN
    RAISE EXCEPTION '0087: el disparador platform_admin_sin_reclamo_nuevo no quedó instalado y encendido';
  END IF;

  -- 7. Y hace lo que dice. Un reclamo «propio» de una identidad que no existe:
  --    el disparador corre ANTES que los CHECK y que la clave foránea, así que
  --    tiene que rechazarlo él, con su nombre. Si lo dejara pasar, lo pararía la
  --    clave foránea —no hay tal identidad— y eso también aborta, diciéndolo.
  BEGIN
    INSERT INTO public.platform_admin (vt_identity_id, granted_by, origen)
    VALUES (v_nadie, v_nadie, 'reclamo');
    RAISE EXCEPTION '0087: la base aceptó un otorgamiento nuevo con origen reclamo';
  EXCEPTION
    WHEN check_violation THEN
      GET STACKED DIAGNOSTICS v_regla = CONSTRAINT_NAME;
      IF v_regla IS DISTINCT FROM 'platform_admin_sin_reclamo_nuevo' THEN
        RAISE EXCEPTION '0087: el reclamo nuevo lo rechazó % y no el disparador', v_regla;
      END IF;
    WHEN foreign_key_violation THEN
      RAISE EXCEPTION '0087: el disparador no rechazó el reclamo nuevo (lo paró la clave foránea)';
  END;
END
$$;

COMMIT;
