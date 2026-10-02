-- consultas.sql — evidencia repetible del veredicto del modelo de datos real (#298).
--
-- SÓLO LECTURA: catálogo de PostgreSQL y SELECT. Ni DDL ni DML. La sesión se abre
-- con default_transaction_read_only=on, así que una sentencia de escritura falla.
--
-- Cómo se corre (base LOCAL `vt` del contenedor vt_postgres, 127.0.0.1:55432):
--
--   docker exec -i -e PGOPTIONS=-cdefault_transaction_read_only=on vt_postgres \
--     psql -U postgres -d vt -At -F'|' -P pager=off -v ON_ERROR_STOP=1 \
--     < docs/datos/MODELO_REAL_2026-10-02/consultas.sql \
--     > docs/datos/MODELO_REAL_2026-10-02/consultas.salida.txt
--
-- La base de producción se llama igual (`vt`). Q01 imprime dónde se está: si
-- `inet_server_addr()` no es vacío (socket local del contenedor) hay que parar.
-- Se consulta como `postgres` (superusuario): los recuentos NO pasan por RLS, que
-- es lo que se quiere al contar filas de todos los inquilinos.

\echo ## Q01 dónde estoy (base | sólo lectura | dirección del servidor | versión | hora de Santiago)
select current_database(), current_setting('transaction_read_only'), coalesce(host(inet_server_addr()), 'socket local'), current_setting('server_version'), to_char(now() at time zone 'America/Santiago', 'YYYY-MM-DD HH24:MI');

\echo ## Q02 denominadores del esquema public
select 'tablas', count(*) from pg_class where relnamespace = 'public'::regnamespace and relkind in ('r', 'p')
union all select 'vistas', count(*) from pg_class where relnamespace = 'public'::regnamespace and relkind in ('v', 'm')
union all select 'columnas', count(*) from pg_attribute a join pg_class c on c.oid = a.attrelid where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and a.attnum > 0 and not a.attisdropped
union all select 'claves foráneas', count(*) from pg_constraint where contype = 'f' and connamespace = 'public'::regnamespace
union all select 'claves foráneas compuestas', count(*) from pg_constraint where contype = 'f' and connamespace = 'public'::regnamespace and array_length(conkey, 1) > 1
union all select 'CHECK', count(*) from pg_constraint where contype = 'c' and connamespace = 'public'::regnamespace
union all select 'tablas con RLS', count(*) from pg_class where relnamespace = 'public'::regnamespace and relkind in ('r', 'p') and relrowsecurity
union all select 'tablas con FORCE RLS', count(*) from pg_class where relnamespace = 'public'::regnamespace and relkind in ('r', 'p') and relforcerowsecurity
union all select 'políticas', count(*) from pg_policies where schemaname = 'public'
union all select 'triggers', count(*) from pg_trigger t join pg_class c on c.oid = t.tgrelid where c.relnamespace = 'public'::regnamespace and not t.tgisinternal
union all select 'esquemas con tablas fuera de public', count(distinct n.nspname) from pg_class c join pg_namespace n on n.oid = c.relnamespace where c.relkind in ('r', 'p', 'v', 'm') and n.nspname not in ('public', 'pg_catalog', 'information_schema', 'pg_toast')
union all select 'recibos en schema_migration', count(*) from schema_migration;

\echo ## Q03 inventario por tabla (tabla | columnas | PK | RLS | FORCE | políticas | organization_id | FK salientes | FK entrantes | filas exactas)
select c.relname,
  (select count(*) from pg_attribute a where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped),
  coalesce((select string_agg(a.attname, ',' order by array_position(con.conkey, a.attnum)) from pg_constraint con join pg_attribute a on a.attrelid = con.conrelid and a.attnum = any (con.conkey) where con.conrelid = c.oid and con.contype = 'p'), 'SIN PK'),
  c.relrowsecurity, c.relforcerowsecurity,
  (select count(*) from pg_policy p where p.polrelid = c.oid),
  exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'organization_id' and not a.attisdropped),
  (select count(*) from pg_constraint f where f.conrelid = c.oid and f.contype = 'f'),
  (select count(*) from pg_constraint f where f.confrelid = c.oid and f.contype = 'f'),
  (xpath('/row/n/text()', query_to_xml(format('select count(*) as n from public.%I', c.relname), false, true, '')))[1]::text::bigint
from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') order by 1;

\echo ## Q04 vistas (vista | opciones | filas)
select c.relname, coalesce(array_to_string(c.reloptions, ','), 'sin security_invoker'),
  (xpath('/row/n/text()', query_to_xml(format('select count(*) as n from public.%I', c.relname), false, true, '')))[1]::text::bigint
from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('v', 'm') order by 1;

\echo ## Q05 políticas RLS (tabla | política | orden | USING | WITH CHECK)
select tablename, policyname, cmd, coalesce(qual, '-'), coalesce(with_check, '-') from pg_policies where schemaname = 'public' order by 1, 2;

\echo ## Q06 tablas SIN RLS (tabla | tiene organization_id | privilegios de vt_app_runtime)
select c.relname, exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'organization_id' and not a.attisdropped),
  coalesce((select string_agg(privilege_type, ',' order by privilege_type) from information_schema.role_table_grants g where g.table_schema = 'public' and g.table_name = c.relname and g.grantee = 'vt_app_runtime'), 'ninguno')
from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and not c.relrowsecurity order by 1;

\echo ## Q07 de la necesidad hacia afuera: distancia en saltos de FK desde need (saltos | tablas | lista)
with recursive aristas as (
  select distinct conrelid a, confrelid b from pg_constraint where contype = 'f' and connamespace = 'public'::regnamespace and conrelid <> confrelid
  union select distinct confrelid, conrelid from pg_constraint where contype = 'f' and connamespace = 'public'::regnamespace and conrelid <> confrelid
), camino(t, d) as (
  select 'public.need'::regclass::oid, 0
  union
  select a.b, c.d + 1 from camino c join aristas a on a.a = c.t where c.d < 8
), minimo as (select t, min(d) d from camino group by t)
select d, count(*), string_agg(t::regclass::text, ', ' order by t::regclass::text) from minimo group by d order by d;

\echo ## Q08 tablas que NO se alcanzan desde need por ninguna cadena de FK
with recursive aristas as (
  select distinct conrelid a, confrelid b from pg_constraint where contype = 'f' and connamespace = 'public'::regnamespace
  union select distinct confrelid, conrelid from pg_constraint where contype = 'f' and connamespace = 'public'::regnamespace
), camino(t) as (
  select 'public.need'::regclass::oid union select a.b from camino c join aristas a on a.a = c.t
)
select c.relname from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and c.oid not in (select t from camino) order by 1;

\echo ## Q09 FK que tocan need (hija | restricción | definición | hija NOT NULL | hija única)
select f.conrelid::regclass, f.conname, pg_get_constraintdef(f.oid),
  (select bool_and(a.attnotnull) from pg_attribute a where a.attrelid = f.conrelid and a.attnum = any (f.conkey)),
  exists (select 1 from pg_index i where i.indrelid = f.conrelid and i.indisunique and i.indpred is null and i.indkey::int2[] <@ f.conkey and i.indkey::int2[] @> f.conkey)
from pg_constraint f where f.contype = 'f' and (f.confrelid = 'public.need'::regclass or f.conrelid = 'public.need'::regclass) order by 1, 2;

\echo ## Q10 need: filas por estado y visibilidad
select status, visibility, count(*) from need group by 1, 2 order by 1, 2;

\echo ## Q11 need: territorio (total | con CUT | texto sin CUT | sin territorio | CUT cuyo texto no es el nombre oficial)
select count(*), count(*) filter (where commune_cut is not null),
  count(*) filter (where commune_cut is null and nullif(btrim(territory), '') is not null),
  count(*) filter (where commune_cut is null and nullif(btrim(territory), '') is null),
  count(*) filter (where commune_cut is not null and territory is distinct from (select nombre from comuna where cut = need.commune_cut))
from need;

\echo ## Q12 need: valores de territory sin CUT, agrupados como los agruparía un indicador (valor | filas | coincide con una comuna oficial | coincide con una región)
select territory, count(*),
  exists (select 1 from comuna c where lower(c.nombre) = lower(btrim(need.territory))),
  exists (select 1 from region r where lower(btrim(need.territory)) in (lower(r.nombre), lower(r.nombre_corto)))
from need where commune_cut is null and nullif(btrim(territory), '') is not null group by territory order by 2 desc, 1 limit 40;

\echo ## Q13 need: valores de territory distintos sin CUT (distintos exactos | distintos sin mayúsculas ni espacios)
select count(distinct territory), count(distinct lower(btrim(territory))) from need where commune_cut is null and nullif(btrim(territory), '') is not null;

\echo ## Q14 catálogo territorial (regiones | comunas | comunas sin región válida)
select (select count(*) from region), (select count(*) from comuna), (select count(*) from comuna c where not exists (select 1 from region r where r.codigo = c.region_codigo));

\echo ## Q15 organization: territorio (total | con comuna_cut | con region en texto | region en texto que no es un nombre del catálogo | con cobertura declarada | con ecosystem_id)
select count(*), count(comuna_cut), count(nullif(btrim(region), '')),
  count(*) filter (where nullif(btrim(region), '') is not null and not exists (select 1 from region r where lower(btrim(organization.region)) in (lower(r.nombre), lower(r.nombre_corto)))),
  (select count(distinct organization_id) from organization_cobertura), count(ecosystem_id)
from organization;

\echo ## Q16 need -> challenge: cardinalidad real (necesidades con N desafíos)
select n, count(*) from (select need_id, count(*) n from challenge where need_id is not null group by 1) x group by 1 order by 1;

\echo ## Q17 need -> challenge: coherencia que el esquema no obliga (convertidas sin desafío | desafío sobre necesidad no convertida | desafíos sin necesidad | desafío y necesidad de organizaciones distintas)
select (select count(*) from need n where n.status = 'converted' and not exists (select 1 from challenge c where c.need_id = n.id)),
  (select count(*) from challenge c join need n on n.id = c.need_id where n.status <> 'converted'),
  (select count(*) from challenge where need_id is null),
  (select count(*) from challenge c join need n on n.id = c.need_id where n.organization_id <> c.organization_id);

\echo ## Q18 FK simples entre dos tablas con organization_id: nada en el esquema obliga a que hija y madre sean del mismo inquilino (hija | columna | madre | filas con FK | filas donde difiere la organización)
select f.conrelid::regclass, a.attname, f.confrelid::regclass,
  (xpath('/row/n/text()', query_to_xml(format('select count(*) as n from %s h where h.%I is not null', f.conrelid::regclass, a.attname), false, true, '')))[1]::text::bigint,
  (xpath('/row/n/text()', query_to_xml(format('select count(*) as n from %s h join %s m on m.%I = h.%I where m.organization_id <> h.organization_id', f.conrelid::regclass, f.confrelid::regclass, ma.attname, a.attname), false, true, '')))[1]::text::bigint
from pg_constraint f
join pg_attribute a on a.attrelid = f.conrelid and a.attnum = f.conkey[1]
join pg_attribute ma on ma.attrelid = f.confrelid and ma.attnum = f.confkey[1]
where f.contype = 'f' and f.connamespace = 'public'::regnamespace and array_length(f.conkey, 1) = 1
  and f.confrelid <> 'public.organization'::regclass
  and exists (select 1 from pg_attribute x where x.attrelid = f.conrelid and x.attname = 'organization_id' and not x.attisdropped)
  and exists (select 1 from pg_attribute x where x.attrelid = f.confrelid and x.attname = 'organization_id' and not x.attisdropped)
order by 1, 2;

\echo ## Q19 FK compuestas (las que sí atan la hija al inquilino o a un estado de la madre)
select conrelid::regclass, conname, pg_get_constraintdef(oid) from pg_constraint where contype = 'f' and connamespace = 'public'::regnamespace and array_length(conkey, 1) > 1 order by 1, 2;

\echo ## Q20 referencias polimórficas: pares *_type/*_id sin FK (tabla | columna de tipo | columna de id | valores que admite el CHECK)
select c.relname, t.attname, i.attname,
  coalesce((select string_agg(pg_get_constraintdef(k.oid), ' ; ') from pg_constraint k where k.conrelid = c.oid and k.contype = 'c' and pg_get_constraintdef(k.oid) like '%' || t.attname || '%'), 'SIN CHECK')
from pg_class c
join pg_attribute t on t.attrelid = c.oid and t.attname like '%\_type' and not t.attisdropped
join pg_attribute i on i.attrelid = c.oid and i.attname = regexp_replace(t.attname, '_type$', '_id') and not i.attisdropped
where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')
  and not exists (select 1 from pg_constraint f where f.conrelid = c.oid and f.contype = 'f' and i.attnum = any (f.conkey))
order by 1, 2;

\echo ## Q21 referencias polimórficas: filas cuyo sujeto ya no existe (tabla | tipo | filas | huérfanas)
select 'field_origin', subject_type, count(*), count(*) filter (where (subject_type = 'need' and not exists (select 1 from need n where n.id = subject_id)) or (subject_type = 'challenge' and not exists (select 1 from challenge c where c.id = subject_id))) from field_origin group by 2
union all
select 'file_asset', coalesce(subject_type, 'need (need_id)'), count(*), count(*) filter (where
  (subject_type = 'meeting' and not exists (select 1 from meeting x where x.id = subject_id)) or
  (subject_type = 'project' and not exists (select 1 from project x where x.id = subject_id)) or
  (subject_type = 'challenge' and not exists (select 1 from challenge x where x.id = subject_id)) or
  (subject_type = 'agreement' and not exists (select 1 from agreement x where x.id = subject_id)) or
  (subject_type = 'funding_application_item' and not exists (select 1 from funding_application_item x where x.id = subject_id))) from file_asset group by 2
union all
select 'ai_interaction', subject_type, count(*), count(*) filter (where subject_type = 'need' and subject_id is not null and not exists (select 1 from need n where n.id = subject_id)) from ai_interaction group by 2
union all
select 'audit_event', coalesce(subject_type, '(nulo)'), count(*), count(*) filter (where subject_type = 'need' and subject_id is not null and not exists (select 1 from need n where n.id = subject_id)) from audit_event group by 2
order by 1, 3 desc;

\echo ## Q22 columnas uuid o código que parecen referencia y no tienen FK (tabla | columna | tipo)
select c.relname, a.attname, format_type(a.atttypid, a.atttypmod)
from pg_attribute a join pg_class c on c.oid = a.attrelid
where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and a.attnum > 0 and not a.attisdropped
  and (a.attname ~ '(_id|_by|_cut|_codigo|_code|_identity)$') and a.attname <> 'id'
  and not exists (select 1 from pg_constraint f where f.conrelid = c.oid and f.contype = 'f' and a.attnum = any (f.conkey))
  and not exists (select 1 from pg_constraint p where p.conrelid = c.oid and p.contype = 'p' and p.conkey = array[a.attnum])
order by 1, 2;

\echo ## Q23 tablas sin clave primaria
select c.relname from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and not exists (select 1 from pg_constraint p where p.conrelid = c.oid and p.contype = 'p') order by 1;

\echo ## Q24 FK sin índice que empiece por sus columnas (hija | restricción | columnas)
select f.conrelid::regclass, f.conname, (select string_agg(a.attname, ',' order by array_position(f.conkey, a.attnum)) from pg_attribute a where a.attrelid = f.conrelid and a.attnum = any (f.conkey))
from pg_constraint f where f.contype = 'f' and f.connamespace = 'public'::regnamespace
  and not exists (select 1 from pg_index i where i.indrelid = f.conrelid and i.indpred is null and (i.indkey::int2[])[0:array_length(f.conkey, 1) - 1] @> f.conkey)
order by 1, 2;

\echo ## Q25 acción al borrar la madre (acción | FK)
select case confdeltype when 'a' then 'NO ACTION' when 'r' then 'RESTRICT' when 'c' then 'CASCADE' when 'n' then 'SET NULL' when 'd' then 'SET DEFAULT' end, count(*) from pg_constraint where contype = 'f' and connamespace = 'public'::regnamespace group by 1 order by 2 desc;

\echo ## Q26 CHECK repetidos sobre la misma columna con la misma lista (tabla | restricciones | definición)
select conrelid::regclass, string_agg(conname, ', ' order by conname), pg_get_constraintdef(min(oid)) from pg_constraint where contype = 'c' and connamespace = 'public'::regnamespace group by conrelid, conkey, regexp_replace(pg_get_constraintdef(oid), '\s+', ' ', 'g') having count(*) > 1 order by 1;

\echo ## Q27 dos CHECK distintos sobre exactamente las mismas columnas (tabla | columna | restricciones)
select k.conrelid::regclass, (select string_agg(a.attname, ',') from pg_attribute a where a.attrelid = k.conrelid and a.attnum = any (k.conkey)), string_agg(k.conname, ', ' order by k.conname)
from pg_constraint k where k.contype = 'c' and k.connamespace = 'public'::regnamespace and array_length(k.conkey, 1) = 1 and pg_get_constraintdef(k.oid) like '%ANY (ARRAY%'
group by k.conrelid, k.conkey having count(*) > 1 order by 1;

\echo ## Q28 columnas de estado o tipo en texto SIN CHECK que las acote (tabla | columna)
select c.relname, a.attname from pg_attribute a join pg_class c on c.oid = a.attrelid
where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and a.attnum > 0 and not a.attisdropped
  and a.atttypid = 'text'::regtype and a.attname in ('status', 'kind', 'type', 'role', 'origin', 'outcome', 'provider', 'purpose', 'scope_type', 'effect', 'visibility', 'event_type', 'subject_type', 'priority', 'severity', 'modality', 'estado', 'tipo')
  and not exists (select 1 from pg_constraint k where k.conrelid = c.oid and k.contype = 'c' and a.attnum = any (k.conkey))
order by 1, 2;

\echo ## Q29 tablas con updated_at (tabla | tiene columna version | algún trigger propio)
select c.relname, exists (select 1 from pg_attribute v where v.attrelid = c.oid and v.attname = 'version' and not v.attisdropped),
  exists (select 1 from pg_trigger t where t.tgrelid = c.oid and not t.tgisinternal)
from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attname = 'updated_at' and not a.attisdropped
where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') order by 1;

\echo ## Q30 sesiones: las dos tablas (tabla | filas)
select 'session', count(*) from session union all select 'vt_session', count(*) from vt_session;

\echo ## Q31 auditoría de la necesidad (tipo de evento | filas) para sujetos need
select event_type, count(*) from audit_event where subject_type = 'need' group by 1 order by 2 desc;

\echo ## Q32 organizaciones y necesidades por organización (organizaciones | con necesidades | máximo de necesidades en una)
select (select count(*) from organization), (select count(distinct organization_id) from need), (select coalesce(max(n), 0) from (select count(*) n from need group by organization_id) x);

\echo ## Q33 migraciones: recibos que no tienen fichero no se pueden ver desde SQL; se listan los recibos (total | primero | último)
select count(*), min(nombre), max(nombre) from schema_migration;

\echo ## Q34 privilegios de vt_app_runtime sobre audit_event (append-only)
select coalesce(string_agg(privilege_type, ',' order by privilege_type), 'ninguno') from information_schema.role_table_grants where table_schema = 'public' and table_name = 'audit_event' and grantee = 'vt_app_runtime';

\echo ## Q35 matching: de qué cuelga un candidato (candidatos | desafíos distintos | capacidades distintas | candidato y capacidad de la misma organización)
select count(*), count(distinct challenge_id), count(distinct capability_id), count(*) filter (where exists (select 1 from capability c where c.id = match_candidate.capability_id and c.organization_id = match_candidate.organization_id)) from match_candidate;

\echo ## Q36 necesidades cuyo ciclo no se puede reconstruir desde la bitácora (necesidades | sin evento NeedCreated | convertidas sin evento NeedConverted)
select count(*),
  count(*) filter (where not exists (select 1 from audit_event a where a.subject_type = 'need' and a.subject_id = need.id and a.event_type = 'NeedCreated')),
  count(*) filter (where status = 'converted' and not exists (select 1 from audit_event a where a.subject_type = 'need' and a.subject_id = need.id and a.event_type = 'NeedConverted'))
from need;

\echo ## Q37 nombres de comuna repetidos en el catálogo (el snapshot agrupa por nombre, no por CUT)
select count(*) from (select nombre from comuna group by nombre having count(*) > 1) x;

\echo ## Q38 catálogos de los que depende clasificar y medir (tabla | filas)
select 'capability_taxonomy', count(*) from capability_taxonomy union all select 'unit', count(*) from unit union all select 'indicator_definition', count(*) from indicator_definition union all select 'indicator_measurement', count(*) from indicator_measurement union all select 'ai_agent', count(*) from ai_agent order by 1;

\echo ## Q39 tablas vacías en esta base (vacías | total)
select count(*) filter (where n = 0), count(*) from (select (xpath('/row/n/text()', query_to_xml(format('select count(*) as n from public.%I', relname), false, true, '')))[1]::text::bigint n from pg_class where relnamespace = 'public'::regnamespace and relkind in ('r', 'p')) x;
