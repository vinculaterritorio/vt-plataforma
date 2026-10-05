-- SOLO LECTURA. Correr como SUPERUSUARIO (o rol con BYPASSRLS): con vt_migrator da 0 en todo (RLS forzada).
-- Cuenta, clave foránea por clave foránea, las filas que la violan (MATCH SIMPLE: sólo si todas las columnas son no nulas).
\set ON_ERROR_STOP 1
BEGIN READ ONLY;
SET LOCAL row_security = off;  -- un rol sujeto a RLS recibe ERROR en vez de ceros
SELECT current_database() AS base, current_user AS rol, inet_server_addr() AS host, inet_server_port() AS puerto,
       (SELECT rolsuper OR rolbypassrls FROM pg_roles WHERE rolname = current_user) AS ve_todo;
SELECT format(
  'SELECT %L AS tabla, %L AS clave, %L AS rls_forzada, %L AS validada, count(*) AS filas, count(*) FILTER (WHERE %s AND NOT EXISTS (SELECT 1 FROM %s pk WHERE %s)) AS violan FROM %s fk',
  k.conrelid::regclass, k.conname, c.relforcerowsecurity, k.convalidated,
  (SELECT string_agg(format('fk.%I IS NOT NULL', a.attname), ' AND ' ORDER BY x.o)
     FROM unnest(k.conkey) WITH ORDINALITY x(n,o) JOIN pg_attribute a ON a.attrelid = k.conrelid AND a.attnum = x.n),
  k.confrelid::regclass,
  (SELECT string_agg(format('pk.%I = fk.%I', pa.attname, fa.attname), ' AND ' ORDER BY x.o)
     FROM unnest(k.conkey, k.confkey) WITH ORDINALITY x(fn,pn,o)
     JOIN pg_attribute fa ON fa.attrelid = k.conrelid  AND fa.attnum = x.fn
     JOIN pg_attribute pa ON pa.attrelid = k.confrelid AND pa.attnum = x.pn),
  k.conrelid::regclass)
FROM pg_constraint k JOIN pg_class c ON c.oid = k.conrelid
WHERE k.contype = 'f' AND c.relnamespace = 'public'::regnamespace
ORDER BY c.relforcerowsecurity DESC, 1
\gexec
ROLLBACK;
