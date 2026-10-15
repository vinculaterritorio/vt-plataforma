-- consulta-388-paso-0.sql — paso 0 de la 0113 (#388), SÓLO LECTURA, en producción, antes de pedir la orden.
--
-- Se corre como cualquier rol con lectura del catálogo, en la base `vt`
-- (no en `railway`: CLAUDE.md, trampa 1):
--   ssh vt-pg 'psql "${DATABASE_URL%/*}/vt" -v ON_ERROR_STOP=1 -f -' < docs/operaciones/consulta-388-paso-0.sql
--
-- La 0113 se aplica sólo si las cuatro respuestas son las esperadas. Si alguna
-- no lo es, no se aplica: se mide otra vez y se lleva al concilio.

BEGIN TRANSACTION READ ONLY;

\echo 'D388-1 — columnas de organization (esperado: abbreviation,busqueda,comuna_cut,created_at,description,ecosystem_id,email,id,kind,legal_name,region,updated_at,website)'
SELECT string_agg(a.attname, ',' ORDER BY a.attname) AS columnas
  FROM pg_attribute a
 WHERE a.attrelid = 'public.organization'::regclass AND a.attnum > 0 AND NOT a.attisdropped;

\echo 'D388-2 — RLS y disparadores de organization (esperado: rls=f; organization_tipo_no_cambia_con_historia y, si la 0112 ya está aplicada —va antes en la ventana—, organization_tipo_no_cambia_si_observa; ningún otro)'
SELECT c.relrowsecurity AS rls,
       (SELECT string_agg(t.tgname, ',' ORDER BY t.tgname) FROM pg_trigger t
         WHERE t.tgrelid = c.oid AND NOT t.tgisinternal) AS disparadores
  FROM pg_class c WHERE c.oid = 'public.organization'::regclass;

\echo 'D388-3 — CON QUÉ ROL ESCRIBE EL API (esperado, para el usuario del API de D388-6: miembro_de_runtime = t, superusuario = f y exento_por_propietario = f; la 0113 exime a quien sea MIEMBRO del propietario)'
-- Si el API escribiera como superusuario o como el propietario, la 0113 lo
-- eximiría (límite escrito) y no cerraría nada en producción.
SELECT r.rolname,
       r.rolsuper                                            AS superusuario,
       pg_has_role(r.rolname, 'vt_app_runtime', 'MEMBER')     AS miembro_de_runtime,
       pg_has_role(r.rolname, (SELECT relowner FROM pg_class WHERE oid = 'public.organization'::regclass), 'USAGE') AS exento_por_propietario
  FROM pg_roles r
 WHERE r.rolcanlogin
 ORDER BY r.rolname;
\echo '   (y el rol con el que conecta el API, del servicio vinculaterritorio-api: usuario de DATABASE_URL, sin imprimir la clave)'

\echo 'D388-4 — vt_alcance_de_plataforma() existe y no es SECURITY DEFINER (esperado: 1 fila, f)'
SELECT p.proname, p.prosecdef FROM pg_proc p WHERE p.oid = 'public.vt_alcance_de_plataforma()'::regprocedure;

\echo 'D388-5 — quién tiene UPDATE sobre organization, de tabla o de columna (esperado: vt_migrator y vt_app_runtime; cualquier otro queda SUJETO a la regla, no exento)'
SELECT grantee, privilege_type, 'tabla' AS nivel
  FROM information_schema.role_table_grants
 WHERE table_schema = 'public' AND table_name = 'organization' AND privilege_type = 'UPDATE'
UNION ALL
SELECT DISTINCT grantee, privilege_type, 'columna'
  FROM information_schema.column_privileges
 WHERE table_schema = 'public' AND table_name = 'organization' AND privilege_type = 'UPDATE'
 ORDER BY 1, 3;

\echo 'D388-6 — con qué usuario conecta de verdad el API a vt (esperado: el usuario de DATABASE_URL del servicio, miembro de vt_app_runtime según D388-3)'
SELECT DISTINCT usename, application_name FROM pg_stat_activity WHERE datname = 'vt' ORDER BY 1;

\echo 'D388-7 — parámetros concedidos (esperado: 0 filas; session_replication_role concedido apagaría los disparadores)'
SELECT * FROM pg_parameter_acl;

ROLLBACK;
