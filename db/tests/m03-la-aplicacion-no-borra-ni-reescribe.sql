-- m03-la-aplicacion-no-borra-ni-reescribe.sql — suite de ATAQUE y de la PUERTA
-- de la migración 0106 (#335, etapa 2.2, SB-5 y SB-6; N-6 del diseño).
--
--   0106  `need`: sin DELETE ni TRUNCATE para la aplicación; INSERT y UPDATE
--         por columnas. `challenge`: sin DELETE ni TRUNCATE.
--
-- Dos mitades:
--   P  · El CATÁLOGO (N-6). La postcondición de la 0106 sólo corre al aplicar.
--        Esta suite corre en cada puerta y exige que TODA columna de `need`
--        esté en la lista concedida (alta, guardado) o en la cerrada, y que el
--        privilegio efectivo de `vt_app_runtime` —y de todo rol miembro suyo, y
--        de PUBLIC— sea exactamente ése. Una columna nueva de `need` que nadie
--        clasifique pone esta suite en rojo: si el API la escribe sin GRANT, en
--        producción sería un 500 que ninguna otra suite ve.
--   A–E · El MOTOR. Lo que la aplicación sigue pudiendo hacer (lo que hace el
--        API: alta, guardado, conversión, conciliación del territorio, FOR
--        UPDATE) y lo que deja de poder hacer, por SQLSTATE y mensaje: 42501
--        «permission denied for table …», que NO es la RLS (también 42501,
--        «row-level security»).
--
-- Sobre una base sin la 0106 esta suite sale en ROJO: la mitad P y los casos
-- B, C y D dan FALLA (medido sobre las 91 migraciones hasta la 0105).
--
-- Requisitos: S-005 (`original_text` inmutable, VT-AI-01-001; guardar no cambia
-- `visibility`, VT-SEC-VIS-001), S-007 (la Need no se elimina), I-21, I-22, I-23
-- e I-26 del concilio del 15-10-2026.
--
-- Todo ocurre en UNA transacción que termina en ROLLBACK. La partida se siembra
-- como superusuario; los casos corren como `vt_app_runtime` con el inquilino
-- fijado como lo hace el API, y la mitad E como `vt_migrator` (propietario).
-- Para el juez de la puerta: una sentencia `… AS resultado;` por veredicto.
-- juez: al menos 50 PASA

\set ON_ERROR_STOP on

\set PER    'b3360000-0000-4000-8000-0000000000f0'
\set IDE    'b3360000-0000-4000-8000-0000000000f1'
\set ORG_A  'b3360000-0000-4000-8000-00000000000a'
\set N1     'b3360000-0000-4000-8000-0000000000a1'
\set N2     'b3360000-0000-4000-8000-0000000000a2'
\set N3     'b3360000-0000-4000-8000-0000000000a3'
\set NX     'b3360000-0000-4000-8000-0000000000af'
\set D1     'b3360000-0000-4000-8000-0000000000d1'

BEGIN;

CREATE FUNCTION pg_temp.fijar(p_org uuid) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('vt.organization_id', COALESCE(p_org::text, ''), true);
END
$$;

-- Ejecuta las sentencias en orden, como ese inquilino, y lo deshace todo.
-- Lo que se informa es lo que hizo la ÚLTIMA (o el primer error).
CREATE FUNCTION pg_temp.intento(p_org uuid, p_sql text[]) RETURNS text
LANGUAGE plpgsql AS $$
DECLARE
  n bigint;
  s text;
  restriccion text;
BEGIN
  PERFORM pg_temp.fijar(p_org);
  BEGIN
    FOREACH s IN ARRAY p_sql LOOP
      EXECUTE s;
      GET DIAGNOSTICS n = ROW_COUNT;
    END LOOP;
    RAISE EXCEPTION USING ERRCODE = 'VT000', MESSAGE = n::text;
  EXCEPTION
    WHEN SQLSTATE 'VT000' THEN n := SQLERRM::bigint;
    WHEN OTHERS THEN
      GET STACKED DIAGNOSTICS restriccion = CONSTRAINT_NAME;
      PERFORM pg_temp.fijar(NULL);
      IF SQLSTATE = '42501' AND SQLERRM LIKE 'permission denied for table %' THEN RETURN 'rechazado-permiso'; END IF;
      IF SQLERRM LIKE '%row-level security%' THEN RETURN 'rechazado-rls'; END IF;
      RETURN 'rechazado-' || SQLSTATE || '-' || COALESCE(restriccion, '');
  END;
  PERFORM pg_temp.fijar(NULL);
  IF n = 0 THEN RETURN 'cero'; END IF;
  RETURN 'aceptado';
END
$$;

CREATE FUNCTION pg_temp.veredicto(p_bien boolean, p_id text, p_si text, p_no text) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN p_bien IS TRUE THEN 'PASA  ' || p_id || ' (' || p_si || ')'
              ELSE 'FALLA ' || p_id || ' (' || p_no || ')' END
$$;

CREATE FUNCTION pg_temp.espera(p_id text, p_que text, p_dijo text, p_esperado text) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
  SELECT pg_temp.veredicto(p_dijo = p_esperado, p_id, p_que || ': ' || p_esperado,
                           p_que || ': se esperaba «' || p_esperado || '» y el motor dijo «' || p_dijo || '»')
$$;

-- La clasificación de las columnas de `need`. Es la MISMA de la cabecera de la
-- 0106, repetida a propósito: quien añada una columna a `need` tiene que
-- decidir aquí, en la puerta, si la aplicación la escribe al nacer, al guardar
-- o nunca. Si el API escribe una columna nueva, su GRANT va en la migración
-- que la crea, y esta tabla se pone al día en el mismo cambio.
CREATE TEMP TABLE clasificacion (columna text PRIMARY KEY, en_alta boolean NOT NULL, en_guardado boolean NOT NULL)
  ON COMMIT DROP;
INSERT INTO clasificacion VALUES
  ('id',              true,  false),
  ('organization_id', true,  false),
  ('created_by',      true,  false),
  ('title',           true,  true),
  ('description',     true,  true),
  ('original_text',   true,  false),
  ('territory',       true,  true),
  ('commune_cut',     true,  true),
  ('status',          false, true),
  ('version',         false, true),
  ('updated_at',      false, true),
  -- 0124 concede UPDATE (visibility) para la admisión. La dueña no la mueve:
  -- lo corta el disparador (0127), no el grant. 336-C.visibility lo mide.
  ('visibility',      false, true),
  ('created_at',      false, false),
  ('busqueda',        false, false),
  -- 0119: el alta del canal escribe las cinco; origin no se actualiza.
  ('origin',                    true,  false),
  ('desired_visibility',        true,  true),
  ('sector_code',               true,  true),
  ('contact_email',             true,  true),
  ('estimated_beneficiaries',   true,  true),
  -- 0125: las nueve del formulario extendido se escriben al nacer y al guardar.
  ('area_kind',                 true,  true),
  ('locality_label',            true,  true),
  ('geo_lat',                   true,  true),
  ('geo_lng',                   true,  true),
  ('beneficiary_kind',          true,  true),
  ('urgency',                   true,  true),
  ('collection_program',        true,  true),
  ('context_note',              true,  true),
  ('counterpart_offer',         true,  true);

-- ---------------------------------------------------------------------------
\echo '== Partida: la empresa A con tres necesidades (una sin hijas) y un desafío =='
INSERT INTO person (id, full_name) VALUES (:'PER', 'Persona de la suite 336');
INSERT INTO vt_identity (id, person_id) VALUES (:'IDE', :'PER');
INSERT INTO organization (id, legal_name, kind, region) VALUES
  (:'ORG_A', 'Empresa A de la suite 336', 'empresa', 'Ñuble');
INSERT INTO need (id, organization_id, created_by, title, description, original_text) VALUES
  (:'N1', :'ORG_A', :'IDE', 'Necesidad uno',  'Texto uno',  'Texto uno'),
  (:'N2', :'ORG_A', :'IDE', 'Necesidad dos',  'Texto dos',  'Texto dos'),
  (:'N3', :'ORG_A', :'IDE', 'Necesidad tres', 'Texto tres', 'Texto tres');
UPDATE need SET status = 'converted' WHERE id = :'N3';
INSERT INTO challenge (id, organization_id, need_id, created_by, title) VALUES
  (:'D1', :'ORG_A', :'N3', :'IDE', 'Desafío de la tres');

SELECT pg_temp.veredicto(
  (SELECT count(*) FROM need WHERE organization_id = :'ORG_A') = 3
  AND (SELECT count(*) FROM challenge WHERE organization_id = :'ORG_A') = 1,
  '336-0', 'la partida existe: tres necesidades y un desafío',
  'la partida no se sembró: el resto de la suite sería vacuo') AS resultado;

-- ===========================================================================
-- P · El catálogo (N-6): la clasificación es completa y el privilegio exacto.
-- ===========================================================================
\echo '336-P — toda columna de need está clasificada, y el privilegio efectivo es exactamente el declarado'
SELECT pg_temp.veredicto(sin IS NULL, '336-P0', 'toda columna de need está clasificada',
  'columnas de need sin clasificar (decide si la aplicación la escribe al nacer, al guardar o nunca): ' || sin) AS resultado
  FROM (SELECT string_agg(a.attname, ', ' ORDER BY a.attnum) AS sin
          FROM pg_attribute a
         WHERE a.attrelid = 'public.need'::regclass AND a.attnum > 0 AND NOT a.attisdropped
           AND a.attname NOT IN (SELECT columna FROM clasificacion)) x;
SELECT pg_temp.veredicto(sobra IS NULL, '336-P0b', 'toda columna clasificada existe en need',
  'columnas clasificadas que need ya no tiene: ' || sobra) AS resultado
  FROM (SELECT string_agg(c.columna, ', ') AS sobra FROM clasificacion c
         WHERE NOT EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = 'public.need'::regclass
                             AND a.attname = c.columna AND a.attnum > 0 AND NOT a.attisdropped)) x;

-- Una fila por columna: INSERT y UPDATE efectivos de vt_app_runtime.
SELECT pg_temp.veredicto(
  has_column_privilege('vt_app_runtime', 'public.need', c.columna, 'INSERT') = c.en_alta
  AND has_column_privilege('vt_app_runtime', 'public.need', c.columna, 'UPDATE') = c.en_guardado,
  '336-P1.' || c.columna,
  format('INSERT=%s UPDATE=%s', c.en_alta, c.en_guardado),
  format('se declaró INSERT=%s UPDATE=%s y el rol tiene INSERT=%s UPDATE=%s', c.en_alta, c.en_guardado,
         has_column_privilege('vt_app_runtime', 'public.need', c.columna, 'INSERT'),
         has_column_privilege('vt_app_runtime', 'public.need', c.columna, 'UPDATE'))) AS resultado
  FROM clasificacion c ORDER BY c.columna;

SELECT pg_temp.veredicto(
  has_table_privilege('vt_app_runtime', 'public.need', 'SELECT')
  AND NOT has_table_privilege('vt_app_runtime', 'public.need', 'INSERT')
  AND NOT has_table_privilege('vt_app_runtime', 'public.need', 'UPDATE')
  AND NOT has_table_privilege('vt_app_runtime', 'public.need', 'DELETE')
  AND NOT has_table_privilege('vt_app_runtime', 'public.need', 'TRUNCATE'),
  '336-P2', 'need: lee; no inserta ni actualiza la tabla entera; no borra ni vacía',
  'need: el rol de la aplicación tiene INSERT, UPDATE, DELETE o TRUNCATE de tabla, o perdió SELECT') AS resultado;
SELECT pg_temp.veredicto(
  has_table_privilege('vt_app_runtime', 'public.challenge', 'SELECT')
  AND has_table_privilege('vt_app_runtime', 'public.challenge', 'INSERT')
  AND has_table_privilege('vt_app_runtime', 'public.challenge', 'UPDATE')
  AND NOT has_table_privilege('vt_app_runtime', 'public.challenge', 'DELETE')
  AND NOT has_table_privilege('vt_app_runtime', 'public.challenge', 'TRUNCATE'),
  '336-P3', 'challenge: lee, crea y actualiza; no borra ni vacía (H1)',
  'challenge: el rol de la aplicación borra o vacía, o perdió lectura, alta o actualización') AS resultado;

-- Ningún rol miembro de vt_app_runtime (vt_app, y los que vengan) tiene por su
-- cuenta (por un GRANT directo) ni heredado (privilegio EFECTIVO) más de lo
-- declarado: un privilegio de más en el rol sale también aquí. Sólo se excluye
-- el propio propietario de las tablas; quien sea superusuario o miembro suyo
-- sale aquí (tiene todo) y además en 336-P6, que dice por qué.
SELECT pg_temp.veredicto(malos IS NULL, '336-P4', 'ningún rol miembro de vt_app_runtime escribe, propio o heredado, más de lo declarado',
  'roles miembro con privilegios de más: ' || malos) AS resultado
  FROM (
    WITH RECURSIVE miembros(oid) AS (
      SELECT r.oid FROM pg_roles r WHERE r.rolname = 'vt_app_runtime'
      UNION
      SELECT am.member FROM pg_auth_members am JOIN miembros m ON am.roleid = m.oid
    )
    SELECT string_agg(DISTINCT r.rolname, ', ') AS malos
      FROM miembros m JOIN pg_roles r ON r.oid = m.oid
     WHERE r.rolname <> 'vt_app_runtime'  -- el propio rol lo miden P1 a P3
       AND r.oid NOT IN (SELECT relowner FROM pg_class
                          WHERE oid IN ('public.need'::regclass, 'public.challenge'::regclass))
       AND (has_table_privilege(r.oid, 'public.need', 'DELETE')
            OR has_table_privilege(r.oid, 'public.need', 'TRUNCATE')
            OR has_table_privilege(r.oid, 'public.need', 'INSERT')
            OR has_table_privilege(r.oid, 'public.need', 'UPDATE')
            OR has_table_privilege(r.oid, 'public.challenge', 'DELETE')
            OR has_table_privilege(r.oid, 'public.challenge', 'TRUNCATE')
            OR EXISTS (SELECT 1 FROM clasificacion c
                        WHERE (has_column_privilege(r.oid, 'public.need', c.columna, 'INSERT') AND NOT c.en_alta)
                           OR (has_column_privilege(r.oid, 'public.need', c.columna, 'UPDATE') AND NOT c.en_guardado)))
  ) x;

-- A8 del CONTRA de la pieza 4: si el rol de login (vt_app) o cualquier otro
-- miembro de vt_app_runtime —o el propio rol— es superusuario, tiene BYPASSRLS
-- o es miembro (con o sin herencia) del PROPIETARIO de need o challenge, la
-- aplicación borra y reescribe por esa puerta: `pool.ts` sigue con la conexión
-- como el rol de login si falla el SET ROLE. Sólo se excluye el propietario.
SELECT pg_temp.veredicto(malos IS NULL, '336-P6',
  'ningún rol que es o actúa como vt_app_runtime es superusuario, tiene BYPASSRLS ni es miembro del propietario de need o challenge',
  'roles que son o actúan como vt_app_runtime con la puerta del propietario: ' || malos) AS resultado
  FROM (
    WITH RECURSIVE miembros(oid) AS (
      SELECT r.oid FROM pg_roles r WHERE r.rolname = 'vt_app_runtime'
      UNION
      SELECT am.member FROM pg_auth_members am JOIN miembros m ON am.roleid = m.oid
    ), duenos AS (
      SELECT relowner AS oid FROM pg_class WHERE oid IN ('public.need'::regclass, 'public.challenge'::regclass)
    )
    SELECT string_agg(DISTINCT r.rolname
             || CASE WHEN r.rolsuper THEN ' (superusuario)' ELSE '' END
             || CASE WHEN r.rolbypassrls THEN ' (BYPASSRLS)' ELSE '' END
             || CASE WHEN EXISTS (SELECT 1 FROM duenos d WHERE pg_has_role(r.oid, d.oid, 'MEMBER'))
                     THEN ' (miembro del propietario)' ELSE '' END, ', ') AS malos
      FROM miembros m JOIN pg_roles r ON r.oid = m.oid
     WHERE r.oid NOT IN (SELECT oid FROM duenos)
       AND (r.rolsuper OR r.rolbypassrls
            OR EXISTS (SELECT 1 FROM duenos d WHERE pg_has_role(r.oid, d.oid, 'MEMBER')))
  ) x;

SELECT pg_temp.veredicto(publicos IS NULL, '336-P5', 'PUBLIC no tiene ningún privilegio de escritura sobre need, sus columnas ni challenge',
  'PUBLIC tiene: ' || publicos) AS resultado
  FROM (SELECT string_agg(DISTINCT p.donde || ' ' || p.privilegio, ', ') AS publicos
          FROM (SELECT c.relname::text AS donde, e.privilege_type AS privilegio
                  FROM pg_class c, aclexplode(c.relacl) e
                 WHERE c.oid IN ('public.need'::regclass, 'public.challenge'::regclass)
                   AND e.grantee = 0 AND e.privilege_type IN ('INSERT', 'UPDATE', 'DELETE', 'TRUNCATE')
                UNION ALL
                SELECT 'need.' || a.attname, e.privilege_type
                  FROM pg_attribute a, aclexplode(a.attacl) e
                 WHERE a.attrelid = 'public.need'::regclass AND a.attnum > 0 AND NOT a.attisdropped
                   AND e.grantee = 0 AND e.privilege_type IN ('INSERT', 'UPDATE', 'DELETE', 'TRUNCATE')) p) x;

-- ===========================================================================
-- A · Lo que el API hace sigue entrando (como vt_app_runtime, con inquilino).
-- ===========================================================================
SET LOCAL ROLE vt_app_runtime;

\echo '336-A — el alta, el guardado, la conversión, la conciliación del territorio y el candado siguen entrando'
SELECT pg_temp.espera('336-A1', 'el alta del API (siete columnas, RETURNING *)',
  pg_temp.intento(:'ORG_A', ARRAY[
    format('INSERT INTO need (organization_id, created_by, title, description, original_text, territory, commune_cut) VALUES (%L, %L, %L, %L, %L, NULL, NULL) RETURNING *',
           :'ORG_A', :'IDE', 'Alta del API', 'Texto', 'Texto')]),
  'aceptado') AS resultado;
SELECT pg_temp.espera('336-A2', 'el alta con id fijo (las siembras de db/tests)',
  pg_temp.intento(:'ORG_A', ARRAY[
    format('INSERT INTO need (id, organization_id, created_by, title) VALUES (%L, %L, %L, %L)', :'NX', :'ORG_A', :'IDE', 'Con id fijo')]),
  'aceptado') AS resultado;
SELECT pg_temp.espera('336-A3', 'el guardado del API (título, descripción, territorio, comuna, versión y fecha; con precondición de versión)',
  pg_temp.intento(:'ORG_A', ARRAY[
    format('WITH n AS (UPDATE need SET title = %L, description = %L, commune_cut = NULL, territory = %L, version = version + 1, updated_at = now() WHERE id = %L AND version = 0 RETURNING *) SELECT * FROM n',
           'Guardada', 'Texto guardado', 'Chillán', :'N1')]),
  'aceptado') AS resultado;
SELECT pg_temp.espera('336-A4', 'SELECT … FOR UPDATE (el candado de la conversión)',
  pg_temp.intento(:'ORG_A', ARRAY[format('SELECT * FROM need WHERE id = %L FOR UPDATE', :'N1')]),
  'aceptado') AS resultado;
SELECT pg_temp.espera('336-A5', 'la conversión: crear el desafío y pasar la necesidad a converted',
  pg_temp.intento(:'ORG_A', ARRAY[
    format('INSERT INTO challenge (organization_id, need_id, created_by, title, objective, scope) VALUES (%L, %L, %L, %L, NULL, NULL) RETURNING *',
           :'ORG_A', :'N1', :'IDE', 'Desafío de la uno'),
    format('UPDATE need SET status = %L, updated_at = now() WHERE id = %L', 'converted', :'N1')]),
  'aceptado') AS resultado;
SELECT pg_temp.espera('336-A6', 'la conciliación del territorio (tools/conciliar-territorio.ts)',
  pg_temp.intento(:'ORG_A', ARRAY[
    format('UPDATE need SET commune_cut = (SELECT cut FROM comuna ORDER BY cut LIMIT 1), territory = %L WHERE id = %L AND commune_cut IS NULL RETURNING id',
           'Comuna conciliada', :'N2')]),
  'aceptado') AS resultado;
SELECT pg_temp.espera('336-A7', 'el guardado del desafío sigue entrando',
  pg_temp.intento(:'ORG_A', ARRAY[
    format('UPDATE challenge SET title = %L, version = version + 1, updated_at = now() WHERE id = %L', 'Desafío guardado', :'D1')]),
  'aceptado') AS resultado;

-- ===========================================================================
-- B · Una necesidad no NACE con lo que no se elige al nacer (N-5, I-26).
-- ===========================================================================
\echo '336-B — el alta con visibility, status, version, created_at o updated_at elegidos: 42501 por privilegio'
SELECT pg_temp.espera('336-B.' || b.col, 'nacer con ' || b.col || ' elegido',
  pg_temp.intento(:'ORG_A', ARRAY[
    format('INSERT INTO need (organization_id, created_by, title, %I) VALUES (%L, %L, %L, %s)', b.col, :'ORG_A', :'IDE', 'Elegida', b.valor)]),
  'rechazado-permiso') AS resultado
  FROM (VALUES ('visibility', '''public'''), ('status', '''converted'''), ('version', '7'),
               ('created_at', '''2020-01-01'''), ('updated_at', '''2020-01-01''')) AS b(col, valor)
 ORDER BY b.col;

-- ===========================================================================
-- C · El guardado no reescribe lo que no es suyo (I-22, I-26, VT-DAT-011).
-- ===========================================================================
\echo '336-C — reescribir original_text, created_by, created_at, id u organization_id: 42501 por privilegio'
SELECT pg_temp.espera('336-C.' || c.col, 'la dueña reescribe ' || c.col,
  pg_temp.intento(:'ORG_A', ARRAY[format('UPDATE need SET %I = %s WHERE id = %L', c.col, c.valor, :'N2')]),
  'rechazado-permiso') AS resultado
  FROM (VALUES ('original_text', '''Reescrito'''), ('created_by', 'created_by'),
               ('created_at', 'now()'), ('id', 'gen_random_uuid()'), ('organization_id', 'organization_id')) AS c(col, valor)
 ORDER BY c.col;
-- visibility sí tiene grant (0124, la admisión). A la dueña se lo niega el disparador (0127).
SELECT pg_temp.espera('336-C.visibility', 'la dueña reescribe visibility',
  pg_temp.intento(:'ORG_A', ARRAY[format('UPDATE need SET visibility = %L WHERE id = %L', 'public', :'N2')]),
  'rechazado-P0001-need_la_visibilidad_la_fija_quien_valida') AS resultado;
SELECT pg_temp.espera('336-C.junto-al-titulo', 'original_text junto al título, en la misma sentencia',
  pg_temp.intento(:'ORG_A', ARRAY[format('UPDATE need SET title = %L, original_text = %L WHERE id = %L', 'Nuevo', 'Reescrito', :'N2')]),
  'rechazado-permiso') AS resultado;
SELECT pg_temp.espera('336-C.on-conflict', 'la puerta trasera INSERT … ON CONFLICT DO UPDATE SET original_text, visibility',
  pg_temp.intento(:'ORG_A', ARRAY[
    format('INSERT INTO need (id, organization_id, created_by, title) VALUES (%L, %L, %L, %L) ON CONFLICT (id) DO UPDATE SET original_text = %L, visibility = %L',
           :'N2', :'ORG_A', :'IDE', 'Choca', 'Reescrito', 'public')]),
  'rechazado-permiso') AS resultado;

-- ===========================================================================
-- D · La aplicación no borra ni vacía (I-21; H1).
-- ===========================================================================
\echo '336-D — borrar o vaciar need y challenge: 42501 por privilegio'
SELECT pg_temp.espera('336-D1', 'borrar una necesidad SIN hijas (no la frena ninguna clave)',
  pg_temp.intento(:'ORG_A', ARRAY[format('DELETE FROM need WHERE id = %L', :'N2')]),
  'rechazado-permiso') AS resultado;
SELECT pg_temp.espera('336-D2', 'borrar un desafío propio',
  pg_temp.intento(:'ORG_A', ARRAY[format('DELETE FROM challenge WHERE id = %L', :'D1')]),
  'rechazado-permiso') AS resultado;
SELECT pg_temp.espera('336-D3', 'vaciar need', pg_temp.intento(:'ORG_A', ARRAY['TRUNCATE need CASCADE']),
  'rechazado-permiso') AS resultado;
SELECT pg_temp.espera('336-D4', 'vaciar challenge', pg_temp.intento(:'ORG_A', ARRAY['TRUNCATE challenge CASCADE']),
  'rechazado-permiso') AS resultado;

-- ===========================================================================
-- E · Lo que NO ata (limitación escrita, ADR-042): el propietario sí.
-- ===========================================================================
-- I-22: es privilegio, no disparador. El propietario, con inquilino, puede
-- rectificar el original y borrar a mano (I-21), sujeto a la RLS por FORCE.
RESET ROLE;
SET LOCAL ROLE vt_migrator;
\echo '336-E — el propietario, a mano: rectifica el original y borra (no hay disparador que lo impida)'
SELECT pg_temp.espera('336-E1', 'el propietario, con inquilino, rectifica original_text (I-22: privilegio, no disparador)',
  pg_temp.intento(:'ORG_A', ARRAY[format('UPDATE need SET original_text = %L WHERE id = %L', 'Rectificado', :'N2')]),
  'aceptado') AS resultado;
SELECT pg_temp.espera('336-E2', 'el propietario, con inquilino, borra una necesidad sin hijas (I-21: a mano y con recibo)',
  pg_temp.intento(:'ORG_A', ARRAY[format('DELETE FROM need WHERE id = %L', :'N2')]),
  'aceptado') AS resultado;
SELECT pg_temp.espera('336-E3', 'y sin inquilino no ve nada que borrar (FORCE)',
  pg_temp.intento(NULL, ARRAY[format('DELETE FROM need WHERE id = %L', :'N2')]),
  'cero') AS resultado;
RESET ROLE;

\echo '336-F — tras todos los intentos, nada quedó dentro'
SELECT pg_temp.veredicto(
  (SELECT count(*) FROM need WHERE organization_id = :'ORG_A') = 3
  AND (SELECT count(*) FROM challenge WHERE organization_id = :'ORG_A') = 1
  AND (SELECT original_text FROM need WHERE id = :'N2') = 'Texto dos'
  AND (SELECT visibility FROM need WHERE id = :'N2') = 'private',
  '336-F', 'tres necesidades, un desafío, el original y la visibilidad intactos',
  'quedó algo de un intento: el arnés no deshizo lo que ejecutó') AS resultado;

ROLLBACK;
