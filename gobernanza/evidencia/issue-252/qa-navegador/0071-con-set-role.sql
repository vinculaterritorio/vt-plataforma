SET ROLE vt_migrator;
-- =============================================================================
-- 0071 — Se retiran los triggers de auditoría de membresía de la 0064 (#252).
--
-- La 0064 (#200) puso dos triggers sobre `membership` que escriben en
-- `audit_event`. Se retiran enteros, por decisión del dueño (opción A de #252),
-- y la 0064 no se edita: está sellada. Cuatro motivos, todos medidos:
--
-- 1. VIOLAN LA RLS DE `audit_event`, y por eso daban 500.
--    Las funciones son `SECURITY DEFINER` para «saltarse la RLS» (commit
--    d1e10a4), pero su dueño es `vt_migrator`, que no es superusuario, y
--    `audit_event` lleva FORCE ROW LEVEL SECURITY (0003:47-48). La política
--    `audit_tenant_isolation` exige `organization_id = vt_current_org()`
--    (0003:60-62). `membership` no tiene RLS y se modifica sin inquilino fijado
--    —`withTx` no lo fija; lo fija `registrarEvento` DESPUÉS del UPDATE— o con
--    el de otra organización (administración de plataforma). Resultado:
--      · revocar y reactivar desde /admin/memberships → 500;
--      · reactivar a alguien revocado por invitación en el ingreso → la
--        transacción entera se deshace y la persona entra sin su membresía;
--      · las pruebas que preparan datos con UPDATE de membership, en rojo.
--    Hacer que el trigger fije el inquilino por su cuenta (opción B) sí pasaría
--    la política, pero a costa de que cualquier UPDATE de membership —tabla que
--    el runtime puede modificar entera— escriba en la bitácora de cualquier
--    organización. Eso es rodear el WITH CHECK, no cumplirlo.
--
-- 2. DUPLICABAN LA AUDITORÍA. Cada cambio de estado que hace el producto ya
--    queda auditado por la aplicación, con actor y `correlation_id`:
--      revocar          → MembershipRevoked      (admin-memberships.controller)
--      reactivar        → MembershipReactivated  (admin-memberships, platform-admin)
--      invitación       → MembershipGrantedByInvitation (auth.events)
--      sustitución      → MembershipSubstituted  (substitution.service)
--    El trigger añadía una segunda fila por cambio, SIN actor ni correlación.
--    Ninguna ruta de la aplicación hace DELETE de membership: el trigger de
--    borrado sólo lo disparaban scripts de siembra, y con el nombre
--    `MembershipRevoked`, que ya significa otra cosa.
--
-- 3. ESCRIBÍAN CLAVES FUERA DEL CONTRATO. `detail` llevaba `vt_identity_id`,
--    `old_status`, `new_status`, `old_valid_until`, `new_valid_until`,
--    `status_at_deletion`, `valid_from` y `valid_until`. Ninguna está en
--    `CLAVES_DE_DETALLE` (apps/api/src/bitacora/detalle.ts), y `vtIdentityId`
--    está fuera A PROPÓSITO. Un trigger no pasa por esa lista blanca.
--
-- 4. LA PREMISA DE #200 ERA FALSA. Decía que la revocación no se auditaba; se
--    auditaba desde R-2. #200 queda revertida por esta migración.
--
-- Qué NO se toca: la RLS y el FORCE de `audit_event`, su política, y el trigger
-- `membership_vuelve_y_cierra_traspaso` de la 0046, que también cuelga de
-- `membership` y no tiene nada que ver con esto.
--
-- Idempotente: se puede aplicar sobre una base con o sin la 0064.
-- Ejecutar como vt_migrator.
-- =============================================================================

BEGIN;

DROP TRIGGER IF EXISTS audit_membership_status_changed ON membership;
DROP TRIGGER IF EXISTS audit_membership_revoked        ON membership;

DROP FUNCTION IF EXISTS audit_membership_update();
DROP FUNCTION IF EXISTS audit_membership_delete();

COMMIT;
