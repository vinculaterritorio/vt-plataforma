-- 0005_role_grant_ambitos.sql
-- Autorización por ámbitos explícitos.
-- VT-ES-0029 (P0) · VT-IAM-RF-006 · VT-M01-RF-004 · VT-SEC-IAM-005 (P0)
-- VT-M01-RF-006 (P0) «separar permisos institucionales, regionales y de
-- proyecto»: son tres de los seis `scope_type` de abajo (organization,
-- ecosystem, project). El identificador se escribe entero porque en forma
-- abreviada ningún barrido de trazabilidad lo encuentra.
-- ADR-027 (autorización) · ADR-026 · ADR-042
-- Ejecutar como vt_migrator.
--
-- El baseline exige que un permiso se otorgue SIEMPRE sobre un ámbito explícito y
-- nunca implícito, con seis niveles y precedencia del más específico. `membership`
-- no puede expresar eso: su `organization_id` es NOT NULL, así que no representa un
-- ámbito Global ni de Ecosistema, y no admite una denegación.
--
-- Por eso esta tabla NO reemplaza a `membership`. Cada una responde una pregunta:
--   · `membership`  → ¿en qué organizaciones puede trabajar esta persona? (WF-02, RLS)
--   · `role_grant`  → ¿qué puede hacer, y sobre qué ámbito?
-- La vista del final las une para que haya un solo lugar donde consultar, sin
-- duplicar la fuente de verdad de los roles de organización.

BEGIN;

CREATE TABLE IF NOT EXISTS role_grant (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vt_identity_id uuid NOT NULL REFERENCES vt_identity(id),
  role           text NOT NULL,

  -- Los seis niveles de VT-ES-0029, en orden de generalidad.
  scope_type     text NOT NULL
                 CHECK (scope_type IN ('global','ecosystem','organization','unit','project','object')),
  -- Identificador del ámbito. NULL únicamente en 'global', que no tiene sujeto.
  scope_id       uuid,

  -- Una denegación explícita en un ámbito más específico vence a un permiso
  -- concedido en uno más general (VT-TST-P0-002). Sin esto, «denegar» sólo podría
  -- hacerse quitando el permiso general, que afectaría a todo lo demás.
  effect         text NOT NULL DEFAULT 'allow' CHECK (effect IN ('allow','deny')),

  -- «La asignación indica desde cuándo rige» (VT-US-0011), y VT-DAT-009,
  -- «representar relaciones temporales con vigencia cuando corresponda». No es
  -- sólo aquí: `membership` lleva las mismas dos fechas, y
  -- `collaboration_invitation` su `expires_at`, que además se impone al leer.
  valid_from     timestamptz NOT NULL DEFAULT now(),
  valid_until    timestamptz,
  status         text NOT NULL DEFAULT 'active'
                 CHECK (status IN ('active','suspended','revoked')),

  -- «Auditada con actor y motivo» (VT-US-0011). Van en columnas y no en
  -- audit_event.detail, que sólo admite identificadores y códigos.
  granted_by     uuid REFERENCES vt_identity(id),
  reason         text,
  created_at     timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT role_grant_ambito_coherente
    CHECK ((scope_type = 'global') = (scope_id IS NULL)),
  -- Nadie acumula dos veces la misma concesión: evita que revocar una deje otra viva.
  CONSTRAINT role_grant_unico UNIQUE (vt_identity_id, role, scope_type, scope_id, effect)
);

CREATE INDEX IF NOT EXISTS role_grant_identidad_idx
  ON role_grant (vt_identity_id) WHERE status = 'active';

/**
 * Concesiones vigentes, vengan de donde vengan.
 *
 * La rama de `membership` proyecta cada membresía activa como una concesión de
 * ámbito Organización. Así el rol de una organización sigue teniendo UNA fuente de
 * verdad —la membresía— y no hay que mantener dos tablas sincronizadas, que es
 * exactamente el tipo de duplicación que produce permisos fantasma.
 */
CREATE OR REPLACE VIEW active_role_grant AS
  SELECT g.vt_identity_id, g.role, g.scope_type, g.scope_id, g.effect
    FROM role_grant g
   WHERE g.status = 'active'
     AND g.valid_from <= now()
     AND (g.valid_until IS NULL OR g.valid_until > now())
  UNION ALL
  SELECT m.vt_identity_id, m.role, 'organization'::text, m.organization_id, 'allow'::text
    FROM active_membership m;

GRANT SELECT, INSERT, UPDATE ON role_grant TO vt_app_runtime;
GRANT SELECT ON active_role_grant TO vt_app_runtime;

COMMIT;
