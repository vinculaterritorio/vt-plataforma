\pset footer off
SELECT now() AS medido_en;
SELECT id, status, valid_until, role FROM membership WHERE id IN ('43458d90-e506-4837-bcd9-bebfc51663b6','00000000-0000-4000-8000-000000000903','6e9613f0-0118-4a9e-829c-d1ddec52d3e9') ORDER BY id;
SELECT id, organization_id, actor_identity, event_type, subject_id, occurred_at FROM audit_event WHERE subject_id IN ('43458d90-e506-4837-bcd9-bebfc51663b6','00000000-0000-4000-8000-000000000903','6e9613f0-0118-4a9e-829c-d1ddec52d3e9') ORDER BY id;
SELECT max(id) AS max_audit_id, count(*) AS total_audit FROM audit_event;
