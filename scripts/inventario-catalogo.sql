-- Estado FÍSICO actual del esquema public, en un solo JSON. Sólo lectura de catálogo.
-- Lo consume scripts/inventario-arquitectura.mjs.
with t as (
  select c.oid, c.relname, c.relrowsecurity rls, c.relforcerowsecurity force_rls,
    (select count(*) from pg_attribute a where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped) ncols,
    exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'organization_id' and not a.attisdropped) has_org,
    (select string_agg(a.attname, ',' order by array_position(con.conkey, a.attnum))
       from pg_constraint con join pg_attribute a on a.attrelid = con.conrelid and a.attnum = any (con.conkey)
      where con.conrelid = c.oid and con.contype = 'p') pk,
    (select count(*) from pg_index i where i.indrelid = c.oid) nidx
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind in ('r', 'p')
)
select json_build_object(
  'database', current_database(),
  'server_version', current_setting('server_version'),
  'tables', (select json_agg(json_build_object('name', relname, 'rls', rls, 'force', force_rls, 'columns', ncols,
                                               'has_org', has_org, 'pk', pk, 'indexes', nidx) order by relname) from t),
  'columns', (select json_agg(json_build_object('table', c.relname, 'column', a.attname,
                'type', format_type(a.atttypid, a.atttypmod), 'nullable', not a.attnotnull,
                'default', pg_get_expr(d.adbin, d.adrelid)) order by c.relname, a.attnum)
              from pg_attribute a join pg_class c on c.oid = a.attrelid join pg_namespace n on n.oid = c.relnamespace
              left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
              where n.nspname = 'public' and c.relkind in ('r', 'p') and a.attnum > 0 and not a.attisdropped),
  'constraints', (select json_agg(json_build_object('table', c.relname, 'name', con.conname, 'type', con.contype,
                    'def', pg_get_constraintdef(con.oid),
                    'cols', (select json_agg(a.attname order by k.ord) from unnest(con.conkey) with ordinality k(num, ord)
                               join pg_attribute a on a.attrelid = con.conrelid and a.attnum = k.num),
                    'ref_table', rc.relname, 'on_delete', con.confdeltype) order by c.relname, con.conname)
                  from pg_constraint con join pg_class c on c.oid = con.conrelid
                  join pg_namespace n on n.oid = c.relnamespace left join pg_class rc on rc.oid = con.confrelid
                  where n.nspname = 'public'),
  'unique_indexes', (select json_agg(json_build_object('table', c.relname, 'index', ic.relname,
                       'cols', (select json_agg(a.attname order by k.ord) from unnest(i.indkey::int2[]) with ordinality k(num, ord)
                                  join pg_attribute a on a.attrelid = i.indrelid and a.attnum = k.num),
                       'partial', i.indpred is not null,
                       'has_expr', i.indexprs is not null) order by c.relname, ic.relname)
                     from pg_index i join pg_class c on c.oid = i.indrelid join pg_class ic on ic.oid = i.indexrelid
                     join pg_namespace n on n.oid = c.relnamespace
                     where n.nspname = 'public' and i.indisunique),
  'policies', (select json_agg(json_build_object('table', tablename, 'name', policyname, 'cmd', cmd, 'roles', roles,
                 'permissive', permissive, 'using', qual, 'check', with_check) order by tablename, policyname)
               from pg_policies where schemaname = 'public'),
  'views', (select coalesce(json_agg(json_build_object('name', c.relname, 'options', c.reloptions) order by c.relname), '[]')
            from pg_class c join pg_namespace n on n.oid = c.relnamespace
            where n.nspname = 'public' and c.relkind in ('v', 'm')),
  'functions', (select coalesce(json_agg(json_build_object('name', p.proname, 'args', pg_get_function_identity_arguments(p.oid),
                  'secdef', p.prosecdef, 'volatility', p.provolatile, 'lang', l.lanname) order by p.proname), '[]')
                from pg_proc p join pg_namespace n on n.oid = p.pronamespace join pg_language l on l.oid = p.prolang
                where n.nspname = 'public'
                  and not exists (select 1 from pg_depend dep where dep.objid = p.oid and dep.deptype = 'e')),
  'triggers', (select coalesce(json_agg(json_build_object('table', c.relname, 'name', tg.tgname, 'function', p.proname)
                 order by c.relname, tg.tgname), '[]')
               from pg_trigger tg join pg_class c on c.oid = tg.tgrelid join pg_namespace n on n.oid = c.relnamespace
               join pg_proc p on p.oid = tg.tgfoid
               where n.nspname = 'public' and not tg.tgisinternal),
  'grants', (select json_agg(json_build_object('table', table_name, 'grantee', grantee, 'privileges', privs) order by table_name, grantee)
             from (select table_name, grantee, string_agg(privilege_type, ',' order by privilege_type) privs
                     from information_schema.role_table_grants
                    where table_schema = 'public' and grantee in ('vt_app_runtime', 'vt_app', 'PUBLIC')
                    group by 1, 2) g),
  'roles', (select json_agg(json_build_object('name', r.rolname, 'super', r.rolsuper, 'bypassrls', r.rolbypassrls,
              'login', r.rolcanlogin,
              'member_of', (select json_agg(b.rolname) from pg_auth_members m join pg_roles b on b.oid = m.roleid where m.member = r.oid))
              order by r.rolname)
            from pg_roles r where r.rolname not like 'pg\_%'),
  'migrations', (select json_agg(json_build_object('name', nombre, 'applied_at', aplicada_en) order by nombre) from schema_migration)
);
