#!/usr/bin/env bash
# CI: roles ADR-043 + migraciones + seed sobre el Postgres de servicio.
# Espera PGHOST/PGPORT/PGUSER(superusuario)/PGPASSWORD en el entorno.
set -euo pipefail
DB=vt_dev
PW=vt_ci

psql -v ON_ERROR_STOP=1 -d postgres -q <<SQL
CREATE ROLE vt_migrator LOGIN CREATEROLE PASSWORD '$PW';
CREATE DATABASE $DB OWNER vt_migrator;
SQL

PGUSER=vt_migrator PGPASSWORD=$PW bash db/migrate.sh -d "$DB" -q

psql -v ON_ERROR_STOP=1 -d "$DB" -q <<SQL
CREATE ROLE vt_app LOGIN NOBYPASSRLS PASSWORD '$PW';
GRANT vt_app_runtime TO vt_app;
GRANT CONNECT ON DATABASE $DB TO vt_app;
SQL

# SEED=0 deja la base sin datos (la suite cross-tenant trae sus propios fixtures).
if [ "${SEED:-1}" = "1" ]; then
  PGUSER=vt_migrator PGPASSWORD=$PW psql -v ON_ERROR_STOP=1 -d "$DB" -q -f db/seed-dev.sql
fi
