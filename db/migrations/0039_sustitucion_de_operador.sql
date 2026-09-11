-- =============================================================================
-- 0039 — Sustituir a quien ocupa un puesto, sin pérdida de continuidad.
--
-- VT-M01-RF-009, P0. El último de los dieciséis que quedaba sin cerrar.
--
-- ------------------------------------------------------- LA ACEPTACIÓN, ENTERA
--
-- `VT-US-0014` pide cinco cosas, y `VT-TST-P0-004` las mide:
--
--   1. «exige designar sucesor ANTES de revocar al saliente»
--   2. «los objetos y procesos en curso quedan reasignados sin interrupción»
--   3. «el saliente pierde acceso de forma inmediata»
--   4. «la atribución histórica de sus acciones se conserva»
--   5. «la operación queda auditada con motivo y ambos actores»
--
-- ------------------------------------------- QUÉ SIGNIFICA «REASIGNAR» AQUÍ
--
-- Medido sobre el esquema antes de escribir nada: de las 49 claves foráneas que
-- apuntan a `vt_identity` o a `person`, **ninguna es de asignación**. Todas son
-- de AUTORÍA —`created_by`, `published_by`, `reviewed_by`, `verified_by`,
-- `actor_identity`— o de SUJETO —`capability.subject_person_id`,
-- `internship_application.applicant_person_id`—. No existe un `assigned_to` en
-- ninguna parte.
--
-- Eso no es un hueco: es el modelo. En este producto la responsabilidad no vive
-- en la fila, vive en el ÁMBITO —`membership` y `role_grant`—. Así que reasignar
-- es traspasar el ámbito, y no tocar ni una fila de trabajo.
--
-- Y es lo único que puede ser, porque el criterio 4 dice lo contrario del 2 si
-- se leen mal: reescribir `created_by` para «reasignar» borraría quién hizo qué.
-- Los dos criterios se cumplen a la vez precisamente porque la responsabilidad y
-- la autoría viven en sitios distintos.
--
-- ------------------------------------------------ POR QUÉ UNA TABLA Y NO UN LOG
--
-- El criterio 5 pide MOTIVO, y un motivo es texto libre. `audit_event.detail`
-- admite «sólo IDs y códigos» a propósito (data/privacidad.md §2): meter ahí
-- texto escrito por una persona es meter PII en la bitácora. En este repositorio
-- el motivo siempre vive en una columna del dominio —`role_grant.reason`,
-- `funding_prescreen.rationale`, `knowledge_asset.publication_rationale`— y ésta
-- es la suya. Además convierte la sustitución en un ACTO con historia
-- consultable, y no en una línea de registro.
--
-- ------------------------------------------------- LO QUE IMPONE EL MOTOR
--
-- Las dos claves foráneas COMPUESTAS son el corazón de esto. Obligan a que las
-- dos membresías estén en la MISMA organización y tengan el MISMO rol: es la
-- definición de «el mismo puesto», y no depende de que un servicio se acuerde de
-- comprobarlo. Sin ellas, «sustituir» podría poner a alguien de otro rol o de
-- otra organización y el registro diría que hubo continuidad.
--
-- El criterio 1 —sucesor antes de revocar— lo garantiza la clave foránea junto
-- con la transacción: la fila de sustitución no se puede escribir si la
-- membresía del sucesor no existe ya. Si algo falla, no se revoca a nadie.
--
-- Ejecutar como vt_migrator.
-- =============================================================================

BEGIN;

-- Necesaria para las claves foráneas compuestas de abajo. No cambia nada de lo
-- que `membership` ya garantizaba: `id` ya era único por sí solo.
ALTER TABLE membership DROP CONSTRAINT IF EXISTS membership_puesto;
ALTER TABLE membership ADD  CONSTRAINT membership_puesto
  UNIQUE (id, organization_id, role);

CREATE TABLE IF NOT EXISTS membership_substitution (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organization(id),

  outgoing_membership_id  uuid NOT NULL,
  successor_membership_id uuid NOT NULL,

  -- El puesto, congelado en el momento del traspaso. Aunque mañana cambie el
  -- rol de cualquiera de las dos membresías, el registro sigue diciendo qué
  -- puesto se traspasó.
  role            text NOT NULL,

  -- Criterio 5. Texto libre y obligatorio: una sustitución sin motivo escrito
  -- es una revocación disfrazada.
  reason          text NOT NULL,

  -- El tercer actor: quien EJECUTA. Los otros dos son las dos membresías.
  performed_by    uuid REFERENCES vt_identity(id),
  performed_at    timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT sustitucion_motivo_no_vacio CHECK (length(btrim(reason)) > 0),
  CONSTRAINT sustitucion_no_es_a_si_misma
    CHECK (outgoing_membership_id <> successor_membership_id),

  -- Un puesto se traspasa UNA vez. La siguiente sustitución es la de la
  -- membresía del sucesor, que es otra fila.
  CONSTRAINT sustitucion_una_por_saliente UNIQUE (outgoing_membership_id)
);

-- «El mismo puesto», impuesto. Las dos membresías, en la misma organización y
-- con el mismo rol; y la organización de la fila es la de las dos.
ALTER TABLE membership_substitution
  DROP CONSTRAINT IF EXISTS sustitucion_saliente_es_del_puesto;
ALTER TABLE membership_substitution
  ADD  CONSTRAINT sustitucion_saliente_es_del_puesto
  FOREIGN KEY (outgoing_membership_id, organization_id, role)
  REFERENCES membership (id, organization_id, role);

ALTER TABLE membership_substitution
  DROP CONSTRAINT IF EXISTS sustitucion_sucesor_es_del_puesto;
ALTER TABLE membership_substitution
  ADD  CONSTRAINT sustitucion_sucesor_es_del_puesto
  FOREIGN KEY (successor_membership_id, organization_id, role)
  REFERENCES membership (id, organization_id, role);

CREATE INDEX IF NOT EXISTS sustitucion_organizacion_idx
  ON membership_substitution (organization_id, performed_at DESC);

ALTER TABLE membership_substitution ENABLE ROW LEVEL SECURITY;
ALTER TABLE membership_substitution FORCE  ROW LEVEL SECURITY;

DROP POLICY IF EXISTS membership_substitution_tenant_isolation ON membership_substitution;
CREATE POLICY membership_substitution_tenant_isolation ON membership_substitution
  USING      (organization_id = vt_current_org())
  WITH CHECK (organization_id = vt_current_org());

-- Sin UPDATE y sin DELETE: una sustitución ocurrió. Editarla o borrarla
-- reescribiría la historia que el criterio 4 manda conservar.
GRANT SELECT, INSERT ON membership_substitution TO vt_app_runtime;

COMMIT;
