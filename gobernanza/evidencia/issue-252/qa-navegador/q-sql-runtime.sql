\set ON_ERROR_STOP off
\pset footer off
-- QA #252: UPDATE de status de membresía como vt_app_runtime, CON y SIN contexto de inquilino.
-- Todo dentro de transacciones con ROLLBACK: no deja rastro en la base.
\echo '=== A. CON contexto (vt.organization_id = UAC), revocar + reactivar Carla (43458d90) ==='
BEGIN;
SET LOCAL ROLE vt_app_runtime;
SELECT set_config('vt.organization_id','00000000-0000-4000-8000-000000000001',true);
SELECT max(id) AS audit_max_antes FROM audit_event;
UPDATE membership SET status='revoked', valid_until=now() WHERE id='43458d90-e506-4837-bcd9-bebfc51663b6';
UPDATE membership SET status='active', valid_until=NULL WHERE id='43458d90-e506-4837-bcd9-bebfc51663b6';
SELECT organization_id, actor_identity, event_type, detail->>'old_status' AS de, detail->>'new_status' AS a FROM audit_event WHERE subject_id='43458d90-e506-4837-bcd9-bebfc51663b6' AND occurred_at >= now() ORDER BY id;
ROLLBACK;
\echo '=== B. SIN contexto (como hace hoy la API: withTx sin withTenantContext antes del UPDATE) ==='
BEGIN;
SET LOCAL ROLE vt_app_runtime;
UPDATE membership SET status='revoked', valid_until=now() WHERE id='43458d90-e506-4837-bcd9-bebfc51663b6';
ROLLBACK;
\echo '=== C. CON contexto de OTRA organizacion (Biobio) sobre membresia de UAC ==='
BEGIN;
SET LOCAL ROLE vt_app_runtime;
SELECT set_config('vt.organization_id','00000000-0000-4000-8000-000000000005',true);
UPDATE membership SET status='revoked', valid_until=now() WHERE id='43458d90-e506-4837-bcd9-bebfc51663b6';
ROLLBACK;
