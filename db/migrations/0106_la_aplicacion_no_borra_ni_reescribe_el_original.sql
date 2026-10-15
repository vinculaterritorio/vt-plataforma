-- =============================================================================
-- 0106 — la aplicación no borra necesidades ni desafíos, y escribe `need` sólo
-- por las columnas declaradas (#335, etapa 2.2, SB-5 y SB-6).
--
-- Origen: diseño `docs/datos/MODELO_REAL_2026-10-03/DISENO_335_SEGUNDA_BARRERA.md`
-- §4.5, N-2, N-5, N-6 y N-7 (borrador del ensayo `ensayo-335/ddl/0088_…`,
-- renumerado: ese número ya lo tenía otra migración) y acta del concilio del
-- 15-10-2026 (`gobernanza/gates/CONCILIO_2026-10-15_ACTA_335.md`, I-21, I-22,
-- I-26 y §4 H1).
-- Requisitos: S-005 «`original_text` inmutable desde que existe» (VT-AI-01-001)
-- y «guardar jamás cambia `visibility`» (VT-SEC-VIS-001); S-007 «la Need no se
-- elimina»; I-23 «una conversión por necesidad», que con `DELETE` sobre
-- `challenge` se esquivaba borrando el desafío y creando otro.
--
-- ─── QUÉ HABÍA ──────────────────────────────────────────────────────────────
-- `0003_roles_rls.sql:28` concede a `vt_app_runtime` SELECT, INSERT, UPDATE y
-- DELETE sobre `need` y `challenge` enteras. Medido en
-- `db/tests/m03-la-aplicacion-no-borra-ni-reescribe.sql` sobre las 91
-- migraciones hasta la 0105, todo ACEPTADO por el motor para la dueña:
--   · reescribir `original_text`, `visibility`, `created_by`, `created_at`;
--   · nacer `public`, `converted`, con versión o fechas elegidas;
--   · `INSERT … ON CONFLICT DO UPDATE SET original_text` como puerta trasera;
--   · borrar una necesidad sin hijas; borrar el desafío de una necesidad y
--     crear otro sobre la misma (H1 del CONTRA de la pieza 1).
--
-- ─── QUÉ HACE ───────────────────────────────────────────────────────────────
-- need:      REVOKE INSERT, UPDATE, DELETE, TRUNCATE a nivel de tabla y GRANT
--            por columnas:
--   INSERT  id, organization_id, created_by, title, description, original_text,
--           territory, commune_cut. Las siete del alta del API
--           (`need.service.ts`, `crearNecesidad`) más `id`: las suites de
--           db/tests siembran con id fijo como el rol de la aplicación.
--   UPDATE  title, description, territory, commune_cut, status, version,
--           updated_at. Las del guardado (`need.service.ts`,
--           `actualizarNecesidad`), la conversión (`status`, `updated_at`) y
--           `tools/conciliar-territorio.ts` (`commune_cut`, `territory`).
--   Cerradas en los dos: `visibility` (I-26), `created_at`; `busqueda` es
--           generada. `original_text` sólo en el alta (I-22). `status`,
--           `version` y `updated_at` no se eligen al nacer.
--   SELECT  se conserva.
-- challenge: REVOKE DELETE (H1). INSERT y UPDATE siguen a nivel de tabla.
--
-- I-22 dice que `title` y `description` también quedan fuera del UPDATE. NO se
-- hace: el guardado de la ficha (PATCH /needs/{id}, S-005) los escribe, y
-- cerrarlos rompe el producto. El diseño §4.5 los concede. Queda como
-- discrepancia del acta para el concilio; la reversa es un REVOKE de dos
-- columnas.
--
-- Privilegios, no disparadores (I-22, ADR-042): la segunda barrera es contra
-- los errores de la aplicación. Un disparador ataría también al propietario y
-- cerraría la rectificación o cancelación legal (P-04), que no se decidió.
--
-- ─── POR QUÉ HAY POSTCONDICIÓN (N-2) ────────────────────────────────────────
-- Si quien aplica no es el propietario, REVOKE y GRANT emiten sólo un AVISO y el
-- guion sale con 0 sin cambiar nada; y un privilegio concedido por otro con
-- opción de concesión no se revoca, ni siquiera con aviso. Por eso:
--   · cable trampa: quien aplica tiene que poder actuar como propietario de las
--     dos tablas; si no, aborta diciendo de quién son;
--   · postcondición sobre el privilegio EFECTIVO, columna por columna y con los
--     valores exactos de esta cabecera, para `vt_app_runtime` y para todo rol
--     que sea miembro suyo; uno de ellos que sea superusuario, tenga BYPASSRLS
--     o sea miembro del propietario (A8) aborta nombrándolo; una columna de `need` que esta migración no clasifica
--     también aborta; y cualquier privilegio de escritura concedido a PUBLIC
--     sobre las dos tablas, o sobre una columna de `need`, aborta nombrándolo.
--
-- ─── COSTE ACEPTADO ─────────────────────────────────────────────────────────
-- Una necesidad o un desafío se borran sólo a mano, como propietario y con su
-- recibo (I-21). Las pruebas que limpiaban como el rol de la aplicación pasan a
-- limpiar como propietario. Una columna nueva de `need` exige clasificarla aquí
-- (o en la migración que la traiga) y en `m03-la-aplicacion-no-borra-ni-reescribe.sql`.
--
-- ─── LO QUE NO SE HACE ──────────────────────────────────────────────────────
-- Ni disparador, ni política, ni SECURITY DEFINER, ni BYPASSRLS. No toca filas:
-- no lee datos y no necesita quitar el forzado de RLS. La huella RLS no cambia.
--
-- ─── LO QUE NO CIERRA ───────────────────────────────────────────────────────
--   · `UPDATE (status)` sigue concedido porque la conversión lo usa: una
--     necesidad puede pasar a `converted` sin desafío (B-02, fuera de #335).
--   · `created_by` se escribe en el alta: que sea la identidad de la sesión lo
--     garantiza sólo el API. No se reescribe después.
--   · No ata al propietario (ADR-042).
--
-- ─── CÓMO SE REVIERTE (como propietario; no se pierde ningún dato) ──────────
--   GRANT INSERT, UPDATE, DELETE ON need TO vt_app_runtime;
--   GRANT DELETE ON challenge TO vt_app_runtime;
--
-- Idempotente: el REVOKE a nivel de tabla retira también los privilegios por
-- columna que hubiera, y los GRANT dejan siempre las mismas dos listas.
-- =============================================================================

BEGIN;

SET LOCAL lock_timeout = '10s';

-- ---------------------------------------------------------------------------
-- 0. Cable trampa: quien aplica actúa como propietario de las dos tablas.
-- ---------------------------------------------------------------------------
DO $propietario$
DECLARE
  vistas int;
  ajenas text;
BEGIN
  SELECT count(*),
         string_agg(format('%I (de %I)', c.relname, pg_get_userbyid(c.relowner)), ', ' ORDER BY c.relname)
           FILTER (WHERE NOT (pg_has_role(current_user, c.relowner, 'USAGE')
                              OR (SELECT r.rolsuper FROM pg_roles r WHERE r.rolname = current_user)))
    INTO vistas, ajenas
    FROM pg_class c
   WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r'
     AND c.relname IN ('need', 'challenge');
  IF vistas <> 2 THEN
    RAISE EXCEPTION '0106: faltan tablas: se esperaban need y challenge en public y hay %.', vistas;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'vt_app_runtime') THEN
    RAISE EXCEPTION '0106: no existe el rol vt_app_runtime.';
  END IF;
  IF ajenas IS NOT NULL THEN
    RAISE EXCEPTION USING
      ERRCODE = 'insufficient_privilege',
      MESSAGE = format('0106: %s no es propietario de: %s.', current_user, ajenas),
      HINT    = 'Un REVOKE de quien no es propietario no revoca nada y no da error. La aplica el '
                'propietario de las tablas o un superusuario, a mano y con su recibo (runbook de migraciones, §4.2).';
  END IF;
END
$propietario$;

-- ---------------------------------------------------------------------------
-- 1. Los privilegios.
-- ---------------------------------------------------------------------------
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON need FROM vt_app_runtime;

GRANT INSERT (id, organization_id, created_by, title, description, original_text, territory, commune_cut)
  ON need TO vt_app_runtime;
GRANT UPDATE (title, description, territory, commune_cut, status, version, updated_at)
  ON need TO vt_app_runtime;

REVOKE DELETE, TRUNCATE ON challenge FROM vt_app_runtime;

-- ---------------------------------------------------------------------------
-- 2. Postcondición: el privilegio efectivo, con los valores exactos.
-- ---------------------------------------------------------------------------
DO $post$
DECLARE
  -- La clasificación completa de las columnas de `need`. Una columna puede
  -- estar en `en_alta` y no en `en_guardado` (y al revés): cada privilegio se
  -- comprueba por separado. `cerradas` no se escribe ni al nacer ni después.
  en_alta     constant text[] := ARRAY['id','organization_id','created_by','title','description',
                                       'original_text','territory','commune_cut'];
  en_guardado constant text[] := ARRAY['title','description','territory','commune_cut','status',
                                       'version','updated_at'];
  cerradas    constant text[] := ARRAY['visibility','created_at','busqueda'];
  escritura   constant text[] := ARRAY['INSERT','UPDATE','DELETE','TRUNCATE'];
  sin_clasificar text;
  inexistentes   text;
  publicos       text;
  rol            record;
  col            record;
  fallos         text := '';
BEGIN
  SELECT string_agg(a.attname, ', ' ORDER BY a.attnum) INTO sin_clasificar
    FROM pg_attribute a
   WHERE a.attrelid = 'public.need'::regclass AND a.attnum > 0 AND NOT a.attisdropped
     AND a.attname <> ALL (en_alta || en_guardado || cerradas);
  IF sin_clasificar IS NOT NULL THEN
    RAISE EXCEPTION USING
      MESSAGE = format('0106: postcondición: columnas de need sin clasificar: %s.', sin_clasificar),
      HINT    = 'Cada columna de need se declara concedida (en el alta, en el guardado) o cerrada. '
                'Una columna que esta migración no conoce no se concede ni se cierra por omisión.';
  END IF;

  SELECT string_agg(x, ', ') INTO inexistentes
    FROM unnest(en_alta || en_guardado || cerradas) AS x
   WHERE NOT EXISTS (SELECT 1 FROM pg_attribute a
                      WHERE a.attrelid = 'public.need'::regclass AND a.attname = x
                        AND a.attnum > 0 AND NOT a.attisdropped);
  IF inexistentes IS NOT NULL THEN
    RAISE EXCEPTION '0106: postcondición: columnas clasificadas que need no tiene: %.', inexistentes;
  END IF;

  -- PUBLIC (grantee 0): ningún privilegio de escritura, ni de tabla ni de columna.
  SELECT string_agg(DISTINCT p.donde || ' ' || p.privilegio, ', ') INTO publicos
    FROM (
      SELECT c.relname::text AS donde, e.privilege_type AS privilegio
        FROM pg_class c, aclexplode(c.relacl) e
       WHERE c.oid IN ('public.need'::regclass, 'public.challenge'::regclass)
         AND e.grantee = 0 AND e.privilege_type = ANY (escritura)
      UNION ALL
      SELECT 'need.' || a.attname, e.privilege_type
        FROM pg_attribute a, aclexplode(a.attacl) e
       WHERE a.attrelid = 'public.need'::regclass AND a.attnum > 0 AND NOT a.attisdropped
         AND e.grantee = 0 AND e.privilege_type = ANY (escritura)
    ) p;
  IF publicos IS NOT NULL THEN
    fallos := fallos || format(' [PUBLIC tiene %s]', publicos);
  END IF;

  -- `vt_app_runtime` y todo rol que sea miembro suyo, directo o no (entre
  -- ellos, el rol de login del API: si su `SET ROLE` falla, `pool.ts` sigue con
  -- la conexión como ese rol). Sólo se excluye el propio PROPIETARIO de cada
  -- tabla. Cualquier otro que sea superusuario, tenga BYPASSRLS o sea miembro
  -- (con o sin herencia) del propietario de need o challenge es un fallo, y se
  -- nombra: con eso la aplicación borraría y reescribiría por la puerta del
  -- propietario (A8 del CONTRA de la pieza 4: `GRANT vt_migrator TO vt_app`).
  FOR rol IN
    WITH RECURSIVE miembros(oid) AS (
      SELECT r.oid FROM pg_roles r WHERE r.rolname = 'vt_app_runtime'
      UNION
      SELECT am.member FROM pg_auth_members am JOIN miembros m ON am.roleid = m.oid
    )
    SELECT r.oid, r.rolname, r.rolsuper, r.rolbypassrls,
           r.oid <> (SELECT relowner FROM pg_class WHERE oid = 'public.need'::regclass)
             AND pg_has_role(r.oid, (SELECT relowner FROM pg_class WHERE oid = 'public.need'::regclass), 'MEMBER')
             AS dueno_need,
           r.oid <> (SELECT relowner FROM pg_class WHERE oid = 'public.challenge'::regclass)
             AND pg_has_role(r.oid, (SELECT relowner FROM pg_class WHERE oid = 'public.challenge'::regclass), 'MEMBER')
             AS dueno_challenge
      FROM miembros m JOIN pg_roles r ON r.oid = m.oid
     WHERE r.oid NOT IN (SELECT relowner FROM pg_class
                          WHERE oid IN ('public.need'::regclass, 'public.challenge'::regclass))
     ORDER BY r.rolname
  LOOP
    IF rol.rolsuper OR rol.rolbypassrls OR rol.dueno_need OR rol.dueno_challenge THEN
      fallos := fallos || format(' [%s, que es o actúa como vt_app_runtime, es: %s]', rol.rolname,
                                 concat_ws(', ',
                                   CASE WHEN rol.rolsuper THEN 'superusuario' END,
                                   CASE WHEN rol.rolbypassrls THEN 'BYPASSRLS' END,
                                   CASE WHEN rol.dueno_need THEN 'miembro del propietario de need' END,
                                   CASE WHEN rol.dueno_challenge THEN 'miembro del propietario de challenge' END));
      CONTINUE;
    END IF;
    -- need, a nivel de tabla.
    IF NOT has_table_privilege(rol.oid, 'public.need', 'SELECT') THEN
      fallos := fallos || format(' [%s perdió SELECT sobre need]', rol.rolname);
    END IF;
    IF has_table_privilege(rol.oid, 'public.need', 'DELETE') THEN
      fallos := fallos || format(' [%s conserva DELETE sobre need]', rol.rolname);
    END IF;
    IF has_table_privilege(rol.oid, 'public.need', 'TRUNCATE') THEN
      fallos := fallos || format(' [%s tiene TRUNCATE sobre need]', rol.rolname);
    END IF;
    IF has_table_privilege(rol.oid, 'public.need', 'INSERT') THEN
      fallos := fallos || format(' [%s conserva INSERT sobre need entera]', rol.rolname);
    END IF;
    IF has_table_privilege(rol.oid, 'public.need', 'UPDATE') THEN
      fallos := fallos || format(' [%s conserva UPDATE sobre need entera]', rol.rolname);
    END IF;
    -- need, columna por columna: exactamente las listas de arriba.
    FOR col IN
      SELECT a.attname::text AS nombre
        FROM pg_attribute a
       WHERE a.attrelid = 'public.need'::regclass AND a.attnum > 0 AND NOT a.attisdropped
       ORDER BY a.attnum
    LOOP
      IF has_column_privilege(rol.oid, 'public.need', col.nombre, 'INSERT') <> (col.nombre = ANY (en_alta)) THEN
        fallos := fallos || format(' [%s INSERT(%s) = %s]', rol.rolname, col.nombre,
                                   has_column_privilege(rol.oid, 'public.need', col.nombre, 'INSERT'));
      END IF;
      IF has_column_privilege(rol.oid, 'public.need', col.nombre, 'UPDATE') <> (col.nombre = ANY (en_guardado)) THEN
        fallos := fallos || format(' [%s UPDATE(%s) = %s]', rol.rolname, col.nombre,
                                   has_column_privilege(rol.oid, 'public.need', col.nombre, 'UPDATE'));
      END IF;
    END LOOP;
    -- challenge: lee, crea y actualiza; no borra ni vacía.
    IF NOT (has_table_privilege(rol.oid, 'public.challenge', 'SELECT')
            AND has_table_privilege(rol.oid, 'public.challenge', 'INSERT')
            AND has_table_privilege(rol.oid, 'public.challenge', 'UPDATE')) THEN
      fallos := fallos || format(' [%s perdió SELECT, INSERT o UPDATE sobre challenge]', rol.rolname);
    END IF;
    IF has_table_privilege(rol.oid, 'public.challenge', 'DELETE') THEN
      fallos := fallos || format(' [%s conserva DELETE sobre challenge]', rol.rolname);
    END IF;
    IF has_table_privilege(rol.oid, 'public.challenge', 'TRUNCATE') THEN
      fallos := fallos || format(' [%s tiene TRUNCATE sobre challenge]', rol.rolname);
    END IF;
  END LOOP;

  IF fallos <> '' THEN
    RAISE EXCEPTION USING
      MESSAGE = '0106: postcondición: los privilegios de need y challenge no son los declarados:' || fallos,
      HINT    = 'No se aplica nada. Mira quién concedió qué: \dp need y \dp challenge. Un privilegio '
                'concedido por otro rol con opción de concesión no lo revoca el propietario: lo revoca quien lo concedió.';
  END IF;
END
$post$;

COMMIT;
