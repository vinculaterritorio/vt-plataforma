#!/usr/bin/env bash
# Run-once migrations, atomic SQL + receipt; never infer history from existing tables.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SQL=$(mktemp)
trap 'rm -f "$SQL"' EXIT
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
  name=$(basename "$file")
  [[ "$name" =~ ^[0-9]{4}_[a-z0-9_]+\.sql$ ]] || exit 2
  hash=$(sha256sum "$file" | cut -d ' ' -f 1)
  cat >> "$SQL" <<SQL
SELECT EXISTS (SELECT FROM public.vt_schema_migration WHERE name='$name') AS applied \gset
\if :applied
DO \$\$ BEGIN
  IF NOT EXISTS (SELECT FROM public.vt_schema_migration WHERE name='$name' AND sha256='$hash') THEN
    RAISE EXCEPTION 'Migration checksum changed: $name';
  END IF;
END \$\$;
\else
\echo Applying $name
BEGIN;
SQL
  # Historical files own their transactions. Embed their body in the receipt transaction.
  sed -E '/^[[:space:]]*(BEGIN|COMMIT);[[:space:]]*$/d' "$file" >> "$SQL"
  printf "\nINSERT INTO public.vt_schema_migration(name,sha256) VALUES ('%s','%s');\nCOMMIT;\n" "$name" "$hash" >> "$SQL"
  printf '%s\n' '\endif' >> "$SQL"
done
echo 'SELECT pg_advisory_unlock(873164021);' >> "$SQL"
psql "$@" -X -f "$SQL"
