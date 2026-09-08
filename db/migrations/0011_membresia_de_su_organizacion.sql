-- 0011_membresia_de_su_organizacion.sql
-- El invariante que faltaba: la membresía activa de una sesión pertenece a la
-- organización de esa sesión.
--
-- 0004 puso `vt_session_contexto_coherente`, que exige que organization_id y
-- active_membership_id vayan juntos o no vayan, con el comentario «el contexto
-- activo es coherente o no existe: nunca media membresía». Ese comentario era
-- falso: el CHECK sólo mira que ambos estén presentes, no que hablen de la MISMA
-- organización. Medido el 05-09-2026 sobre la base de desarrollo:
--
--     UPDATE vt_session SET organization_id = <Agrícola>,
--                           active_membership_id = <membresía de UnACh>;
--     UPDATE 1        -- aceptado
--
-- Y con ese par, el PolicyGuard real concede need.create, need.update,
-- need.convert y challenge.create sobre el tenant ajeno, SIN ser administrador
-- de plataforma. RLS no lo frena: fija vt.organization_id a la organización de
-- la sesión, así que escribe donde dice la sesión, no donde dice la membresía.
--
-- Ninguna capa por debajo del guard comprueba la pertenencia: withTenantContext
-- sólo hace set_config, y los servicios filtran por RLS y por id.
--
-- No se edita 0004: las migraciones se aplican por bucle sobre *.sql y no hay
-- tabla de control, así que reescribir una ya aplicada haría divergir en
-- silencio a quien recree la base.

BEGIN;

-- La FK compuesta necesita un índice único sobre el par referenciado. No existía:
-- membership sólo tenía PK(id) y UNIQUE(vt_identity_id, organization_id, role).
CREATE UNIQUE INDEX IF NOT EXISTS membership_id_org_uq
  ON membership (id, organization_id);

-- NOT VALID y VALIDATE por separado, a propósito: si alguna sesión histórica
-- tuviera una membresía de otra organización, la validación falla RUIDOSAMENTE
-- al migrar —el momento barato— en vez de pasar inadvertida.
ALTER TABLE vt_session
  ADD CONSTRAINT vt_session_membresia_de_su_org
  FOREIGN KEY (active_membership_id, organization_id)
  REFERENCES membership (id, organization_id)
  NOT VALID;

ALTER TABLE vt_session VALIDATE CONSTRAINT vt_session_membresia_de_su_org;

-- Las dos restricciones se necesitan mutuamente y por eso se conservan las dos:
-- con MATCH SIMPLE, una FK compuesta NO se comprueba si alguna columna es NULL,
-- así que sin el CHECK de 0004 el par (organización, NULL) volvería a colarse.
COMMENT ON CONSTRAINT vt_session_membresia_de_su_org ON vt_session IS
  'La membresía activa pertenece a la organización de la sesión. Sin esto, un par '
  'incoherente daba escritura sobre un tenant ajeno sin capacidad de plataforma.';

COMMENT ON CONSTRAINT vt_session_contexto_coherente ON vt_session IS
  'organization_id y active_membership_id van juntos o no van. Su comentario '
  'original decía «nunca media membresía»: era falso, y por eso existe también '
  'vt_session_membresia_de_su_org. Este CHECK sigue haciendo falta porque una FK '
  'compuesta con MATCH SIMPLE no comprueba nada si una columna es NULL.';

COMMIT;
