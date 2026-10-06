-- 0088_need_privilegios_por_columna.sql
-- BORRADOR DEL ENSAYO (#335, etapa 2.1). No está sellado ni vive en db/migrations.
--
-- Qué hace: el rol de la aplicación deja de tener INSERT, UPDATE y DELETE sobre
-- la tabla `need` entera y pasa a tenerlos POR COLUMNAS.
--
--   UPDATE  title, description, territory, commune_cut, status, version, updated_at
--           (las siete que el API actualiza: el guardado, la conversión y la
--            herramienta de territorio).
--   INSERT  organization_id, created_by, title, description, original_text,
--           territory, commune_cut (las siete del alta del API) más `id`: el API
--           no lo manda, pero las suites de db/tests siembran necesidades con id
--           fijo como el rol de la aplicación, y concederlo no debilita nada.
--   DELETE  ninguno.
--
-- Qué cierra: reescribir `original_text`, cambiar `visibility`, `created_by` u
-- `organization_id` por UPDATE; borrar una necesidad; y que una necesidad NAZCA
-- con `visibility`, `status`, `version`, `created_at` o `updated_at` elegidos por
-- quien inserta (nace siempre `private`, `draft`, versión 1).
--
-- Qué NO cierra, dicho sin adornos:
--   · `UPDATE (status)` sigue concedido, porque la conversión lo usa: una
--     necesidad puede pasar a `converted` sin desafío por un UPDATE. Es el grafo
--     de estados (B-02), fuera de esta issue.
--   · `created_by` tiene que poder escribirse en el alta: que sea la identidad de
--     la sesión lo sigue garantizando sólo el API.
--   · Ata al rol de la aplicación, no al propietario (ADR-042).
--
-- Por qué postcondición (N-2): si `need` no es de quien aplica, REVOKE y GRANT
-- emiten sólo un AVISO («no privileges could be revoked») y el guion saldría con
-- 0 sin haber cambiado nada. Aquí se comprueba el privilegio EFECTIVO, columna
-- por columna, para `vt_app_runtime` y para todo rol que sea miembro suyo, y se
-- aborta si no es exactamente el declarado. Toda columna de `need` tiene que
-- estar clasificada: una columna que este fichero no conoce también aborta.
--
-- Idempotente: REVOKE a nivel de tabla (que retira también los privilegios por
-- columna que hubiera) y GRANT de las dos listas.
--
-- Cómo se revierte (vuelve al estado de la 0003):
--   GRANT INSERT, UPDATE, DELETE ON need TO vt_app_runtime;

BEGIN;

SET LOCAL row_security = off;
SET LOCAL lock_timeout = '10s';

DO $propietario$
DECLARE
  propietario name;
BEGIN
  SELECT pg_get_userbyid(c.relowner) INTO propietario
    FROM pg_class c
   WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r' AND c.relname = 'need';
  IF propietario IS NULL THEN
    RAISE EXCEPTION '0088: no existe la tabla need en public.';
  END IF;
  IF NOT pg_has_role(current_user, propietario, 'USAGE') THEN
    RAISE EXCEPTION USING
      ERRCODE = 'insufficient_privilege',
      MESSAGE = format('0088: %s no es propietario de need (de %I).', current_user, propietario),
      HINT    = 'Un REVOKE de quien no es propietario no revoca nada y no da error. La aplica el '
                'propietario de la tabla o un superusuario, a mano y con su recibo (runbook, §4.2).';
  END IF;
END
$propietario$;

REVOKE INSERT, UPDATE, DELETE ON need FROM vt_app_runtime;

GRANT INSERT (id, organization_id, created_by, title, description, original_text, territory, commune_cut)
  ON need TO vt_app_runtime;
GRANT UPDATE (title, description, territory, commune_cut, status, version, updated_at)
  ON need TO vt_app_runtime;

-- ---------------------------------------------------------------------------
-- Postcondición: el privilegio efectivo, no la ausencia de error.
-- ---------------------------------------------------------------------------
DO $post$
DECLARE
  -- La clasificación completa de las columnas de `need`. Las dos primeras listas
  -- son lo concedido; `cerradas` es lo que el rol de la aplicación no escribe ni
  -- en el alta ni después. Una columna puede estar en `en_alta` y no en
  -- `en_guardado` (y al revés): cada privilegio se comprueba por separado.
  en_alta     constant text[] := ARRAY['id','organization_id','created_by','title','description',
                                       'original_text','territory','commune_cut'];
  en_guardado constant text[] := ARRAY['title','description','territory','commune_cut','status',
                                       'version','updated_at'];
  cerradas    constant text[] := ARRAY['visibility','created_at','busqueda'];
  sin_clasificar text;
  inexistentes   text;
  propietario    oid;
  rol            record;
  col            record;
  fallos         text := '';
BEGIN
  SELECT c.relowner INTO propietario FROM pg_class c WHERE c.oid = 'public.need'::regclass;

  SELECT string_agg(a.attname, ', ' ORDER BY a.attnum) INTO sin_clasificar
    FROM pg_attribute a
   WHERE a.attrelid = 'public.need'::regclass AND a.attnum > 0 AND NOT a.attisdropped
     AND a.attname <> ALL (en_alta || en_guardado || cerradas);
  IF sin_clasificar IS NOT NULL THEN
    RAISE EXCEPTION USING
      MESSAGE = format('0088: postcondición: columnas de need sin clasificar: %s.', sin_clasificar),
      HINT    = 'Cada columna de need se declara concedida (en el alta, en el guardado) o cerrada. '
                'Una columna que esta migración no conoce no se concede ni se cierra por omisión.';
  END IF;

  SELECT string_agg(x, ', ') INTO inexistentes
    FROM unnest(en_alta || en_guardado || cerradas) AS x
   WHERE NOT EXISTS (SELECT 1 FROM pg_attribute a
                      WHERE a.attrelid = 'public.need'::regclass AND a.attname = x
                        AND a.attnum > 0 AND NOT a.attisdropped);
  IF inexistentes IS NOT NULL THEN
    RAISE EXCEPTION '0088: postcondición: columnas clasificadas que need no tiene: %.', inexistentes;
  END IF;

  -- `vt_app_runtime` y todo rol que sea miembro suyo, directo o no. Se excluyen
  -- los superusuarios y quien pueda actuar como propietario: no son «la
  -- aplicación» y tienen todos los privilegios por definición.
  FOR rol IN
    WITH RECURSIVE miembros(oid) AS (
      SELECT r.oid FROM pg_roles r WHERE r.rolname = 'vt_app_runtime'
      UNION
      SELECT am.member FROM pg_auth_members am JOIN miembros m ON am.roleid = m.oid
    )
    SELECT r.oid, r.rolname
      FROM miembros m JOIN pg_roles r ON r.oid = m.oid
     WHERE NOT r.rolsuper AND NOT pg_has_role(r.oid, propietario, 'USAGE')
     ORDER BY r.rolname
  LOOP
    IF NOT has_table_privilege(rol.oid, 'public.need', 'SELECT') THEN
      fallos := fallos || format(' [%s perdió SELECT]', rol.rolname);
    END IF;
    IF has_table_privilege(rol.oid, 'public.need', 'DELETE') THEN
      fallos := fallos || format(' [%s conserva DELETE]', rol.rolname);
    END IF;
    IF has_table_privilege(rol.oid, 'public.need', 'TRUNCATE') THEN
      fallos := fallos || format(' [%s tiene TRUNCATE]', rol.rolname);
    END IF;
    IF has_table_privilege(rol.oid, 'public.need', 'INSERT') THEN
      fallos := fallos || format(' [%s conserva INSERT sobre la tabla entera]', rol.rolname);
    END IF;
    IF has_table_privilege(rol.oid, 'public.need', 'UPDATE') THEN
      fallos := fallos || format(' [%s conserva UPDATE sobre la tabla entera]', rol.rolname);
    END IF;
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
  END LOOP;

  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'vt_app_runtime') THEN
    fallos := fallos || ' [no existe el rol vt_app_runtime]';
  END IF;

  IF fallos <> '' THEN
    RAISE EXCEPTION USING
      MESSAGE = '0088: postcondición: los privilegios de need no son los declarados:' || fallos,
      HINT    = 'No se aplica nada. Mira quién concedió qué: \dp need';
  END IF;
END
$post$;

COMMIT;
