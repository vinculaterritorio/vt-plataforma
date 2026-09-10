#!/bin/bash
# New local Compose volumes only; existing databases are never baselined implicitly.
# Use postgres (superuser) for DDL; credentials are rotated in zz-local-roles.sql
/opt/vt-db/migrate.sh --username postgres --dbname "$POSTGRES_DB"
