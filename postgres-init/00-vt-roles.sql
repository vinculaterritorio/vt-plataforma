-- 00-vt-roles.sql
-- Primer archivo de docker-entrypoint-initdb.d. Corre antes que las migraciones.
--
-- ─── Por qué existe ─────────────────────────────────────────────────────────
-- Hasta el 05-09-2026 el compose arrancaba con `POSTGRES_USER: vt_migrator`, y
-- la imagen oficial hace SUPERUSUARIO a ese usuario. Medido en la base local:
-- vt_migrator tenía `rolsuper = t` y `rolbypassrls = t`.
--
-- ADR-043 dice lo contrario, y lo dice dos veces: «se definen dos roles y
-- ninguno es superusuario», y «todas las tablas con datos de tenant declaran
-- FORCE ROW LEVEL SECURITY, de modo que la política se aplique incluso a su
-- propietario». Poner FORCE y dejar superusuario al dueño es no poner nada.
--
-- No era teórico: TODA la suite del API prepara y limpia sus fixtures con una
-- conexión de migrador, y sobre esa base esas escrituras y lecturas evadían RLS
-- sin que nadie lo hubiera decidido. Sobre una base construida como manda el
-- ADR, ocho archivos se pusieron en rojo —tres sólo en su `afterAll`, con todos
-- sus tests en verde—. La suite estaba verde porque el entorno incumplía el ADR.
--
-- ─── Por qué no bastaba con quitarle el privilegio ──────────────────────────
-- Porque no se puede. PostgreSQL 18 rechaza `ALTER ROLE vt_migrator NOSUPERUSER`
-- con «permission denied to alter role — The bootstrap superuser must have the
-- SUPERUSER attribute». El rol que crea `initdb` no puede dejar de serlo nunca.
-- La única salida es que el superusuario de arranque sea OTRO.
--
-- ─── Cómo funciona ──────────────────────────────────────────────────────────
-- El superusuario de arranque vuelve a ser `postgres`, que queda como salida de
-- emergencia y no lo usa nada más. `vt_migrator` se crea aquí como rol normal y
-- se le da la base. Y con `ALTER ROLE postgres SET role = vt_migrator`, las
-- migraciones —que el entrypoint ejecuta como `postgres`, una sesión por
-- archivo— corren con la identidad del migrador, así que las tablas son suyas,
-- que es lo que el ADR le asigna. `zzz-restaurar.sh` deshace ese ajuste al
-- final; sin él, cualquier sesión posterior de `postgres` seguiría siendo
-- vt_migrator y la salida de emergencia no serviría de nada.
--
-- Comprobado en un contenedor de usar y tirar antes de tocar el compose:
-- 57 tablas, todas propiedad de vt_migrator, ninguna con RLS sin FORCE,
-- vt_migrator sin superusuario y sin bypassrls; y una consulta suya sobre
-- `need` devuelve 0 filas sin tenant y 1 con el tenant puesto.

-- `vt_app_runtime` se precrea AQUÍ para que vt_migrator no necesite CREATEROLE
-- (#25): un migrador con CREATEROLE puede fabricarse roles con los atributos
-- que quiera, y el dueño del esquema no reparte poder. La 0003 —sellada— lo
-- tolera: su CREATE ROLE va dentro de `DO $$ IF NOT EXISTS`, medido. En
-- producción los roles los crea quien administre la base, no una migración;
-- esto deja el arranque local con la misma forma.
CREATE ROLE vt_app_runtime NOLOGIN NOBYPASSRLS;

CREATE ROLE vt_migrator LOGIN PASSWORD 'vt_password_dev';

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_database WHERE datname = 'vt') THEN
    EXECUTE 'ALTER DATABASE vt OWNER TO vt_migrator';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_database WHERE datname = 'vt_dev') THEN
    EXECUTE 'ALTER DATABASE vt_dev OWNER TO vt_migrator';
  END IF;
END
$$;

-- Para que `postgres` pueda adoptar su identidad durante el arranque.
GRANT vt_migrator TO postgres;
ALTER ROLE postgres SET role = vt_migrator;
