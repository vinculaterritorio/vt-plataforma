-- =============================================================================
-- 0091 — quién editó por última vez el CONTENIDO de una capacidad
--        (#344 punto 2; concilio del 09-10-2026, P3a condición 1; interina I-15).
--
-- Requisitos: VT-M02-RF-005 (estado de validación, con constancia de quién),
-- VT-SEC-AUD-001 (trazabilidad). ADR-043 (FORCE también para el dueño).
-- Origen documental de la columna: `gobernanza/gates/CONCILIO_2026-10-09_ACTA.md`
-- («registrar quién editó por última vez (columna nueva: migración 0091) y
-- segregar contra ella») y `gobernanza/DECISIONES_INTERINAS_2026-10-07.md`,
-- I-15 tal como la dejó el concilio: «quien editó por última vez tampoco valida».
--
-- ─── EL HALLAZGO ────────────────────────────────────────────────────────────
-- Objeción de CONTRA en el concilio: la segregación de funciones de una
-- capacidad comparaba sólo `created_by`. Cualquier otra gestora de la misma
-- universidad podía reescribir entera la capacidad de una colega y validar su
-- propio texto. Acreditado el 13-10-2026 con una prueba por HTTP sobre el
-- código de `1e73c8c` («expected 200 to be 403», commit 920c508).
--
-- La fila no decía quién había escrito lo que hoy dice. `created_by` es quien
-- la registró; `updated_at` lo mueven también validar y cambiar la visibilidad,
-- y no lleva persona. El dato sólo estaba en la bitácora (`audit_event`,
-- `CapabilityUpdated`), que el servicio no puede consultar fila a fila para
-- decidir un permiso.
--
-- ─── QUÉ HACE ───────────────────────────────────────────────────────────────
-- Una columna, `capability.last_edited_by`, nulable, con clave foránea a
-- `vt_identity`. Nada más: ni política, ni función, ni disparador, ni permiso.
--
-- La escribe el API en dos sitios y sólo en ésos: al REGISTRAR la capacidad
-- (quien la registra escribió su contenido) y al EDITAR su contenido con algún
-- valor que difiera de verdad. Validar, rechazar, pedir revisión y cambiar la
-- visibilidad NO la tocan, y eso es la regla, no un olvido: si un cambio de
-- visibilidad la moviera, borraría quién escribió el texto y esa persona
-- podría validarlo. Por eso no se llama `updated_by`: el nombre invitaría a
-- «completarla» junto a cada `updated_at`.
--
-- ─── QUÉ VALOR TOMAN LAS FILAS QUE YA EXISTEN (decisión de esta migración) ──
-- El más protector que se puede sostener con evidencia, en este orden:
--
--   1. quien firmó el ÚLTIMO evento `CapabilityUpdated` de esa capacidad en la
--      bitácora de su organización, si hay alguno. El último ESCRITO: por
--      `audit_event.id`, no por `occurred_at`, que es la hora en que empezó la
--      transacción y puede dejar al revés dos ediciones solapadas;
--   2. si no hay ninguno, quien la registró (`created_by`): nadie más ha
--      editado su contenido desde la aplicación;
--   3. si tampoco consta quién la registró, queda NULL. Esa fila ya no se
--      valida desde la aplicación (interina I-14).
--
-- Por qué la bitácora y no sólo `created_by`: donde la ruta de edición ya
-- corrió (los stacks locales desde el 08-10-2026), rellenar con la autora
-- dejaría validar a quien reescribió el texto, que es justo el hueco. Y la
-- lectura de (1) se pasa de protectora, nunca de laxa: hasta el commit que
-- acompaña a esta migración un PATCH con los mismos valores también dejaba
-- evento, así que puede figurar como última editora alguien que guardó sin
-- cambiar nada. Se corrige sola con la siguiente edición real.
--
-- No se usa NULL para todas («no consta, que no se valide»): dejaría sin
-- validar todas las capacidades existentes hasta que alguien les cambiara un
-- valor a propósito, y quien lo hiciera tampoco podría validarlas.
--
-- Medido el 13-10-2026 en dos copias locales del respaldo de producción
-- (`vt_ensayo_prod`, recibos hasta la 0075, y `vt_tmp_prodcopia`, hasta la
-- 0083; NO es producción de hoy): 6 capacidades, ninguna sin autor y CERO
-- eventos `CapabilityUpdated`. Allí el relleno deja `last_edited_by =
-- created_by` en las seis. Lo que haga sobre producción lo dice el ensayo del
-- runbook, que no es de esta migración.
--
-- NULL queda permitido para siempre, y sin DEFAULT: el API anterior a este
-- cambio inserta sin la columna. El servicio lee NULL como «no hay edición
-- posterior al registro» y segrega contra `created_by`.
--
-- ─── ENTRE ESTA MIGRACIÓN Y EL API QUE LA ESCRIBE ───────────────────────────
-- Orden de siempre: migración, luego API. En el intervalo un API viejo sigue
-- funcionando (la columna es nulable) pero no la escribe:
--   · si no tiene `PATCH /capabilities/:id` —el de producción, según
--     `CLAUDE.md` al 09-10-2026; no medido aquí—, no hay edición que perder;
--   · si la tiene (un stack local levantado desde un `main` anterior), una
--     edición hecha en ese intervalo NO mueve la columna y quien editó podría
--     validar hasta que el API nuevo arranque. Volver a ejecutar esta
--     migración no lo repara —sólo rellena donde falta—, pero lo DETECTA: su
--     verificación aborta nombrando esas capacidades. Se evita recreando el
--     contenedor del API tras integrar.
--
-- ─── LEARN-061 / #339 ───────────────────────────────────────────────────────
-- Esta migración SÍ toca filas: rellena la columna leyendo `capability` y
-- `audit_event`, las dos con RLS FORZADA, y añade una clave foránea. Lleva
-- `SET LOCAL row_security = off` —con las tablas forzadas el migrador vería
-- cero filas y el relleno no haría nada, en silencio— y abre una ventana sin
-- FORCE sobre las dos tablas. La ventana no la ve nadie más: `ALTER TABLE` toma
-- un bloqueo exclusivo que dura hasta el COMMIT, y un ROLLBACK la deshace. Lo
-- que ese bloqueo le cuesta a quien esté usando la aplicación está más abajo,
-- en «QUÉ BLOQUEA». Antes de añadir la clave VERIFICA el valor de cada
-- capacidad contra la bitácora —no sólo que no quedó nulo—, por un camino
-- distinto del que usó el relleno, y cuenta lo que la clave rechazaría; las dos
-- cosas con identificadores. `convalidated` no se usa como evidencia.
--
-- El relleno y la verificación tienen prueba en la puerta:
-- `db/tests/m02-quien-edito-por-ultima-vez.sql` los ejecuta, copiados tal
-- cual, sobre filas plantadas (con una y dos ediciones, sin autora, con eventos
-- de otra organización y de otro tipo, con un valor ya escrito).
--
-- ─── QUÉ BLOQUEA, Y QUÉ LE PASA A QUIEN ESTÉ USANDO LA APLICACIÓN ───────────
-- Esta cabecera decía que la migración «falla pronto en vez de encolar a
-- nadie». No era exacto (H-7 del CONTRA, 13-10-2026). Lo que hace, en orden:
--
--   1. Pide el bloqueo exclusivo de `capability`. Mientras lo espera, toda
--      lectura y escritura de capacidades que llegue se pone en cola detrás; y
--      cuando lo obtiene, lo conserva hasta el COMMIT.
--   2. Con ése en la mano, pide el de `audit_event`. Mientras lo espera se
--      encolan detrás las escrituras de bitácora, es decir, casi cualquier
--      operación de la aplicación que guarde algo.
--   3. Con los dos, el trabajo son milisegundos, y el COMMIT los suelta.
--
-- Cada espera está acotada por `lock_timeout`. Si vence, la migración aborta,
-- no queda nada aplicado y la cola se libera. Lo peor que ve una persona es su
-- petición parada ese tiempo, una vez por tabla.
--
-- EL INTERBLOQUEO. Una transacción que ya escribió en la bitácora y DESPUÉS
-- toca `capability` espera a la migración, que la espera a ella. PostgreSQL
-- rompe el ciclo abortando a una de las dos cuando pasa `deadlock_timeout`, y
-- puede tocarle a la petición de la persona. Medido el 13-10-2026 sobre una
-- base desechable, con el `lock_timeout = '5s'` que esta migración traía y
-- `deadlock_timeout = 1s`: la transacción de la aplicación recibió «deadlock
-- detected» a los 2,5 s y la migración se aplicó; con la transacción bloqueada
-- antes, la abortada fue la migración, al segundo.
--
-- Por eso `lock_timeout` se fija a la MITAD de `deadlock_timeout` (entre
-- 100 ms y 1 s): la migración se rinde antes de que el detector llegue a
-- elegir víctima. Medido con el cambio, en los dos casos: la migración aborta
-- a los 0,5 s con «canceling statement due to lock timeout» y la transacción
-- de la aplicación termina bien. A cambio aborta con más facilidad si hay una
-- transacción larga abierta. Abortar es limpio: no aplica nada, y se repite.
--
-- ─── CÓMO Y CUÁNDO SE APLICA ────────────────────────────────────────────────
--   · Con POCO tráfico. Es una parada de hasta `lock_timeout` por tabla para
--     quien esté guardando algo, y con la aplicación en uso intenso la
--     migración abortará una y otra vez.
--   · Orden: PRIMERO esta migración, DESPUÉS el API que la acompaña. Al revés,
--     registrar o editar una capacidad da error: ese API escribe la columna.
--   · En el MISMO acto, arrancar el API nuevo (en local, recrear el
--     contenedor: `docker compose up -d api`). Lo que se edite en medio con un
--     API anterior que ya tenga la ruta de edición no mueve la columna: ver
--     «ENTRE ESTA MIGRACIÓN Y EL API QUE LA ESCRIBE».
--   · Si aborta con «lock timeout» o «deadlock detected» no ha cambiado nada:
--     se espera a que haya menos tráfico y se vuelve a lanzar.
--   · En producción, por el runbook: respaldo y ensayo sobre una copia con sus
--     propietarios. `desplegar-api.sh` no aplica migraciones.
--
-- ─── LO QUE NO SE HACE ──────────────────────────────────────────────────────
-- Ni política RLS nueva ni cambio en las dos de `capability` (0013): abrir una
-- ruta de plataforma para validar exigiría una, y es decisión del dueño (acta,
-- P3b). Ni CHECK que imponga la segregación en la base (`validated_by <>
-- created_by`, como hace la 0036 con los desafíos): hoy lo incumplirían las 2
-- capacidades de la empresa selladas por su propia autora, y qué se hace con
-- ellas el concilio lo dejó al dueño. Ni disparador: quién edita ya lo audita
-- el API. Ni SECURITY DEFINER, ni BYPASSRLS, ni GRANT: `vt_app_runtime`
-- conserva SELECT, INSERT y UPDATE de tabla (0013), que cubren la columna
-- nueva. Ninguna tabla nueva: la huella RLS no cambia. El relleno no toca
-- `updated_at`: no es una edición.
--
-- ─── CÓMO SE REVIERTE (como dueño de la tabla) ──────────────────────────────
-- Primero el API —el que acompaña a esta migración inserta la columna, y sin
-- ella registrar una capacidad daría error—, y después:
--     ALTER TABLE capability DROP COLUMN IF EXISTS last_edited_by;
-- Arrastra su clave foránea. No se pierde nada que no esté en la bitácora y en
-- `created_by`.
--
-- Idempotente: ADD COLUMN IF NOT EXISTS, DROP CONSTRAINT IF EXISTS antes del
-- alta, y el relleno sólo escribe donde falta el valor. Una segunda pasada no
-- pisa nada; si encuentra un valor ya escrito que contradice la bitácora, la
-- verificación aborta y no cambia nada.
-- =============================================================================

BEGIN;

-- Cuánto espera cada bloqueo exclusivo (ALTER TABLE) antes de rendirse: la
-- MITAD de `deadlock_timeout`, entre 100 ms y 1 s. Ver «QUÉ BLOQUEA» en la
-- cabecera. Por debajo de `deadlock_timeout` a propósito: si esta migración
-- entra en un interbloqueo con una transacción de la aplicación, se rinde ella
-- antes de que el detector de PostgreSQL llegue a elegir víctima, que podría
-- ser la petición de una persona.
DO $espera$
DECLARE
  detector_ms bigint;
BEGIN
  detector_ms := (extract(epoch FROM current_setting('deadlock_timeout')::interval) * 1000)::bigint;
  PERFORM set_config('lock_timeout', least(1000, greatest(100, detector_ms / 2))::text || 'ms', true);
END
$espera$;
-- El cable trampa de LEARN-061: una lectura que la RLS filtraría da error en
-- vez de cero filas.
SET LOCAL row_security = off;

-- ---------------------------------------------------------------------------
-- 0. Quién migra. Si no es el dueño de las dos tablas (ni superusuario), se
--    dice de quién son antes de que un ALTER falle a medias.
-- ---------------------------------------------------------------------------
DO $propietario$
DECLARE
  t     text;
  dueno oid;
BEGIN
  FOREACH t IN ARRAY ARRAY['capability', 'audit_event'] LOOP
    SELECT c.relowner INTO dueno FROM pg_class c WHERE c.oid = ('public.' || t)::regclass;
    IF NOT (pg_has_role(current_user, dueno, 'USAGE')
            OR (SELECT r.rolsuper FROM pg_roles r WHERE r.rolname = current_user)) THEN
      RAISE EXCEPTION '0091: la tabla % es de % y quien migra es %: esta migración la aplica el dueño de las tablas',
        t, pg_get_userbyid(dueno), current_user;
    END IF;
  END LOOP;
  IF NOT has_table_privilege(current_user, 'public.vt_identity', 'REFERENCES') THEN
    RAISE EXCEPTION '0091: % no puede referenciar vt_identity: la clave foránea de la columna nueva no se podría crear',
      current_user;
  END IF;
END
$propietario$;

-- ---------------------------------------------------------------------------
-- 1. La columna.
-- ---------------------------------------------------------------------------
ALTER TABLE capability ADD COLUMN IF NOT EXISTS last_edited_by uuid;

COMMENT ON COLUMN capability.last_edited_by IS
  'Quién escribió por última vez el CONTENIDO de la capacidad (título, descripción, sujeto, unidad, '
  'categoría, disponibilidad): quien la registró o quien la editó después con algún valor distinto. '
  'NO la mueven validar, rechazar, pedir revisión ni cambiar la visibilidad. Esa persona no valida ni '
  'rechaza la capacidad, igual que quien la registró (0091; concilio del 09-10-2026, DECISIÓN INTERINA '
  'I-15; VT-M02-RF-005). NULL: no consta edición posterior al registro, y se segrega contra created_by.';

-- ---------------------------------------------------------------------------
-- 2. La ventana sin FORCE. Ver la nota LEARN-061 de la cabecera.
-- ---------------------------------------------------------------------------
ALTER TABLE capability  NO FORCE ROW LEVEL SECURITY;
ALTER TABLE audit_event NO FORCE ROW LEVEL SECURITY;

-- Las dos piezas que siguen —el relleno y su verificación— van entre marcas
-- porque `db/tests/m02-quien-edito-por-ultima-vez.sql` las lleva COPIADAS y las
-- ejecuta sobre filas plantadas: una suite de la puerta entra por la entrada
-- estándar y no puede leer este archivo. Que la copia sea idéntica lo comprueba
-- `scripts/pruebas/relleno-0091-es-el-de-la-migracion.test.mjs`. Esta migración
-- no se edita una vez aplicada; lo que esa prueba vigila es la copia.

-- Las capacidades que ya existen. Sólo se escribe donde falta el valor y hay
-- uno que poner: una fila sin autora y sin ediciones se queda como está.
--
-- «La última edición» es la última ESCRITA: se ordena por `audit_event.id`, no
-- por `occurred_at`. `occurred_at` es `now()`, la hora en que EMPEZÓ la
-- transacción, y dos ediciones solapadas de la misma capacidad pueden quedar al
-- revés: gana la fila quien toma el bloqueo, no quien empezó antes. El `id` se
-- reparte al insertar el evento, con la fila ya bloqueada, así que sigue el
-- orden real en que se escribió el contenido.
-- >>> 0091:relleno
UPDATE capability c
   SET last_edited_by = r.quien
  FROM (
        SELECT k.id, COALESCE(u.actor_identity, k.created_by) AS quien
          FROM capability k
          LEFT JOIN (
                SELECT DISTINCT ON (e.organization_id, e.subject_id)
                       e.organization_id, e.subject_id, e.actor_identity
                  FROM audit_event e
                 WHERE e.subject_type = 'capability'
                   AND e.event_type = 'CapabilityUpdated'
                   AND e.actor_identity IS NOT NULL
                 ORDER BY e.organization_id, e.subject_id, e.id DESC
               ) u ON u.organization_id = k.organization_id
                  AND u.subject_id = k.id
         WHERE k.last_edited_by IS NULL
       ) r
 WHERE r.id = c.id
   AND r.quien IS NOT NULL;
-- <<< 0091:relleno

-- La verificación: el VALOR, contra la bitácora, y no sólo «no quedó nulo».
--
-- De TODA capacidad, no sólo de las recién rellenadas: `last_edited_by` es
-- quien firmó su última edición en la bitácora de su organización y, si no
-- consta ninguna, quien la registró (o NULL si tampoco consta). Es cierto tras
-- el relleno y sigue siéndolo con el API que acompaña a esta migración, que
-- escribe la columna y el evento en la misma transacción. Si deja de serlo es
-- que alguien editó sin mover la columna —un API anterior, después de aplicar
-- esto— y entonces quien reescribió el texto podría validarlo: se aborta y se
-- dice cuáles, con identificadores.
--
-- Se calcula por OTRO camino que el relleno (el mayor `id` y su fila, en vez de
-- DISTINCT ON), para que un error en uno no lo repita el otro. No corrige
-- nada. Y lo que la clave de abajo rechazaría, también con identificadores.
-- >>> 0091:verificacion
DO $verificacion$
DECLARE
  cuantas   bigint;
  muestra   text;
  huerfanas text;
BEGIN
  WITH ultima AS (
         SELECT e.organization_id, e.subject_id, max(e.id) AS evento
           FROM audit_event e
          WHERE e.subject_type = 'capability'
            AND e.event_type = 'CapabilityUpdated'
            AND e.actor_identity IS NOT NULL
          GROUP BY e.organization_id, e.subject_id
       ),
       malas AS (
         SELECT c.id
           FROM capability c
           LEFT JOIN ultima u ON u.organization_id = c.organization_id
                             AND u.subject_id = c.id
           LEFT JOIN audit_event e ON e.id = u.evento
          WHERE c.last_edited_by IS DISTINCT FROM COALESCE(e.actor_identity, c.created_by)
       )
  SELECT (SELECT count(*) FROM malas),
         (SELECT string_agg(m.id::text, ', ' ORDER BY m.id)
            FROM (SELECT id FROM malas ORDER BY id LIMIT 20) m)
    INTO cuantas, muestra;
  IF cuantas > 0 THEN
    RAISE EXCEPTION '0091: % capacidad(es) con un last_edited_by que no es quien firmó su última edición en la bitácora ni, a falta de ediciones, quien la registró (hasta 20): %',
      cuantas, muestra;
  END IF;

  SELECT string_agg(c.id::text, ', ' ORDER BY c.id) INTO huerfanas
    FROM capability c
   WHERE c.last_edited_by IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM vt_identity i WHERE i.id = c.last_edited_by);
  IF huerfanas IS NOT NULL THEN
    RAISE EXCEPTION '0091: hay capacidades cuyo last_edited_by no es una identidad que exista: %', huerfanas;
  END IF;
END
$verificacion$;
-- <<< 0091:verificacion

-- La clave, dentro de la ventana: su validación es una consulta, y con la
-- tabla forzada no vería las filas.
ALTER TABLE capability DROP CONSTRAINT IF EXISTS capability_last_edited_by_fkey;
ALTER TABLE capability
  ADD CONSTRAINT capability_last_edited_by_fkey
  FOREIGN KEY (last_edited_by) REFERENCES vt_identity (id);

ALTER TABLE capability  FORCE ROW LEVEL SECURITY;
ALTER TABLE audit_event FORCE ROW LEVEL SECURITY;

-- El cable trampa cubría el tramo que toca filas, y ese tramo termina aquí. De
-- aquí en adelante sólo se lee el catálogo.
SET LOCAL row_security = on;

-- ---------------------------------------------------------------------------
-- 3. Postcondición, sobre el catálogo. Si algo de esto no se cumple, la
--    migración entera se deshace.
-- ---------------------------------------------------------------------------
DO $postcondicion$
DECLARE
  t record;
  n int;
BEGIN
  -- La columna, como se describe: uuid y nulable.
  PERFORM 1
     FROM pg_attribute a
    WHERE a.attrelid = 'public.capability'::regclass
      AND a.attname = 'last_edited_by'
      AND NOT a.attisdropped
      AND a.atttypid = 'uuid'::regtype
      AND NOT a.attnotnull;
  IF NOT FOUND THEN
    RAISE EXCEPTION '0091: capability.last_edited_by no quedó como uuid nulable';
  END IF;

  -- Sin DEFAULT: el API anterior inserta sin ella y tiene que quedar NULL.
  PERFORM 1
     FROM pg_attrdef d
     JOIN pg_attribute a ON a.attrelid = d.adrelid AND a.attnum = d.adnum
    WHERE d.adrelid = 'public.capability'::regclass AND a.attname = 'last_edited_by';
  IF FOUND THEN
    RAISE EXCEPTION '0091: capability.last_edited_by tiene un DEFAULT, y no debe';
  END IF;

  -- La clave, una sola, hacia vt_identity.
  SELECT count(*) INTO n
    FROM pg_constraint k
   WHERE k.conrelid = 'public.capability'::regclass
     AND k.contype = 'f'
     AND k.confrelid = 'public.vt_identity'::regclass
     AND k.conkey = ARRAY[(SELECT a.attnum FROM pg_attribute a
                            WHERE a.attrelid = 'public.capability'::regclass
                              AND a.attname = 'last_edited_by')];
  IF n <> 1 THEN
    RAISE EXCEPTION '0091: capability.last_edited_by debería tener una clave foránea a vt_identity; tiene %', n;
  END IF;

  -- La ventana quedó cerrada: las dos tablas, con RLS habilitada y FORZADA.
  FOR t IN
    SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity
      FROM pg_class c
     WHERE c.oid IN ('public.capability'::regclass, 'public.audit_event'::regclass)
  LOOP
    IF NOT (t.relrowsecurity AND t.relforcerowsecurity) THEN
      RAISE EXCEPTION '0091: % no quedó con ENABLE y FORCE ROW LEVEL SECURITY', t.relname;
    END IF;
  END LOOP;

  -- Las políticas de capability son las dos de la 0013: aquí no se abre nada.
  SELECT count(*) INTO n
    FROM pg_policy p
   WHERE p.polrelid = 'public.capability'::regclass
     AND p.polname IN ('capability_propia', 'capability_ecosistema_lectura');
  IF n <> 2 THEN
    RAISE EXCEPTION '0091: capability debería conservar capability_propia y capability_ecosistema_lectura; se encontraron % de 2', n;
  END IF;

  -- El runtime puede leerla y escribirla: sin esto, registrar o editar una
  -- capacidad daría «permission denied» con el API nuevo.
  IF NOT (has_column_privilege('vt_app_runtime', 'public.capability', 'last_edited_by', 'SELECT')
          AND has_column_privilege('vt_app_runtime', 'public.capability', 'last_edited_by', 'INSERT')
          AND has_column_privilege('vt_app_runtime', 'public.capability', 'last_edited_by', 'UPDATE')) THEN
    RAISE EXCEPTION '0091: vt_app_runtime no puede leer o escribir capability.last_edited_by';
  END IF;
END
$postcondicion$;

COMMIT;
