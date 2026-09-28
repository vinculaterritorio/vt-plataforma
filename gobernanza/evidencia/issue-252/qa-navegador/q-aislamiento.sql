\pset footer off
-- Lectura de audit_event bajo el rol de la app, con RLS FORCE, desde cada organización.
BEGIN;
SET LOCAL ROLE vt_app_runtime;
SELECT set_config('vt.organization_id','00000000-0000-4000-8000-000000000001',true) AS org_uac;
SELECT count(*) AS filas_vistas_desde_uac, string_agg(DISTINCT event_type, ',') AS tipos
  FROM audit_event WHERE subject_id IN ('43458d90-e506-4837-bcd9-bebfc51663b6','00000000-0000-4000-8000-000000000903');
SELECT set_config('vt.organization_id','00000000-0000-4000-8000-000000000005',true) AS org_biobio;
SELECT count(*) AS filas_vistas_desde_biobio
  FROM audit_event WHERE subject_id IN ('43458d90-e506-4837-bcd9-bebfc51663b6','00000000-0000-4000-8000-000000000903');
SELECT set_config('vt.organization_id','',true) AS sin_contexto;
SELECT count(*) AS filas_vistas_sin_contexto
  FROM audit_event WHERE subject_id IN ('43458d90-e506-4837-bcd9-bebfc51663b6','00000000-0000-4000-8000-000000000903');
ROLLBACK;
-- Verdad del superusuario: organization_id de cada fila de auditoría de membresía posterior al inicio de la prueba
SELECT id, organization_id, actor_identity, event_type, subject_id FROM audit_event
 WHERE subject_type='membership' AND occurred_at > '2026-09-28 15:00:00+00' ORDER BY id;
