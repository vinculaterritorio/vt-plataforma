-- seed-dev.sql — Corpus territorial C1 Ñuble/Biobío para desarrollo local (T-03)
-- Fuente ÚNICA: data/roles.md §3 + apps/api/src/mocks/mock-corpus.ts (UUIDs) +
-- apps/api/src/demo/mem-db.ts:48-67 (las DOS needs literales del arnés).
-- Cero dato sintético fuera del corpus. Cero Zipaquirá. Cero títulos inventados.
--
-- Ejecutar como vt_migrator:
--   psql -h 127.0.0.1 -p 55432 -U vt_migrator -d vt_dev -v ON_ERROR_STOP=1 -f db/seed-dev.sql
-- Idempotente: ON CONFLICT DO NOTHING sobre PKs deterministas.
--
-- UUIDs deterministas (convención mock-corpus.ts 00000000-0000-4000-8000-0000000000NN):
--   01..05 organizaciones · 11..15 membresías · 21..23 person · 31..33 vt_identity ·
--   41..43 authentication_identity · 51..52 needs del arnés.
--
-- SEED FIXTURE (no es lógica S-002, prohibido merge por email — ADR-045):
--   El mock OIDC local (:9090) emite subs google-oauth2|* (T-QA: tres personas).
--   Según DDL 0001 se divide en el primer '|':
--     María   google-oauth2|123456  → provider='google-oauth2', subject='123456'
--     Rodrigo google-oauth2|rodrigo → subject='rodrigo'
--     Carla   google-oauth2|carla   → subject='carla'
--   email queda NULL: la sesión no lo necesita y no se siembra PII innecesaria.

BEGIN;

-- ── Organizaciones (roles.md §3, kind por capa B) ────────────────────────────
INSERT INTO organization (id, legal_name, name, kind) VALUES
  ('00000000-0000-4000-8000-000000000001', 'Universidad Adventista de Chile', 'Universidad Adventista de Chile', 'universidad'),
  ('00000000-0000-4000-8000-000000000002', 'Secretaría Técnica Ñuble',        'Secretaría Técnica Ñuble',        'operador'),
  ('00000000-0000-4000-8000-000000000003', 'Consultora Andes SpA',            'Consultora Andes SpA',            'empresa'),
  ('00000000-0000-4000-8000-000000000004', 'Agrícola Las Vegas Ltda.',        'Agrícola Las Vegas Ltda.',        'empresa'),
  ('00000000-0000-4000-8000-000000000005', 'Universidad del Biobío',          'Universidad del Biobío',          'universidad')
ON CONFLICT (id) DO NOTHING;

-- ── Personas + identidad canónica + mecanismo de acceso ──────────────────────
INSERT INTO person (id, full_name) VALUES
  ('00000000-0000-4000-8000-000000000021', 'María Fuentes'),
  ('00000000-0000-4000-8000-000000000022', 'Rodrigo Pérez'),
  ('00000000-0000-4000-8000-000000000023', 'Carla Muñoz')
ON CONFLICT (id) DO NOTHING;

INSERT INTO vt_identity (id, person_id) VALUES
  ('00000000-0000-4000-8000-000000000031', '00000000-0000-4000-8000-000000000021'),
  ('00000000-0000-4000-8000-000000000032', '00000000-0000-4000-8000-000000000022'),
  ('00000000-0000-4000-8000-000000000033', '00000000-0000-4000-8000-000000000023')
ON CONFLICT (id) DO NOTHING;

INSERT INTO authentication_identity (id, vt_identity_id, provider, subject, email_verified) VALUES
  ('00000000-0000-4000-8000-000000000041', '00000000-0000-4000-8000-000000000031', 'google-oauth2', '123456',  true),
  -- 042/043 conservan los subs mock-oidc ORIGINALES; las variantes google
  -- viven como ALIAS en 044/045 (bloque L-057). Un DO UPDATE aquí colisiona
  -- con el UNIQUE (provider,subject) de ese bloque — no reintroducirlo.
  ('00000000-0000-4000-8000-000000000042', '00000000-0000-4000-8000-000000000032', 'mock-oidc', 'user-rodrigo-perez', true),
  ('00000000-0000-4000-8000-000000000043', '00000000-0000-4000-8000-000000000033', 'mock-oidc', 'user-carla-munoz',   true)
ON CONFLICT (id) DO NOTHING;

-- ── Membresías (roles.md §3; catálogo §1; Andes = fixture revocada VT-IAM-RF-010) ──
INSERT INTO membership (id, vt_identity_id, organization_id, role, status) VALUES
  ('00000000-0000-4000-8000-000000000011', '00000000-0000-4000-8000-000000000031', '00000000-0000-4000-8000-000000000001', 'gestor_institucional',      'active'),
  ('00000000-0000-4000-8000-000000000012', '00000000-0000-4000-8000-000000000031', '00000000-0000-4000-8000-000000000002', 'gestor_regional',           'active'),
  ('00000000-0000-4000-8000-000000000013', '00000000-0000-4000-8000-000000000031', '00000000-0000-4000-8000-000000000003', 'gestor_institucional',      'revoked'),
  ('00000000-0000-4000-8000-000000000014', '00000000-0000-4000-8000-000000000032', '00000000-0000-4000-8000-000000000004', 'representante_empresarial', 'active'),
  ('00000000-0000-4000-8000-000000000015', '00000000-0000-4000-8000-000000000033', '00000000-0000-4000-8000-000000000005', 'gestor_institucional',      'active'),
  ('00000000-0000-4000-8000-000000000016', '00000000-0000-4000-8000-000000000031', '00000000-0000-4000-8000-000000000001', 'representante_empresarial', 'active')
ON CONFLICT (id) DO NOTHING;

-- ── Needs LITERALES del arnés (mem-db.ts:65-67) ──────────────────────────────
-- FORCE RLS aplica también al owner (0003): se fija vt.organization_id antes
-- de cada INSERT para satisfacer WITH CHECK dentro de esta transacción.
SELECT set_config('vt.organization_id', '00000000-0000-4000-8000-000000000001', true);
INSERT INTO need (id, organization_id, created_by, title, description, original_text, territory, status, visibility) VALUES
  ('00000000-0000-4000-8000-000000000051',
   '00000000-0000-4000-8000-000000000001',
   '00000000-0000-4000-8000-000000000031',
   'Pérdidas post-cosecha en productores de frambuesa',
   'Los productores pierden fruta porque no alcanzan a enfriarla ni a llevarla a tiempo al centro de acopio.',
   'Los productores pierden fruta porque no alcanzan a enfriarla ni a llevarla a tiempo al centro de acopio.',
   'San Carlos', 'draft', 'private')
ON CONFLICT (id) DO NOTHING;

SELECT set_config('vt.organization_id', '00000000-0000-4000-8000-000000000004', true);
INSERT INTO need (id, organization_id, created_by, title, description, original_text, territory, status, visibility) VALUES
  ('00000000-0000-4000-8000-000000000052',
   '00000000-0000-4000-8000-000000000004',
   '00000000-0000-4000-8000-000000000032',
   'Trazabilidad de origen en miel',
   'Sólo Agrícola Las Vegas debe verla',
   'Sólo Agrícola Las Vegas debe verla',
   'Quillón', 'draft', 'private')
ON CONFLICT (id) DO NOTHING;

COMMIT;

-- L-057 (concurrencia de sesiones): el mock OIDC circuló con dos variantes de
-- sub para Rodrigo/Carla (mock-oidc|user-… del seed original y google-oauth2|…
-- de la sesión paralela). Se registran ALIAS para que ambas resuelvan a la
-- misma vt_identity — solo dev; el provisioning canónico es T-10 (S-002).
INSERT INTO authentication_identity (id, vt_identity_id, provider, subject, email_verified) VALUES
  ('00000000-0000-4000-8000-000000000044', '00000000-0000-4000-8000-000000000032', 'google-oauth2', 'rodrigo', true),
  ('00000000-0000-4000-8000-000000000045', '00000000-0000-4000-8000-000000000033', 'google-oauth2', 'carla',   true)
ON CONFLICT (id) DO NOTHING;
