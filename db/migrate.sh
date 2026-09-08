#!/bin/sh
# Run-once migrations, atomic SQL + receipt; never infer history from existing tables.
set -e
ROOT="$(cd "$(dirname "$0")" && pwd)"
SQL=$(mktemp)
rm_sql() { rm -f "$SQL"; }
trap rm_sql 0
cat > "$SQL" <<'SQL'
\set ON_ERROR_STOP on
SELECT pg_advisory_lock(873164021);
DO $$ BEGIN
  IF to_regclass('public.vt_schema_migration') IS NULL
     AND to_regclass('public.person') IS NOT NULL THEN
    RAISE EXCEPTION 'Existing database without migration receipts: requires audited baseline; no DDL was applied. Historical 0006_session_store may be current 0008.';
  END IF;
END $$;
CREATE TABLE IF NOT EXISTS public.vt_schema_migration (
  name text PRIMARY KEY,
  sha256 text NOT NULL,
  applied_at timestamptz NOT NULL DEFAULT now()
);
SQL
for file in "$ROOT"/migrations/[0-9]*.sql; do
  if [ -f "$file" ]; then
    name=$(basename "$file")
    sha=$(sha256sum < "$file" | cut -d' ' -f1)
    if ! psql -U vt_migrator -d vt_dev -c "SELECT 1 FROM public.vt_schema_migration WHERE name='$name'" | grep -q 1; then
      cat "$file" >> "$SQL"
      echo "INSERT INTO public.vt_schema_migration(name,sha256) VALUES('$name','$sha');" >> "$SQL"
    fi
  fi
done
psql -U vt_migrator -d vt_dev -f "$SQL"
