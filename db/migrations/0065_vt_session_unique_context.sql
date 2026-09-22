-- Migración 0065: Agregar constraint UNIQUE a vt_session
-- #202: Proteger integridad — una persona + contexto = una sesión activa
-- Impacto: Previene que la misma persona tenga múltiples sesiones en el mismo contexto
-- Causa de bloqueo: https://github.com/vinculaterritorio/vt-plataforma/issues/202

BEGIN;

-- Paso 1: Verificar que no existan duplicados (vt_identity_id, active_membership_id)
-- Si existen, cancelar la migración (seguridad).
DO $$
DECLARE
  duplicate_count INT;
BEGIN
  SELECT COUNT(*) INTO duplicate_count
  FROM vt_session
  WHERE active_membership_id IS NOT NULL
  GROUP BY vt_identity_id, active_membership_id
  HAVING COUNT(*) > 1;

  IF duplicate_count > 0 THEN
    RAISE EXCEPTION 'Existen % sesiones duplicadas para (vt_identity_id, active_membership_id). '
      'Revoca las antiguas antes de aplicar este constraint.', duplicate_count;
  END IF;
END $$;

-- Paso 2: Agregar constraint UNIQUE
-- Nota: NULL valores en active_membership_id no participan en la unicidad.
-- Una sesión sin contexto (active_membership_id=NULL) no bloqueará otras.
ALTER TABLE vt_session
  ADD CONSTRAINT vt_session_identity_context_unique
    UNIQUE (vt_identity_id, active_membership_id);

-- Paso 3: Documentar el cambio
COMMENT ON CONSTRAINT vt_session_identity_context_unique ON vt_session IS
  'Una persona (vt_identity_id) + contexto (active_membership_id) = máximo 1 sesión activa. '
  'NULL en active_membership_id es permitido (sesión sin contexto elegido, WF-02). '
  'Sincronizado con spec S-003 (cambio de contexto). T-01 #202.';

COMMIT;
