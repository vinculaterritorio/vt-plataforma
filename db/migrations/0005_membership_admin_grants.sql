-- 0005_membership_admin_grants.sql
-- Mantenedor de membresías (R-2, gobernanza/OBJETIVO_SAAS.md) — grants mínimos.
-- Requisitos: VT-IAM-RF-003 (ciclo de vida de membresía), VT-SEC-TEN-001.
-- Ejecutar como vt_migrator con ON_ERROR_STOP=1. Convención run-once (CB7-1).

BEGIN;

-- ------------------------------------------------------------------ R-2
-- La API de administración de membresías (/admin/memberships) crea y cambia
-- el status de membresías DE LA ORGANIZACIÓN DEL CONTEXTO ACTIVO. El ciclo de
-- vida es status='active'|'revoked' (+ 'suspended' del CHECK 0001): revocar es
-- UPDATE, jamás DELETE — por eso NO se otorga DELETE (la historia de
-- membresías es evidencia, igual que audit_event).
--
-- membership NO tiene RLS (0003 solo cubre need/challenge/audit_event): el
-- aislamiento por tenant de estas escrituras es responsabilidad de la capa de
-- aplicación (WHERE organization_id = ctx.organizationId en CADA query del
-- repositorio admin-membership.repository.ts) + PolicyGuard membership.manage.
-- Un RLS futuro sobre membership sería endurecimiento bienvenido (la vista
-- active_membership ya es security_invoker=true desde 0004 y lo respetaría).
GRANT INSERT, UPDATE ON membership TO vt_app_runtime;

COMMENT ON TABLE membership IS
  'Membresía identidad-organización-rol (VT-IAM-RF-003). Ciclo de vida por status; jamás DELETE desde runtime (0005/R-2). Escrituras runtime SOLO vía /admin/memberships bajo policy membership.manage.';

COMMIT;
