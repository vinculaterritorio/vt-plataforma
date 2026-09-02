-- zz-local-roles.sql
-- Bootstrap local para compose: crea rol de aplicación y membresía runtime.
-- Se ejecuta después de migraciones (prefijo zz) en docker-entrypoint-initdb.d.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'vt_app') THEN
    CREATE ROLE vt_app LOGIN NOBYPASSRLS;
  END IF;
END
$$;

ALTER ROLE vt_app WITH PASSWORD 'vt_password_dev';

GRANT vt_app_runtime TO vt_app;
GRANT CONNECT ON DATABASE vt_dev TO vt_app;
