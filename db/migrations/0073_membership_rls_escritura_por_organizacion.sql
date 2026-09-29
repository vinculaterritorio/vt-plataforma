-- 0073_membership_rls_escritura_por_organizacion.sql
-- #254 (P1): `membership` no tenía RLS. Medido el 29-09-2026 sobre una base
-- desechable con las 63 migraciones: como `vt_app_runtime`, con el contexto de
-- la organización 01, `UPDATE membership ... WHERE organization_id = <04>` dio
-- UPDATE 1. Lo único que lo impedía era el `WHERE organization_id` de la API; en
-- la base no había barrera (ADR-042 pide dos capas independientes).
--
-- Requisitos: VT-SEC-TEN-001, VT-SEC-TEN-004 (aislamiento), VT-IAM-RF-003
-- (membresía identidad-organización-rol). Decisión y alternativas: ADR-076.
--
-- ─── QUÉ SE HACE ────────────────────────────────────────────────────────────
-- ENABLE + FORCE, con las políticas PARTIDAS POR OPERACIÓN (mismo patrón que
-- `organization_cobertura`, 0062):
--
--   · INSERT, UPDATE y DELETE: sólo en la organización del contexto
--     (`vt_current_org()`), con USING y WITH CHECK. Sin contexto, cero filas o
--     rechazo: fallo seguro, como el resto de tablas de inquilino.
--   · SELECT: abierto, `USING (true)`.
--
-- ─── POR QUÉ LA LECTURA QUEDA ABIERTA ───────────────────────────────────────
-- `membership` es el plano de identidad (ADR-045): responde «en qué
-- organizaciones puede trabajar esta persona», y esa pregunta se hace ANTES de
-- que exista un inquilino y, a veces, a través de varios. Caminos medidos:
--
--   · resolución de la sesión en cada petición, sin contexto de base
--     (auth/session.store.ts, PROYECCION: JOIN active_membership y subconsulta
--     por identidad);
--   · lista de contextos para elegir organización (context.controller.ts,
--     membresiasVigentes), sin contexto;
--   · proyectos multi-institucionales, CON el contexto de la dueña, leyendo
--     membresías de co-ejecutoras (project.service.ts agregarMiembro /
--     listarMiembros / listarCandidatos, RF-004);
--   · reuniones con participantes de otra organización (meeting.service.ts);
--   · consola de plataforma (platform-admin.repository.ts listPersonsAll,
--     admin.service.ts) y derecho de acceso del titular (datos-personales).
--
-- Una política de lectura por inquilino deja todos esos caminos en CERO FILAS
-- Y SIN ERROR —«no hay nadie»—, que es la forma más cara de romper algo. No
-- existe hoy un GUC de identidad (`vt.identity_id`, que meeting.service.ts ya
-- echa en falta) con el que acotar la lectura a «lo mío»; crearlo exige
-- convertir en transacción la resolución de sesión de cada petición, que
-- context.controller.ts documenta como un cambio de orden de bloqueos que hay
-- que volver a medir con concurrencia. Queda registrado como vacío en ADR-076.
--
-- La exposición de lectura no crece: `person`, `vt_identity` y `organization`
-- ya eran legibles por el runtime sin RLS (0003), y `membership` también.
--
-- ─── QUÉ CAMBIA PARA QUIEN ESCRIBE ──────────────────────────────────────────
-- Toda escritura necesita el contexto de la organización AFECTADA. El dueño de
-- la tabla (vt_migrator) no es superusuario y FORCE lo alcanza también: los
-- seeds y fixtures que escriben membresías fijan `vt.organization_id` antes,
-- igual que ya hacían con `need` (seed-dev.sql).
--
-- Las comprobaciones de clave foránea (vt_session → membership,
-- project_member → membership, ...) no pasan por RLS: PostgreSQL las ejecuta
-- sin políticas. El trigger `membership_vuelve_y_cierra_traspaso` (0046) sigue
-- igual: escribe en `membership_substitution`, no en `membership`.
--
-- Idempotente: DROP POLICY IF EXISTS antes de cada CREATE; ENABLE/FORCE lo son.

BEGIN;

ALTER TABLE membership ENABLE ROW LEVEL SECURITY;
ALTER TABLE membership FORCE  ROW LEVEL SECURITY;

DROP POLICY IF EXISTS membership_se_lee_en_el_plano_de_identidad ON membership;
CREATE POLICY membership_se_lee_en_el_plano_de_identidad ON membership
  FOR SELECT USING (true);

DROP POLICY IF EXISTS membership_se_crea_en_su_organizacion ON membership;
CREATE POLICY membership_se_crea_en_su_organizacion ON membership
  FOR INSERT WITH CHECK (organization_id = vt_current_org());

DROP POLICY IF EXISTS membership_se_cambia_en_su_organizacion ON membership;
CREATE POLICY membership_se_cambia_en_su_organizacion ON membership
  FOR UPDATE
  USING      (organization_id = vt_current_org())
  WITH CHECK (organization_id = vt_current_org());

-- El runtime no tiene DELETE (0005: una membresía se revoca, no se borra). La
-- política existe para el dueño de la tabla, al que FORCE también alcanza.
DROP POLICY IF EXISTS membership_se_borra_en_su_organizacion ON membership;
CREATE POLICY membership_se_borra_en_su_organizacion ON membership
  FOR DELETE USING (organization_id = vt_current_org());

COMMENT ON TABLE membership IS
  'Membresía identidad-organización-rol (VT-IAM-RF-003). RLS desde 0073 (#254, ADR-076): '
  'se LEE sin filtro de inquilino (plano de identidad: sesión, elección de contexto, '
  'proyectos multi-institucionales, plataforma) y se ESCRIBE sólo en la organización '
  'del contexto. Jamás DELETE desde runtime (0005).';

COMMIT;
