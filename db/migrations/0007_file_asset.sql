-- 0007_file_asset.sql
-- GD-1a «Gestión documental de la necesidad» — ORDEN DIRECTA DEL DUEÑO (01-09):
-- los documentos del proyecto se adjuntan a la necesidad y alimentarán la
-- estructuración IA (Gemini, GD-1b). Con esto la brecha del modelo lógico
-- (data/modelo-logico.md: no existía entidad de archivos) deja de «dibujarse»
-- y se CIERRA por orden del dueño.
--
-- Almacenamiento: PostgreSQL bytea. S3 está VETADO (L-025 / stack rector) y
-- GCS no aplica (deploy = Vercel, P-25): los bytes viven bajo el MISMO RLS del
-- tenant que el resto del dominio (ADR-003, ADR-042). Gemini 2.5 Flash acepta
-- inline_data pdf/texto/imagen, por eso se guardan bytes + mime tal cual.
--
-- Ejecutar como vt_migrator (patrón 0002/0003).

BEGIN;

CREATE TABLE file_asset (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Discriminador de tenant (ADR-003); SIEMPRE derivado del contexto (ADR-026).
  organization_id uuid NOT NULL REFERENCES organization(id),
  need_id         uuid NOT NULL REFERENCES need(id),
  uploaded_by     uuid NOT NULL REFERENCES vt_identity(id),
  -- file_name puede llevar PII: JAMÁS entra a audit_event.detail (privacidad.md §2.2).
  file_name       text NOT NULL,
  mime_type       text NOT NULL,
  -- Tope físico 10 MiB, coherente con inline_data de Gemini y con la
  -- validación de aplicación (documents.controller.ts).
  size_bytes      integer NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 10485760),
  content         bytea NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now()
);

-- RLS idéntico al patrón 0003: ENABLE + FORCE (aplica también al dueño de la
-- tabla, vt_migrator — inspección global solo como postgres, DEPLOY_LOCAL R2-F1).
ALTER TABLE file_asset ENABLE ROW LEVEL SECURITY;
ALTER TABLE file_asset FORCE  ROW LEVEL SECURITY;

CREATE POLICY file_asset_tenant_isolation ON file_asset
  USING      (organization_id = vt_current_org())
  WITH CHECK (organization_id = vt_current_org());

-- Evidencia documental APPEND-ONLY en VS-01: sin UPDATE ni DELETE para el
-- runtime (mismo criterio que audit_event, 0003:22). El retiro o versionado
-- de un documento es una decisión FUTURA del dueño, no un poder implícito.
GRANT SELECT, INSERT ON file_asset TO vt_app_runtime;

-- Listado por necesidad en orden cronológico (y «más recientes primero» para
-- el helper GD-1b listNeedDocumentsWithContent).
CREATE INDEX ON file_asset (need_id, created_at);

COMMIT;
