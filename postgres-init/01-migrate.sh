#!/usr/bin/env bash
# New local Compose volumes only; existing databases are never baselined implicitly.
bash /opt/vt-db/migrate.sh --username "$POSTGRES_USER" --dbname "$POSTGRES_DB"
