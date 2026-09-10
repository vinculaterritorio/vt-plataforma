-- zz-local-roles.sql
-- Bootstrap local para compose: crea roles con separación de privilegios (ADR-043).
-- Se ejecuta después de migraciones (prefijo zz) en docker-entrypoint-initdb.d.
-- Usuarios: postgres (superuser, solo init), vt_migrator (DDL), vt_app_runtime (DML).

DO $$
BEGIN
  -- Crear rol vt_migrator: propietario de tablas, solo migraciones (sin SUPERUSER)
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'vt_migrator') THEN
    CREATE ROLE vt_migrator LOGIN NOINHERIT NOCREATEDB NOCREATEROLE;
  END IF;

  -- Crear rol vt_app_runtime: solo DML, no puede bypassear RLS
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'vt_app_runtime') THEN
    CREATE ROLE vt_app_runtime NOINHERIT NOBYPASSRLS NOCREATEDB NOCREATEROLE;
  END IF;

  -- Crear rol vt_app: login que hereda de vt_app_runtime
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'vt_app') THEN
    CREATE ROLE vt_app LOGIN NOBYPASSRLS;
  END IF;
END
$$;

-- Establecer contraseñas (solo para local dev)
ALTER ROLE vt_migrator WITH PASSWORD 'vt_password_dev';
ALTER ROLE vt_app WITH PASSWORD 'vt_password_dev';

-- Permisos: vt_app hereda permisos de vt_app_runtime
GRANT vt_app_runtime TO vt_app;

-- Conectar a la base de datos (sin crear tablas ni esquemas)
GRANT CONNECT ON DATABASE vt_dev TO vt_migrator;
GRANT CONNECT ON DATABASE vt_dev TO vt_app;

-- vt_migrator: puede crear esquemas (para migraciones)
GRANT CREATE ON DATABASE vt_dev TO vt_migrator;

-- vt_app_runtime: permisos de lectura/escritura (otorgados en migraciones via GRANT DEFAULT PRIVILEGES)
-- Estos son específicos por tabla en db/migrations/0003_roles_rls.sql
