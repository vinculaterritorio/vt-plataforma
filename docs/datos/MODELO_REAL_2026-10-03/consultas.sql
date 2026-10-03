-- Modelo de datos REAL, de la necesidad hacia afuera (#298).
--
-- Sólo lectura: ninguna consulta escribe. Se corren contra una base construida
-- desde cero con db/migrations (ver LEEME al final de RECIBO.md), no contra `vt`
-- ni contra producción:
--
--   docker exec -i vt_postgres psql -U postgres -d vt_modelo_298 -X -f - \
--     < docs/datos/MODELO_REAL_2026-10-03/consultas.sql
--
-- Cada bloque imprime su etiqueta (Q01…Q16) para que BRECHAS.md pueda citarlo.
-- Todo filtra por el esquema `public` Y ADEMÁS Q01 enumera los esquemas que no
-- son del sistema: si aparece otro, el resto de este archivo dejó de medir la
-- base entera (LEARN-048).

\pset pager off
\pset footer off

\echo '== Q01 denominadores'
SELECT 'esquemas no del sistema' AS medida, string_agg(nspname, ', ' ORDER BY nspname) AS valor
  FROM pg_namespace WHERE nspname !~ '^pg_' AND nspname <> 'information_schema'
UNION ALL SELECT 'tablas', count(*)::text FROM pg_class WHERE relkind = 'r' AND relnamespace = 'public'::regnamespace
UNION ALL SELECT 'vistas', count(*)::text FROM pg_class WHERE relkind = 'v' AND relnamespace = 'public'::regnamespace
UNION ALL SELECT 'vistas materializadas', count(*)::text FROM pg_class WHERE relkind = 'm' AND relnamespace = 'public'::regnamespace
UNION ALL SELECT 'columnas (de tablas)', count(*)::text FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid
           WHERE c.relkind = 'r' AND c.relnamespace = 'public'::regnamespace AND a.attnum > 0 AND NOT a.attisdropped
UNION ALL SELECT 'claves foráneas', count(*)::text FROM pg_constraint WHERE contype = 'f' AND connamespace = 'public'::regnamespace
UNION ALL SELECT 'CHECK', count(*)::text FROM pg_constraint WHERE contype = 'c' AND connamespace = 'public'::regnamespace
UNION ALL SELECT 'índices', count(*)::text FROM pg_indexes WHERE schemaname = 'public'
UNION ALL SELECT 'triggers', count(*)::text FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
           WHERE NOT t.tgisinternal AND c.relnamespace = 'public'::regnamespace
UNION ALL SELECT 'tablas con RLS', count(*)::text FROM pg_class WHERE relkind = 'r' AND relnamespace = 'public'::regnamespace AND relrowsecurity
UNION ALL SELECT 'tablas con RLS y FORCE', count(*)::text FROM pg_class WHERE relkind = 'r' AND relnamespace = 'public'::regnamespace AND relforcerowsecurity
UNION ALL SELECT 'políticas', count(*)::text FROM pg_policies WHERE schemaname = 'public';

\echo '== Q02 need: columnas'
SELECT a.attnum AS n, a.attname AS columna, format_type(a.atttypid, a.atttypmod) AS tipo,
       CASE WHEN a.attnotnull THEN 'NOT NULL' ELSE 'nulable' END AS nulabilidad,
       coalesce(pg_get_expr(d.adbin, d.adrelid), '') AS por_defecto,
       CASE WHEN a.attgenerated <> '' THEN 'generada' ELSE '' END AS generada
  FROM pg_attribute a LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
 WHERE a.attrelid = 'public.need'::regclass AND a.attnum > 0 AND NOT a.attisdropped
 ORDER BY a.attnum;

\echo '== Q03 need: restricciones'
SELECT conname, contype AS tipo, pg_get_constraintdef(oid) AS definicion
  FROM pg_constraint WHERE conrelid = 'public.need'::regclass ORDER BY contype, conname;

\echo '== Q04 need: índices'
SELECT indexname, indexdef FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'need' ORDER BY 1;

\echo '== Q05 need: triggers, políticas y privilegios del runtime'
SELECT 'trigger' AS clase, t.tgname AS nombre, pg_get_triggerdef(t.oid) AS definicion
  FROM pg_trigger t WHERE t.tgrelid = 'public.need'::regclass AND NOT t.tgisinternal
UNION ALL
SELECT 'política', policyname, cmd || ' USING (' || coalesce(qual, '—') || ') CHECK (' || coalesce(with_check, '—') || ')'
  FROM pg_policies WHERE schemaname = 'public' AND tablename = 'need'
UNION ALL
SELECT 'privilegio', grantee, string_agg(privilege_type, ', ' ORDER BY privilege_type)
  FROM information_schema.role_table_grants
 WHERE table_schema = 'public' AND table_name = 'need' AND grantee = 'vt_app_runtime' GROUP BY grantee;

\echo '== Q06 aristas: toda clave foránea que sale de need o llega a need'
SELECT CASE WHEN c.conrelid = 'public.need'::regclass THEN 'sale' ELSE 'llega' END AS sentido,
       c.conrelid::regclass AS desde, c.confrelid::regclass AS hacia, c.conname,
       pg_get_constraintdef(c.oid) AS definicion,
       (SELECT bool_or(NOT a.attnotnull) FROM pg_attribute a
         WHERE a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)) AS nulable
  FROM pg_constraint c
 WHERE c.contype = 'f' AND ('public.need'::regclass IN (c.conrelid, c.confrelid))
 ORDER BY 1, 2, 4;

\echo '== Q07 recorrido: distancia de cada tabla a need por claves foráneas (sin dirección)'
WITH RECURSIVE arista AS (
  SELECT DISTINCT conrelid AS a, confrelid AS b FROM pg_constraint
   WHERE contype = 'f' AND connamespace = 'public'::regnamespace AND conrelid <> confrelid
), par AS (SELECT a, b FROM arista UNION SELECT b, a FROM arista),
camino AS (
  SELECT 'public.need'::regclass::oid AS t, 0 AS d
  UNION
  SELECT p.b, c.d + 1 FROM camino c JOIN par p ON p.a = c.t WHERE c.d < 8
), dist AS (SELECT t, min(d) AS d FROM camino GROUP BY t)
SELECT coalesce(d.d::text, 'sin camino') AS distancia, count(*) AS tablas,
       string_agg(c.relname, ', ' ORDER BY c.relname) AS cuales
  FROM pg_class c LEFT JOIN dist d ON d.t = c.oid
 WHERE c.relkind = 'r' AND c.relnamespace = 'public'::regnamespace
 GROUP BY d.d ORDER BY d.d NULLS LAST;

\echo '== Q08 recorrido SIN pasar por organization, vt_identity ni person (cadena de negocio, no de tenencia)'
WITH RECURSIVE arista AS (
  SELECT DISTINCT conrelid AS a, confrelid AS b FROM pg_constraint
   WHERE contype = 'f' AND connamespace = 'public'::regnamespace AND conrelid <> confrelid
     AND confrelid NOT IN ('public.organization'::regclass, 'public.vt_identity'::regclass, 'public.person'::regclass)
     AND conrelid  NOT IN ('public.organization'::regclass, 'public.vt_identity'::regclass, 'public.person'::regclass)
), par AS (SELECT a, b FROM arista UNION SELECT b, a FROM arista),
camino AS (
  SELECT 'public.need'::regclass::oid AS t, 0 AS d
  UNION
  SELECT p.b, c.d + 1 FROM camino c JOIN par p ON p.a = c.t WHERE c.d < 12
), dist AS (SELECT t, min(d) AS d FROM camino GROUP BY t)
SELECT coalesce(d.d::text, 'sin camino') AS distancia, count(*) AS tablas,
       string_agg(c.relname, ', ' ORDER BY c.relname) AS cuales
  FROM pg_class c LEFT JOIN dist d ON d.t = c.oid
 WHERE c.relkind = 'r' AND c.relnamespace = 'public'::regnamespace
 GROUP BY d.d ORDER BY d.d NULLS LAST;

\echo '== Q09 referencias sin clave foránea: columnas uuid que nombran otra fila y no llevan FK'
SELECT c.relname AS tabla, a.attname AS columna, format_type(a.atttypid, a.atttypmod) AS tipo,
       CASE WHEN a.attnotnull THEN 'NOT NULL' ELSE 'nulable' END AS nulabilidad
  FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid
 WHERE c.relkind = 'r' AND c.relnamespace = 'public'::regnamespace
   AND a.attnum > 0 AND NOT a.attisdropped AND a.atttypid = 'uuid'::regtype
   AND a.attname <> 'id'
   AND NOT EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conrelid = c.oid AND k.contype = 'f' AND a.attnum = ANY (k.conkey))
   AND NOT EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conrelid = c.oid AND k.contype = 'p' AND k.conkey = ARRAY[a.attnum])
 ORDER BY 1, 2;

\echo '== Q10 referencias polimórficas: pares (tipo, id) que apuntan a «cualquier» tabla'
SELECT c.relname AS tabla,
       string_agg(a.attname, ', ' ORDER BY a.attnum) AS columnas,
       (SELECT string_agg(pg_get_constraintdef(k.oid), ' | ')
          FROM pg_constraint k WHERE k.conrelid = c.oid AND k.contype = 'c'
           AND pg_get_constraintdef(k.oid) ~ '(subject_type|entity_type|target_type|owner_type|object_type)') AS check_del_tipo
  FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid
 WHERE c.relkind = 'r' AND c.relnamespace = 'public'::regnamespace AND a.attnum > 0 AND NOT a.attisdropped
   AND a.attname ~ '^(subject|entity|target|owner|object)_(type|id)$'
 GROUP BY c.oid, c.relname ORDER BY 1;

\echo '== Q11 tenencia: tablas con organization_id, su RLS y si la FK a organization existe'
SELECT c.relname AS tabla, c.relrowsecurity AS rls, c.relforcerowsecurity AS force,
       (SELECT count(*) FROM pg_policies p WHERE p.schemaname = 'public' AND p.tablename = c.relname) AS politicas,
       EXISTS (SELECT 1 FROM pg_constraint k JOIN pg_attribute a ON a.attrelid = k.conrelid AND a.attnum = ANY (k.conkey)
                WHERE k.conrelid = c.oid AND k.contype = 'f' AND k.confrelid = 'public.organization'::regclass
                  AND a.attname = 'organization_id') AS fk_a_organization
  FROM pg_class c
 WHERE c.relkind = 'r' AND c.relnamespace = 'public'::regnamespace
   AND EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attname = 'organization_id' AND NOT a.attisdropped)
 ORDER BY c.relrowsecurity, c.relname;

\echo '== Q12 tenencia en la FK: hija y madre con organization_id, ¿la clave lleva el tenant?'
SELECT k.conrelid::regclass AS hija, k.confrelid::regclass AS madre, k.conname,
       CASE WHEN EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = k.conrelid AND a.attnum = ANY (k.conkey) AND a.attname = 'organization_id')
            THEN 'compuesta (el motor impone el tenant)' ELSE 'simple (lo impone sólo la RLS)' END AS forma
  FROM pg_constraint k
 WHERE k.contype = 'f' AND k.connamespace = 'public'::regnamespace
   AND k.confrelid <> 'public.organization'::regclass
   AND EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = k.conrelid  AND a.attname = 'organization_id' AND NOT a.attisdropped)
   AND EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = k.confrelid AND a.attname = 'organization_id' AND NOT a.attisdropped)
 ORDER BY 4, 1, 3;

\echo '== Q13 claves foráneas sin índice que empiece por sus columnas'
SELECT k.conrelid::regclass AS tabla, k.conname,
       (SELECT string_agg(a.attname, ', ' ORDER BY u.ord) FROM unnest(k.conkey) WITH ORDINALITY u(attnum, ord)
          JOIN pg_attribute a ON a.attrelid = k.conrelid AND a.attnum = u.attnum) AS columnas,
       k.confrelid::regclass AS hacia
  FROM pg_constraint k
 WHERE k.contype = 'f' AND k.connamespace = 'public'::regnamespace
   AND NOT EXISTS (
     SELECT 1 FROM pg_index i
      WHERE i.indrelid = k.conrelid AND i.indpred IS NULL
        AND (i.indkey::int2[])[0:cardinality(k.conkey) - 1] @> k.conkey
        AND k.conkey @> (i.indkey::int2[])[0:cardinality(k.conkey) - 1])
 ORDER BY 1, 2;

\echo '== Q14 concurrencia y fechas: version, updated_at y quién lo mantiene'
SELECT c.relname AS tabla,
       bool_or(a.attname = 'version')    AS tiene_version,
       bool_or(a.attname = 'updated_at') AS tiene_updated_at,
       (SELECT count(*) FROM pg_trigger t WHERE t.tgrelid = c.oid AND NOT t.tgisinternal) AS triggers
  FROM pg_class c JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
 WHERE c.relkind = 'r' AND c.relnamespace = 'public'::regnamespace
 GROUP BY c.oid, c.relname
HAVING bool_or(a.attname IN ('version', 'updated_at'))
 ORDER BY 1;

\echo '== Q15 higiene: tablas sin clave primaria, tablas sin ninguna FK, columnas de fecha sin zona'
SELECT 'sin clave primaria' AS hallazgo, c.relname AS objeto
  FROM pg_class c WHERE c.relkind = 'r' AND c.relnamespace = 'public'::regnamespace
   AND NOT EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conrelid = c.oid AND k.contype = 'p')
UNION ALL
SELECT 'sin ninguna FK (ni sale ni llega)', c.relname
  FROM pg_class c WHERE c.relkind = 'r' AND c.relnamespace = 'public'::regnamespace
   AND NOT EXISTS (SELECT 1 FROM pg_constraint k WHERE k.contype = 'f' AND c.oid IN (k.conrelid, k.confrelid))
UNION ALL
SELECT 'timestamp sin zona', c.relname || '.' || a.attname
  FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid
 WHERE c.relkind = 'r' AND c.relnamespace = 'public'::regnamespace AND a.attnum > 0 AND NOT a.attisdropped
   AND a.atttypid = 'timestamp'::regtype
 ORDER BY 1, 2;

\echo '== Q16 estados: los CHECK que fijan el ciclo de need, challenge y lo que cuelga de la necesidad'
SELECT k.conrelid::regclass AS tabla, k.conname, pg_get_constraintdef(k.oid) AS definicion
  FROM pg_constraint k
 WHERE k.contype = 'c' AND k.conrelid IN ('public.need'::regclass, 'public.challenge'::regclass,
       'public.ai_suggestion'::regclass, 'public.ai_interaction'::regclass, 'public.field_origin'::regclass,
       'public.file_asset'::regclass, 'public.audit_event'::regclass, 'public.organization'::regclass)
 ORDER BY 1, 2;
