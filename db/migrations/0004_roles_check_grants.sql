-- 0004_roles_check_grants.sql
-- Catálogo de roles como restricción física + formalización de grants (T-07)
-- Requisitos: VT-IAM-RF-003, VT-IAM-RF-010, VT-SEC-TEN-001.
-- Y VT-IAM-RF-004, «una persona puede acumular múltiples roles cuando sean
-- compatibles»: lo permite el UNIQUE (vt_identity_id, organization_id, role) de
-- 0001, que es por ROL y no por persona. No es teoría: en el corpus sembrado la
-- identidad …031 tiene dos membresías activas con roles distintos en la MISMA
-- organización, y de ahí sale la regla de que una comprobación por rol se
-- esquiva cambiando de contexto (ver policy.guard.ts, M03).
-- Cierra: T03-F1 (G-T-03) y CB3-3 (G-T-03, iteración CONTRA-bi).
-- Ejecutar como vt_migrator con ON_ERROR_STOP=1.

BEGIN;

-- ---------------------------------------------------------- catálogo de rol
-- data/roles.md §1: EXACTAMENTE tres roles en VS-01. 'admin' / 'member' del
-- arnés HTTP son deuda retirada (roles.md §5); jamás vuelven a la base.
-- Diferenciación de permisos POR rol (ST, admisibilidad) = P-05, NO aquí.
ALTER TABLE membership
  ADD CONSTRAINT membership_role_check
  CHECK (role IN ('gestor_institucional', 'gestor_regional', 'representante_empresarial'));

COMMENT ON CONSTRAINT membership_role_check ON membership IS
  'Catálogo canónico VS-01 (data/roles.md §1). Ampliarlo exige nueva migración citando fuente. T-07.';

-- -------------------------------------------------------------- T03-F1
-- Hasta hoy este GRANT vivía solo en el bootstrap de ops (DEPLOY_LOCAL.md §28-36).
-- Se formaliza: la app resuelve contextos activables leyendo la vista, nunca
-- escribiendo membership (sin INSERT/UPDATE/DELETE para vt_app_runtime).
GRANT SELECT ON active_membership TO vt_app_runtime;

-- -------------------------------------------------------------- CB3-3
-- La vista ejecutaba con los privilegios de su dueño (vt_migrator): un futuro
-- RLS sobre membership quedaría bypasseado. security_invoker=true la hace
-- ejecutar como quien consulta (vt_app_runtime), que ya tiene SELECT sobre las
-- tablas base membership/organization (0003:20) — hoy sigue leyendo igual; el
-- día que membership tenga RLS, la vista lo respetará.
ALTER VIEW active_membership SET (security_invoker = true);

COMMENT ON VIEW active_membership IS
  'Membresías activas y vigentes (VT-IAM-RF-010). security_invoker=true (CB3-3): no bypassea un futuro RLS de membership. SELECT para vt_app_runtime formalizado en 0004 (T03-F1).';

COMMIT;
