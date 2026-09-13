-- 0054_registro_de_migraciones.sql
--
-- A una base de datos no se le podía preguntar qué migraciones tenía.
--
-- ─────────────────────────────────────────────────────────────── QUÉ COSTÓ
--
-- `verificacion-autoritativa.sh` las aplica recorriendo `db/migrations/*.sql` en
-- orden y nadie apuntaba cuáles pasaron. Comprobado el 11-09-2026 contra
-- `vt_dev`: no existía ninguna tabla de control.
--
-- Consecuencia concreta: al preparar la reconciliación de producción hubo que
-- DEDUCIR su estado a partir de lo que contenía el `main` viejo, porque
-- preguntárselo era imposible. Un documento de este repositorio dice «la base de
-- producción se construyó con las 12 migraciones de origin/main» — y el conteo
-- real de archivos de aquel árbol era 14. Nadie mintió: es que no había dónde
-- mirar.
--
-- ───────────────────────────────────────── QUÉ GUARDA, Y POR QUÉ EL SELLO
--
-- El nombre y el SELLO, que es el mismo sha que `db/migrations/SELLOS.txt`
-- —`git ls-files -s`, el blob del índice, normalizado por git—. Con el sello se
-- puede responder algo que el nombre solo no responde: si la migración que
-- aplicó esta base es la MISMA que hay hoy en el repositorio, o una versión
-- anterior de ese archivo.
--
-- ────────────────────────────────────────────────── LO QUE ESTO NO ARREGLA
--
-- No reconstruye el pasado. Una base que ya existe seguirá sin saber qué
-- aplicó, y para esas sigue haciendo falta comparar esquemas con
-- `scripts/huella-esquema.sh`. Esto sirve de aquí en adelante.
--
-- Y no se rellena sola: la rellena quien aplica. Si alguien aplica migraciones a
-- mano y no registra, la tabla dirá menos de lo que hay, que es el fallo seguro
-- —dice de menos, nunca de más—. Al revés sería peor.

CREATE TABLE IF NOT EXISTS schema_migration (
  nombre      TEXT        PRIMARY KEY,
  sello       TEXT        NOT NULL,
  aplicada_en TIMESTAMPTZ NOT NULL DEFAULT now()
);

COMMENT ON TABLE schema_migration IS
  'Qué migraciones aplicó ESTA base. La rellena quien aplica; ver 0054.';
