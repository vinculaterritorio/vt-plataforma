-- =============================================================================
-- 0084 — el hijo de un proyecto, de una postulación o de un convenio lo escribe
--        sólo la organización DUEÑA del padre (#325).
--
-- QUÉ HABÍA. Cuatro tablas no llevan el `organization_id` de la dueña y se
-- filtran por su padre:
--
--   project_organization       → project              (0012)
--   project_member             → project              (0012)
--   funding_application_party  → funding_application  (0018)
--   agreement_project          → agreement            (0017)
--
-- Cada una tenía UNA política, `FOR ALL`, con `EXISTS (SELECT 1 FROM <padre> …)`
-- en USING y en WITH CHECK. Esa subconsulta pasa por la RLS del padre, así que
-- la regla efectiva era: «escribe el hijo quien puede LEER el padre».
--
-- POR QUÉ SE CAMBIA. Hoy el padre sólo lo lee su dueña y las dos reglas
-- coinciden. El dueño ordenó el 06-10-2026 que los actores públicos sean
-- organizaciones independientes y que el gobierno regional OBSERVE. El día que
-- una política de lectura abra un padre a alguien que no es su dueña, ese
-- alguien podría agregar partes a un proyecto ajeno, cambiarles el papel, meter
-- gente en el equipo o desvincular un convenio. Reproducido antes de escribir
-- esto, en `db/tests/hijos-de-proyecto-escritura.sql` con una política FOR
-- SELECT simulada sobre los tres padres: 26 escrituras ajenas aceptadas.
--
-- QUÉ HACE. Parte cada política en cuatro:
--   · lectura (SELECT): IGUAL que hoy, el padre es visible. Quien lea el padre
--     seguirá leyendo sus hijos; decidir si el observador debe ver las partes y
--     el equipo es de quien diseñe su lectura, no de esta migración.
--   · INSERT, UPDATE y DELETE: el padre es visible Y es de `vt_current_org()`.
--
-- QUÉ NO CAMBIA. Lo que hoy puede hacer la dueña (las rutas del API usan
-- INSERT … ON CONFLICT DO UPDATE / DO NOTHING y DELETE … RETURNING: las cuatro
-- políticas las cubren). Los privilegios del rol tampoco: las dos hijas del
-- proyecto siguen sin DELETE y las otras dos sin UPDATE. Las políticas de
-- escritura se crean para los tres comandos igualmente, para que conceder un
-- privilegio mañana no abra nada.
--
-- QUÉ NO ARREGLA (queda escrito, no se decide aquí): el mismo patrón `FOR ALL`
-- con EXISTS sobre el padre sigue en `agreement_organization` (0017),
-- `funding_application_item` y `funding_prescreen_criterion` (0018) y en las
-- hijas de reuniones (0016). No estaban en el encargo.
--
-- LEARN-061. Esta migración NO lee ni toca filas de ninguna tabla: sólo cambia
-- políticas, y su postcondición lee el catálogo. Por eso no necesita
-- `row_security = off`, y no lo lleva. `DROP/CREATE POLICY` exige ser dueño de
-- la tabla: si quien migra no lo es, la primera sentencia aborta y la
-- transacción entera se deshace.
--
-- VUELTA ATRÁS (como dueño de las tablas, en una transacción): borrar las
-- dieciséis políticas de abajo y recrear las cuatro `<tabla>_tenant_isolation`
-- con el texto de 0012, 0017 y 0018.
--
-- Idempotente: DROP POLICY IF EXISTS antes de cada CREATE.
-- =============================================================================

BEGIN;

-- DROP/CREATE POLICY toma ACCESS EXCLUSIVE sobre la tabla. Si alguien la tiene
-- ocupada, se falla pronto en vez de encolar a toda la aplicación detrás.
SET LOCAL lock_timeout = '5s';

-- ------------------------------------------------------ project_organization
DROP POLICY IF EXISTS project_organization_tenant_isolation ON project_organization;

DROP POLICY IF EXISTS project_organization_se_lee_con_su_proyecto ON project_organization;
CREATE POLICY project_organization_se_lee_con_su_proyecto ON project_organization
  FOR SELECT
  USING (EXISTS (SELECT 1 FROM project p WHERE p.id = project_id));

DROP POLICY IF EXISTS project_organization_la_agrega_la_duena ON project_organization;
CREATE POLICY project_organization_la_agrega_la_duena ON project_organization
  FOR INSERT
  WITH CHECK (EXISTS (SELECT 1 FROM project p
                       WHERE p.id = project_id AND p.organization_id = vt_current_org()));

DROP POLICY IF EXISTS project_organization_la_cambia_la_duena ON project_organization;
CREATE POLICY project_organization_la_cambia_la_duena ON project_organization
  FOR UPDATE
  USING      (EXISTS (SELECT 1 FROM project p
                       WHERE p.id = project_id AND p.organization_id = vt_current_org()))
  WITH CHECK (EXISTS (SELECT 1 FROM project p
                       WHERE p.id = project_id AND p.organization_id = vt_current_org()));

DROP POLICY IF EXISTS project_organization_la_quita_la_duena ON project_organization;
CREATE POLICY project_organization_la_quita_la_duena ON project_organization
  FOR DELETE
  USING (EXISTS (SELECT 1 FROM project p
                  WHERE p.id = project_id AND p.organization_id = vt_current_org()));

-- ------------------------------------------------------------ project_member
DROP POLICY IF EXISTS project_member_tenant_isolation ON project_member;

DROP POLICY IF EXISTS project_member_se_lee_con_su_proyecto ON project_member;
CREATE POLICY project_member_se_lee_con_su_proyecto ON project_member
  FOR SELECT
  USING (EXISTS (SELECT 1 FROM project p WHERE p.id = project_id));

DROP POLICY IF EXISTS project_member_lo_agrega_la_duena ON project_member;
CREATE POLICY project_member_lo_agrega_la_duena ON project_member
  FOR INSERT
  WITH CHECK (EXISTS (SELECT 1 FROM project p
                       WHERE p.id = project_id AND p.organization_id = vt_current_org()));

DROP POLICY IF EXISTS project_member_lo_cambia_la_duena ON project_member;
CREATE POLICY project_member_lo_cambia_la_duena ON project_member
  FOR UPDATE
  USING      (EXISTS (SELECT 1 FROM project p
                       WHERE p.id = project_id AND p.organization_id = vt_current_org()))
  WITH CHECK (EXISTS (SELECT 1 FROM project p
                       WHERE p.id = project_id AND p.organization_id = vt_current_org()));

DROP POLICY IF EXISTS project_member_lo_quita_la_duena ON project_member;
CREATE POLICY project_member_lo_quita_la_duena ON project_member
  FOR DELETE
  USING (EXISTS (SELECT 1 FROM project p
                  WHERE p.id = project_id AND p.organization_id = vt_current_org()));

-- ------------------------------------------------- funding_application_party
DROP POLICY IF EXISTS funding_application_party_tenant_isolation ON funding_application_party;

DROP POLICY IF EXISTS funding_application_party_se_lee_con_su_postulacion ON funding_application_party;
CREATE POLICY funding_application_party_se_lee_con_su_postulacion ON funding_application_party
  FOR SELECT
  USING (EXISTS (SELECT 1 FROM funding_application a WHERE a.id = application_id));

DROP POLICY IF EXISTS funding_application_party_la_agrega_la_duena ON funding_application_party;
CREATE POLICY funding_application_party_la_agrega_la_duena ON funding_application_party
  FOR INSERT
  WITH CHECK (EXISTS (SELECT 1 FROM funding_application a
                       WHERE a.id = application_id AND a.organization_id = vt_current_org()));

DROP POLICY IF EXISTS funding_application_party_la_cambia_la_duena ON funding_application_party;
CREATE POLICY funding_application_party_la_cambia_la_duena ON funding_application_party
  FOR UPDATE
  USING      (EXISTS (SELECT 1 FROM funding_application a
                       WHERE a.id = application_id AND a.organization_id = vt_current_org()))
  WITH CHECK (EXISTS (SELECT 1 FROM funding_application a
                       WHERE a.id = application_id AND a.organization_id = vt_current_org()));

DROP POLICY IF EXISTS funding_application_party_la_quita_la_duena ON funding_application_party;
CREATE POLICY funding_application_party_la_quita_la_duena ON funding_application_party
  FOR DELETE
  USING (EXISTS (SELECT 1 FROM funding_application a
                  WHERE a.id = application_id AND a.organization_id = vt_current_org()));

-- --------------------------------------------------------- agreement_project
-- El padre que manda es el CONVENIO, como en 0017. Que el proyecto vinculado
-- sea propio o legible no lo comprueba esta política ni la anterior.
DROP POLICY IF EXISTS agreement_project_tenant_isolation ON agreement_project;

DROP POLICY IF EXISTS agreement_project_se_lee_con_su_convenio ON agreement_project;
CREATE POLICY agreement_project_se_lee_con_su_convenio ON agreement_project
  FOR SELECT
  USING (EXISTS (SELECT 1 FROM agreement a WHERE a.id = agreement_id));

DROP POLICY IF EXISTS agreement_project_lo_vincula_la_duena ON agreement_project;
CREATE POLICY agreement_project_lo_vincula_la_duena ON agreement_project
  FOR INSERT
  WITH CHECK (EXISTS (SELECT 1 FROM agreement a
                       WHERE a.id = agreement_id AND a.organization_id = vt_current_org()));

DROP POLICY IF EXISTS agreement_project_lo_cambia_la_duena ON agreement_project;
CREATE POLICY agreement_project_lo_cambia_la_duena ON agreement_project
  FOR UPDATE
  USING      (EXISTS (SELECT 1 FROM agreement a
                       WHERE a.id = agreement_id AND a.organization_id = vt_current_org()))
  WITH CHECK (EXISTS (SELECT 1 FROM agreement a
                       WHERE a.id = agreement_id AND a.organization_id = vt_current_org()));

DROP POLICY IF EXISTS agreement_project_lo_desvincula_la_duena ON agreement_project;
CREATE POLICY agreement_project_lo_desvincula_la_duena ON agreement_project
  FOR DELETE
  USING (EXISTS (SELECT 1 FROM agreement a
                  WHERE a.id = agreement_id AND a.organization_id = vt_current_org()));

-- ------------------------------------------------------------ postcondición
-- Aborta —y deshace todo— si alguna de las cuatro conserva una política FOR
-- ALL, si le falta o le sobra una política por comando, si alguna quedó
-- RESTRICTIVE, o si perdió ENABLE o FORCE ROW LEVEL SECURITY. Lee el catálogo,
-- no filas.
DO $$
DECLARE
  t text;
  n_all int; n_total int; n_cmds int; n_restr int;
  rls boolean; forzada boolean;
BEGIN
  FOREACH t IN ARRAY ARRAY['project_organization', 'project_member',
                           'funding_application_party', 'agreement_project'] LOOP
    SELECT count(*) FILTER (WHERE polcmd = '*'),
           count(*),
           count(DISTINCT polcmd) FILTER (WHERE polcmd IN ('r', 'a', 'w', 'd')),
           count(*) FILTER (WHERE NOT polpermissive)
      INTO n_all, n_total, n_cmds, n_restr
      FROM pg_policy
     WHERE polrelid = ('public.' || t)::regclass;
    SELECT relrowsecurity, relforcerowsecurity INTO rls, forzada
      FROM pg_class WHERE oid = ('public.' || t)::regclass;

    IF n_all <> 0 THEN
      RAISE EXCEPTION '0084: % conserva % política(s) FOR ALL', t, n_all;
    END IF;
    IF n_total <> 4 OR n_cmds <> 4 OR n_restr <> 0 THEN
      RAISE EXCEPTION '0084: % debería tener 4 políticas permisivas, una por comando; tiene % (% comandos distintos, % restrictivas)',
        t, n_total, n_cmds, n_restr;
    END IF;
    IF NOT (rls AND forzada) THEN
      RAISE EXCEPTION '0084: % no tiene ENABLE y FORCE ROW LEVEL SECURITY', t;
    END IF;
  END LOOP;
END
$$;

COMMIT;
