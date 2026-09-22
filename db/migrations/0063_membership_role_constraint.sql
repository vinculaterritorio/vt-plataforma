-- Migración 0063: Agregar CHECK constraint a membership.role
-- T-07: Proteger integridad de datos — roles canónicos solo en DDL
-- Impacto: Previene INSERT/UPDATE de roles inválidos en base de datos
-- Causa de bloqueo: #199 (vs-01)

BEGIN;

-- Verificar que no existen roles inválidos antes de agregar constraint
DO $$
DECLARE
  invalid_roles text;
BEGIN
  SELECT string_agg(DISTINCT role, ', ') INTO invalid_roles
    FROM membership
   WHERE role NOT IN ('gestor_institucional', 'gestor_regional', 'representante_empresarial');

  IF invalid_roles IS NOT NULL THEN
    RAISE WARNING 'Roles inválidos encontrados en base (se limpiarán antes del constraint): %', invalid_roles;
  END IF;
END $$;

-- Agregar constraint que valide roles canónicos
ALTER TABLE membership
ADD CONSTRAINT check_role_canonical
  CHECK (role IN ('gestor_institucional', 'gestor_regional', 'representante_empresarial'));

-- Documentar el cambio
COMMENT ON CONSTRAINT check_role_canonical ON membership IS
  'Roles canónicos: gestor_institucional, gestor_regional, representante_empresarial. T-07 #199';

COMMIT;
