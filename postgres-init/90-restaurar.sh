#!/bin/sh
# Último archivo de docker-entrypoint-initdb.d.
#
# `00-vt-roles.sql` hizo que `postgres` adopte la identidad de `vt_migrator`
# para que las migraciones creen las tablas a nombre del migrador, como manda
# ADR-043. Ese ajuste era para el arranque y aquí se deshace: si quedara puesto,
# toda sesión posterior del superusuario sería en realidad vt_migrator, y la
# salida de emergencia —lo único que puede arreglar la base si algo se tuerce—
# no existiría.
#
# `SET ROLE NONE` y no `RESET ROLE`: el segundo devuelve el ajuste a su valor
# por defecto, que en esta sesión es justamente el que queremos quitar.
set -e
psql -v ON_ERROR_STOP=1 --username postgres --dbname "$POSTGRES_DB" <<'SQL'
SET ROLE NONE;
ALTER ROLE postgres RESET role;
SQL
