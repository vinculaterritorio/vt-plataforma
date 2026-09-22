-- Migración 0064: Agregar triggers de auditoría para cambios en membresía
-- #200: Completar trazabilidad de membresías (UPDATE y DELETE)
-- Impacto: Registra todos los cambios de status y revocaciones

BEGIN;

-- Trigger para registrar UPDATE (cambios de status)
CREATE OR REPLACE FUNCTION audit_membership_update()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.status <> OLD.status OR NEW.valid_until <> OLD.valid_until THEN
    INSERT INTO audit_event (
      organization_id,
      actor_identity,
      event_type,
      subject_type,
      subject_id,
      detail,
      occurred_at
    ) VALUES (
      NEW.organization_id,
      NULL, -- El sistema, no una persona
      'MembershipStatusChanged',
      'membership',
      NEW.id,
      jsonb_build_object(
        'vt_identity_id', NEW.vt_identity_id,
        'role', NEW.role,
        'old_status', OLD.status,
        'new_status', NEW.status,
        'old_valid_until', OLD.valid_until,
        'new_valid_until', NEW.valid_until
      ),
      CURRENT_TIMESTAMP
    );
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE TRIGGER audit_membership_status_changed
  AFTER UPDATE ON membership
  FOR EACH ROW
  EXECUTE FUNCTION audit_membership_update();

-- Trigger para registrar DELETE (revocaciones)
CREATE OR REPLACE FUNCTION audit_membership_delete()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO audit_event (
    organization_id,
    actor_identity,
    event_type,
    subject_type,
    subject_id,
    detail,
    occurred_at
  ) VALUES (
    OLD.organization_id,
    NULL, -- El sistema, no una persona
    'MembershipRevoked',
    'membership',
    OLD.id,
    jsonb_build_object(
      'vt_identity_id', OLD.vt_identity_id,
      'organization_id', OLD.organization_id,
      'role', OLD.role,
      'status_at_deletion', OLD.status,
      'valid_from', OLD.valid_from,
      'valid_until', OLD.valid_until
    ),
    CURRENT_TIMESTAMP
  );
  RETURN OLD;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE TRIGGER audit_membership_revoked
  AFTER DELETE ON membership
  FOR EACH ROW
  EXECUTE FUNCTION audit_membership_delete();

COMMIT;
