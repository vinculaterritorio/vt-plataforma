-- zz-local-roles.sql
-- Bootstrap local para compose. Se ejecuta DESPUÉS de las migraciones (prefijo
-- zz) dentro de docker-entrypoint-initdb.d, y es el último archivo que corre.
--
-- ─── Por qué este archivo hace algo que parece contradictorio ───────────────
-- El compose arranca PostgreSQL con POSTGRES_USER: vt_migrator, y la imagen
-- oficial hace SUPERUSUARIO a ese usuario. Hace falta que lo sea durante el
-- arranque: es quien crea el esquema y quien tiene que poder crear
-- vt_app_runtime. Lo que no puede es SEGUIR siéndolo después.
--
-- ADR-043 lo dice dos veces: «se definen dos roles y ninguno es superusuario»,
-- y «todas las tablas con datos de tenant declaran FORCE ROW LEVEL SECURITY, de
-- modo que la política se aplique incluso a su propietario». Poner FORCE y
-- dejar superusuario al dueño es no poner nada: un superusuario evade RLS antes
-- de que la política llegue a consultarse.
--
-- No es teórico. Hasta el 05-09-2026 la base local tenía vt_migrator con
-- rolsuper=t y rolbypassrls=t, y TODA la suite del API preparaba y limpiaba sus
-- fixtures con esa conexión. Sobre una base construida como manda el ADR, ocho
-- archivos se pusieron en rojo —tres de ellos sólo en su afterAll, con todos sus
-- tests en verde—. La suite estaba verde porque el entorno incumplía el ADR.
--
-- apps/api/src/roles-adr043.test.ts lo comprueba en cada corrida.

-- 1. El rol con el que se conecta la aplicación.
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

