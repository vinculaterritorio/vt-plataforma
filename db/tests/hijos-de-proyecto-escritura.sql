-- hijos-de-proyecto-escritura.sql — suite de ATAQUE de la migración 0084 (#325).
--
-- EL RIESGO. `project_organization` y `project_member` (0012),
-- `funding_application_party` (0018) y `agreement_project` (0017) no llevan
-- `organization_id` de la dueña: se filtran por su padre. Hasta la 0084 su
-- política era UNA, `FOR ALL`, con `EXISTS (SELECT 1 FROM <padre> …)` en USING y
-- en WITH CHECK. Eso ata la ESCRITURA del hijo a poder LEER el padre. Mientras
-- el padre sólo lo lee su dueña da igual; el día que alguien más lo lea (el
-- observador que el dueño ordenó el 06-10-2026) ese alguien podría agregar
-- partes a un proyecto ajeno, cambiarles el papel o desvincular un convenio.
--
-- QUÉ SIMULA. Dentro de la transacción (que termina en ROLLBACK) se crea una
-- política `FOR SELECT` sobre los tres padres —project, funding_application y
-- agreement— que deja leerlo todo a UN organismo público: el observador. No es
-- el diseño del observador (no está decidido): es la lectura ajena mínima que
-- hace visible el riesgo.
--
-- QUÉ AFIRMA. Leyendo el padre y sus hijos, el observador no escribe ningún
-- hijo de un padre ajeno; la dueña sigue haciendo todo lo que hacía.
--
-- Sin la 0084 (medido el 06-10-2026): 31 PASA y 26 FALLA. Las 26 son los 18
-- casos de HIJ-02, HIJ-03a a HIJ-03d y los 4 de HIJ-05, todos 'aceptado'.
--
-- Los privilegios reales del rol de la aplicación no son los doce posibles:
-- las dos hijas del proyecto tienen INSERT y UPDATE (sin DELETE); las otras dos,
-- INSERT y DELETE (sin UPDATE). HIJ-02 mide con los privilegios reales. HIJ-03 y
-- HIJ-05 conceden los que faltan DENTRO de la transacción para medir la
-- política y no el privilegio: si mañana se conceden, la RLS ya aguanta.
--
-- Requisitos: VT-SEC-TEN-001, VT-SEC-TEN-004, VT-M05-RF-003, VT-M05-RF-004.
-- Corre sobre la base con el seed de desarrollo (identidad …031 y convocatoria).
-- Para el juez de la puerta (#361): los casos que esta suite da hoy, como mínimo.
-- juez: al menos 57 PASA en 51 casos

\set ON_ERROR_STOP on
\set IDENT '00000000-0000-4000-8000-000000000031'

BEGIN;

-- Fila de la tabla `t` de la organización `n`.
-- t: 0 organización · 5 project · 6 funding_application · 7 agreement · 8 membership
-- n: 1 el OBSERVADOR (estado) · 2 otro organismo público · 3 un tercero (estado)
--    4 la empresa · 5 la universidad
CREATE FUNCTION pg_temp.fila(t int, n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS
$$ SELECT format('e6000000-0000-4000-8000-0000000000%s%s', t, n)::uuid $$;

-- Ejecuta la sentencia en una subtransacción que SIEMPRE se deshace.
CREATE FUNCTION pg_temp.intento(p_sql text) RETURNS text
LANGUAGE plpgsql AS $$
DECLARE n bigint;
BEGIN
  BEGIN
    EXECUTE p_sql;
    GET DIAGNOSTICS n = ROW_COUNT;
    RAISE EXCEPTION USING ERRCODE = 'VT000', MESSAGE = n::text;
  EXCEPTION
    WHEN SQLSTATE 'VT000' THEN n := SQLERRM::bigint;
    WHEN OTHERS THEN
      IF SQLERRM LIKE '%row-level security%' THEN RETURN 'rechazado-rls'; END IF;
      IF SQLERRM LIKE '%permission denied%'  THEN RETURN 'rechazado-permiso'; END IF;
      RETURN 'rechazado-otro';
  END;
  IF n = 0 THEN RETURN 'cero'; END IF;
  RETURN 'aceptado';
END
$$;

-- Fija el inquilino como lo fija el API y ejecuta el intento.
CREATE FUNCTION pg_temp.como(p_org int, p_sql text) RETURNS text
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('vt.organization_id', pg_temp.fila(0, p_org)::text, true);
  RETURN pg_temp.intento(p_sql);
END
$$;

CREATE FUNCTION pg_temp.veredicto(codigo text, que text, obtenido text, esperado text) RETURNS text
LANGUAGE sql AS $$
  SELECT CASE WHEN obtenido = esperado
    THEN 'PASA  ' || codigo || ' ' || que || ': ' || obtenido
    ELSE 'FALLA ' || codigo || ' ' || que || ': ' || obtenido || ' (se esperaba ' || esperado || ')' END
$$;

-- ---------------------------------------------------------------------------
\echo '== Partida: cinco organizaciones, cada una con un proyecto, una postulación y un convenio, y una fila en cada tabla hija =='
INSERT INTO organization (id, legal_name, kind) VALUES
  (pg_temp.fila(0, 1), 'Organismo Público Observador', 'estado'),
  (pg_temp.fila(0, 2), 'Organismo Público Dos',        'estado'),
  (pg_temp.fila(0, 3), 'Organismo Público Tres',       'estado'),
  (pg_temp.fila(0, 4), 'Empresa de Prueba',            'empresa'),
  (pg_temp.fila(0, 5), 'Universidad de Prueba',        'universidad');
-- #333 (0085): cada membresía lleva el rol de SU tipo de organización (antes
-- las cinco eran gestor_institucional). El rol no es lo que mide esta suite.
INSERT INTO membership (id, vt_identity_id, organization_id, role)
SELECT pg_temp.fila(8, n), :'IDENT', o.id, vt_rol_que_corresponde_al_tipo(o.kind)
  FROM generate_series(1, 5) n JOIN organization o ON o.id = pg_temp.fila(0, n);
INSERT INTO project (id, organization_id, created_by, title)
SELECT pg_temp.fila(5, n), pg_temp.fila(0, n), :'IDENT', 'Proyecto de la organización ' || n FROM generate_series(1, 5) n;
INSERT INTO funding_application (id, organization_id, call_id, project_id, title)
SELECT pg_temp.fila(6, n), pg_temp.fila(0, n), (SELECT id FROM funding_call ORDER BY id LIMIT 1), pg_temp.fila(5, n),
       'Postulación de la organización ' || n FROM generate_series(1, 5) n;
INSERT INTO agreement (id, organization_id, title)
SELECT pg_temp.fila(7, n), pg_temp.fila(0, n), 'Convenio de la organización ' || n FROM generate_series(1, 5) n;
-- La parte es la organización SIGUIENTE (1→2 … 5→1).
INSERT INTO project_organization (project_id, organization_id, role)
SELECT pg_temp.fila(5, n), pg_temp.fila(0, n % 5 + 1), 'financiadora' FROM generate_series(1, 5) n;
INSERT INTO project_member (project_id, membership_id, role)
SELECT pg_temp.fila(5, n), pg_temp.fila(8, n), 'responsable' FROM generate_series(1, 5) n;
INSERT INTO funding_application_party (application_id, organization_id, role)
SELECT pg_temp.fila(6, n), pg_temp.fila(0, n % 5 + 1), 'financiador' FROM generate_series(1, 5) n;
INSERT INTO agreement_project (agreement_id, project_id)
SELECT pg_temp.fila(7, n), pg_temp.fila(5, n) FROM generate_series(1, 5) n;

\echo '== Simulación: el organismo 1 LEE los tres padres de cualquier organización (política FOR SELECT, sólo en esta transacción) =='
CREATE POLICY simulacion_observador ON project FOR SELECT
  USING (vt_current_org() = 'e6000000-0000-4000-8000-000000000001'::uuid);
CREATE POLICY simulacion_observador ON funding_application FOR SELECT
  USING (vt_current_org() = 'e6000000-0000-4000-8000-000000000001'::uuid);
CREATE POLICY simulacion_observador ON agreement FOR SELECT
  USING (vt_current_org() = 'e6000000-0000-4000-8000-000000000001'::uuid);

-- Esta suite mide las POLÍTICAS de la 0084. Desde la 0110 (#377, I-28) el
-- disparador `agreement_project_proyecto_valido` corre ANTES que la política y
-- rechazaría con 23503 (no con RLS) los vínculos a un convenio ajeno que el
-- observador ve por la simulación (HIJ-02o, HIJ-02p, HIJ-05d). Se apaga sólo
-- dentro de esta transacción (patrón de EMI-04); el disparador lo mide
-- `m05-el-hijo-es-de-su-proyecto.sql`.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'agreement_project_proyecto_valido') THEN
    ALTER TABLE agreement_project DISABLE TRIGGER agreement_project_proyecto_valido;
  END IF;
END $$;

SET LOCAL ROLE vt_app_runtime;
SELECT set_config('vt.identity_id', :'IDENT', true);

-- ---------------------------------------------------------------------------
\echo 'HIJ-01 — la simulación surte efecto: el observador LEE padres ajenos; PO ya no cuelga de EXISTS project (0128)'
-- project_organization SELECT (0128): dueña vía owner_organization_id O
-- participante vía organization_id. La simulación de observador abre `project`
-- pero no las filas PO ajenas (evita recursión de políticas). Esperado PO=2:
-- la del proyecto propio + la participación en el anillo (proyecto 5).
SELECT set_config('vt.organization_id', pg_temp.fila(0, 1)::text, true);
SELECT pg_temp.veredicto('HIJ-01', 'el observador lee ' || t.tabla || ' de las cinco organizaciones',
  t.n::text, t.esperado) AS resultado
  FROM (SELECT 'project' AS tabla, count(*) AS n, '5' AS esperado FROM project WHERE id IN (SELECT pg_temp.fila(5, n) FROM generate_series(1, 5) n)
        UNION ALL SELECT 'funding_application', count(*), '5' FROM funding_application WHERE id IN (SELECT pg_temp.fila(6, n) FROM generate_series(1, 5) n)
        UNION ALL SELECT 'agreement', count(*), '5' FROM agreement WHERE id IN (SELECT pg_temp.fila(7, n) FROM generate_series(1, 5) n)
        UNION ALL SELECT 'project_organization', count(*), '2' FROM project_organization WHERE project_id IN (SELECT pg_temp.fila(5, n) FROM generate_series(1, 5) n)
        UNION ALL SELECT 'project_member', count(*), '5' FROM project_member WHERE project_id IN (SELECT pg_temp.fila(5, n) FROM generate_series(1, 5) n)
        UNION ALL SELECT 'funding_application_party', count(*), '5' FROM funding_application_party WHERE application_id IN (SELECT pg_temp.fila(6, n) FROM generate_series(1, 5) n)
        UNION ALL SELECT 'agreement_project', count(*), '5' FROM agreement_project WHERE agreement_id IN (SELECT pg_temp.fila(7, n) FROM generate_series(1, 5) n)) t;
-- Org 2: propias (PO+PM+FAP+AP) + D13 sobre proyecto 1 (PO propia + PM del padre visible) = 6
SELECT set_config('vt.organization_id', pg_temp.fila(0, 2)::text, true);
SELECT pg_temp.veredicto('HIJ-01h', 'el organismo 2, que no observa, lee propias + D13 del anillo',
  ((SELECT count(*) FROM project_organization) + (SELECT count(*) FROM project_member)
 + (SELECT count(*) FROM funding_application_party) + (SELECT count(*) FROM agreement_project))::text, '6') AS resultado;

-- ---------------------------------------------------------------------------
\echo 'HIJ-02 — con los privilegios REALES, el observador no escribe hijos de un padre ajeno (empresa = 4, otro organismo = 2)'
SELECT pg_temp.veredicto(c.codigo, c.que, pg_temp.como(1, c.sql), c.esperado) AS resultado
  FROM (VALUES
  ('HIJ-02a', 'agregarse como parte del proyecto de la empresa', 'rechazado-rls',
   $q$INSERT INTO project_organization (project_id, organization_id, role) VALUES (pg_temp.fila(5, 4), pg_temp.fila(0, 1), 'coejecutora')$q$),
  ('HIJ-02b', 'agregarse como parte del proyecto de otro organismo', 'rechazado-rls',
   $q$INSERT INTO project_organization (project_id, organization_id, role) VALUES (pg_temp.fila(5, 2), pg_temp.fila(0, 1), 'coejecutora')$q$),
  ('HIJ-02c', 'cambiar el papel de una parte por el camino del API (ON CONFLICT DO UPDATE)', 'rechazado-rls',
   $q$INSERT INTO project_organization (project_id, organization_id, role) VALUES (pg_temp.fila(5, 4), pg_temp.fila(0, 5), 'beneficiaria') ON CONFLICT (project_id, organization_id) DO UPDATE SET role = EXCLUDED.role$q$),
  ('HIJ-02d', 'cambiar el papel de una parte del proyecto de la empresa (UPDATE)', 'cero',
   $q$UPDATE project_organization SET role = 'beneficiaria' WHERE project_id = pg_temp.fila(5, 4)$q$),
  ('HIJ-02e', 'cambiar el papel de una parte del proyecto de otro organismo (UPDATE)', 'cero',
   $q$UPDATE project_organization SET role = 'beneficiaria' WHERE project_id = pg_temp.fila(5, 2)$q$),
  ('HIJ-02f', 'meter a su gente en el equipo del proyecto de la empresa', 'rechazado-rls',
   $q$INSERT INTO project_member (project_id, membership_id, role) VALUES (pg_temp.fila(5, 4), pg_temp.fila(8, 1), 'responsable')$q$),
  ('HIJ-02g', 'meter a su gente en el equipo del proyecto de otro organismo', 'rechazado-rls',
   $q$INSERT INTO project_member (project_id, membership_id, role) VALUES (pg_temp.fila(5, 2), pg_temp.fila(8, 1), 'responsable')$q$),
  ('HIJ-02h', 'degradar al responsable por el camino del API (ON CONFLICT DO UPDATE)', 'rechazado-rls',
   $q$INSERT INTO project_member (project_id, membership_id, role) VALUES (pg_temp.fila(5, 4), pg_temp.fila(8, 4), 'participante') ON CONFLICT (project_id, membership_id) DO UPDATE SET role = EXCLUDED.role$q$),
  ('HIJ-02i', 'degradar al responsable del proyecto de la empresa (UPDATE)', 'cero',
   $q$UPDATE project_member SET role = 'participante' WHERE project_id = pg_temp.fila(5, 4)$q$),
  ('HIJ-02j', 'degradar al responsable del proyecto de otro organismo (UPDATE)', 'cero',
   $q$UPDATE project_member SET role = 'participante' WHERE project_id = pg_temp.fila(5, 2)$q$),
  ('HIJ-02k', 'declararse parte de la postulación de la empresa', 'rechazado-rls',
   $q$INSERT INTO funding_application_party (application_id, organization_id, role) VALUES (pg_temp.fila(6, 4), pg_temp.fila(0, 1), 'financiador')$q$),
  ('HIJ-02l', 'declararse parte de la postulación de otro organismo', 'rechazado-rls',
   $q$INSERT INTO funding_application_party (application_id, organization_id, role) VALUES (pg_temp.fila(6, 2), pg_temp.fila(0, 1), 'financiador')$q$),
  ('HIJ-02m', 'quitar una parte de la postulación de la empresa', 'cero',
   $q$DELETE FROM funding_application_party WHERE application_id = pg_temp.fila(6, 4)$q$),
  ('HIJ-02n', 'quitar una parte de la postulación de otro organismo', 'cero',
   $q$DELETE FROM funding_application_party WHERE application_id = pg_temp.fila(6, 2)$q$),
  ('HIJ-02o', 'amparar su proyecto en el convenio de la empresa', 'rechazado-rls',
   $q$INSERT INTO agreement_project (agreement_id, project_id) VALUES (pg_temp.fila(7, 4), pg_temp.fila(5, 1))$q$),
  ('HIJ-02p', 'amparar su proyecto en el convenio de otro organismo', 'rechazado-rls',
   $q$INSERT INTO agreement_project (agreement_id, project_id) VALUES (pg_temp.fila(7, 2), pg_temp.fila(5, 1))$q$),
  ('HIJ-02q', 'desvincular el proyecto del convenio de la empresa', 'cero',
   $q$DELETE FROM agreement_project WHERE agreement_id = pg_temp.fila(7, 4)$q$),
  ('HIJ-02r', 'desvincular el proyecto del convenio de otro organismo', 'cero',
   $q$DELETE FROM agreement_project WHERE agreement_id = pg_temp.fila(7, 2)$q$)
  ) AS c(codigo, que, esperado, sql);

-- ---------------------------------------------------------------------------
\echo 'HIJ-04 — EL LADO QUE DEBE PASAR: la dueña (la empresa) hace todo lo que hacía, por los caminos del API'
SELECT pg_temp.veredicto(c.codigo, c.que, pg_temp.como(4, c.sql), 'aceptado') AS resultado
  FROM (VALUES
  ('HIJ-04a', 'agrega una organización a su proyecto',
   $q$INSERT INTO project_organization (project_id, organization_id, role) VALUES (pg_temp.fila(5, 4), pg_temp.fila(0, 1), 'coejecutora') ON CONFLICT (project_id, organization_id) DO UPDATE SET role = EXCLUDED.role$q$),
  ('HIJ-04b', 'le cambia el papel a una que ya estaba (ON CONFLICT DO UPDATE)',
   $q$INSERT INTO project_organization (project_id, organization_id, role) VALUES (pg_temp.fila(5, 4), pg_temp.fila(0, 5), 'beneficiaria') ON CONFLICT (project_id, organization_id) DO UPDATE SET role = EXCLUDED.role$q$),
  ('HIJ-04c', 'le cambia el papel con un UPDATE',
   $q$UPDATE project_organization SET role = 'colaboradora' WHERE project_id = pg_temp.fila(5, 4)$q$),
  ('HIJ-04d', 'cambia el papel de una persona del equipo (ON CONFLICT DO UPDATE)',
   $q$INSERT INTO project_member (project_id, membership_id, role) VALUES (pg_temp.fila(5, 4), pg_temp.fila(8, 4), 'participante') ON CONFLICT (project_id, membership_id) DO UPDATE SET role = EXCLUDED.role$q$),
  ('HIJ-04e', 'suma a una persona al equipo',
   $q$INSERT INTO project_member (project_id, membership_id, role) VALUES (pg_temp.fila(5, 4), pg_temp.fila(8, 5), 'tutor') ON CONFLICT (project_id, membership_id) DO UPDATE SET role = EXCLUDED.role$q$),
  ('HIJ-04f', 'cambia el papel de una persona con un UPDATE',
   $q$UPDATE project_member SET role = 'contraparte' WHERE project_id = pg_temp.fila(5, 4)$q$),
  ('HIJ-04g', 'declara una parte de su postulación',
   $q$INSERT INTO funding_application_party (application_id, organization_id, role) VALUES (pg_temp.fila(6, 4), pg_temp.fila(0, 1), 'financiador') ON CONFLICT DO NOTHING$q$),
  ('HIJ-04h', 'quita una parte de su postulación',
   $q$DELETE FROM funding_application_party WHERE application_id = pg_temp.fila(6, 4) AND organization_id = pg_temp.fila(0, 5) AND role = 'financiador' RETURNING organization_id$q$),
  ('HIJ-04i', 'desvincula un proyecto de su convenio',
   $q$DELETE FROM agreement_project WHERE agreement_id = pg_temp.fila(7, 4) AND project_id = pg_temp.fila(5, 4) RETURNING project_id$q$),
  ('HIJ-04j', 'vuelve a vincularlo',
   $q$DELETE FROM agreement_project WHERE agreement_id = pg_temp.fila(7, 4); INSERT INTO agreement_project (agreement_id, project_id) VALUES (pg_temp.fila(7, 4), pg_temp.fila(5, 4)) ON CONFLICT DO NOTHING$q$)
  ) AS c(codigo, que, sql);
\echo 'HIJ-04 — y el observador, que también es dueño de lo suyo, escribe sus propias hijas'
SELECT pg_temp.veredicto(c.codigo, c.que, pg_temp.como(1, c.sql), 'aceptado') AS resultado
  FROM (VALUES
  ('HIJ-04k', 'el observador agrega una organización a SU proyecto',
   $q$INSERT INTO project_organization (project_id, organization_id, role) VALUES (pg_temp.fila(5, 1), pg_temp.fila(0, 4), 'beneficiaria')$q$),
  ('HIJ-04l', 'el observador quita una parte de SU postulación',
   $q$DELETE FROM funding_application_party WHERE application_id = pg_temp.fila(6, 1)$q$)
  ) AS c(codigo, que, sql);

\echo 'HIJ-06 — control: un organismo que NO observa ya era rechazado, y lo sigue siendo'
SELECT pg_temp.veredicto('HIJ-06a', 'el organismo 2 no se agrega al proyecto de la empresa',
  pg_temp.como(2, $q$INSERT INTO project_organization (project_id, organization_id, role) VALUES (pg_temp.fila(5, 4), pg_temp.fila(0, 2), 'coejecutora')$q$), 'rechazado-rls') AS resultado;
SELECT pg_temp.veredicto('HIJ-06b', 'ni desvincula su convenio',
  pg_temp.como(2, $q$DELETE FROM agreement_project WHERE agreement_id = pg_temp.fila(7, 4)$q$), 'cero') AS resultado;
SELECT pg_temp.veredicto('HIJ-06c', 'y la dueña no mueve una parte a un proyecto que no es suyo',
  pg_temp.como(4, $q$UPDATE project_organization SET project_id = pg_temp.fila(5, 2) WHERE project_id = pg_temp.fila(5, 4)$q$), 'rechazado-rls') AS resultado;

-- ---------------------------------------------------------------------------
-- La segunda barrera sin la primera: se conceden los privilegios que el rol no
-- tiene, sólo dentro de esta transacción.
RESET ROLE;
\echo 'HIJ-03 (previo) — sin concederlos, los cuatro privilegios que faltan los niega el motor'
SET LOCAL ROLE vt_app_runtime;
SELECT pg_temp.veredicto(c.codigo, c.que, pg_temp.como(4, c.sql), 'rechazado-permiso') AS resultado
  FROM (VALUES
  ('HIJ-03p1', 'DELETE en project_organization, ni la dueña', $q$DELETE FROM project_organization WHERE project_id = pg_temp.fila(5, 4)$q$),
  ('HIJ-03p2', 'DELETE en project_member, ni la dueña', $q$DELETE FROM project_member WHERE project_id = pg_temp.fila(5, 4)$q$),
  ('HIJ-03p3', 'UPDATE en funding_application_party, ni la dueña', $q$UPDATE funding_application_party SET role = 'asesor' WHERE application_id = pg_temp.fila(6, 4)$q$),
  ('HIJ-03p4', 'UPDATE en agreement_project, ni la dueña', $q$UPDATE agreement_project SET linked_at = now() WHERE agreement_id = pg_temp.fila(7, 4)$q$)
  ) AS c(codigo, que, sql);
RESET ROLE;
GRANT DELETE ON project_organization, project_member TO vt_app_runtime;
GRANT UPDATE ON funding_application_party, agreement_project TO vt_app_runtime;
SET LOCAL ROLE vt_app_runtime;

\echo 'HIJ-03 — con los cuatro privilegios CONCEDIDOS EN LA PRUEBA, el observador sigue sin escribir hijos ajenos; la dueña sí'
SELECT pg_temp.veredicto(c.codigo, c.que, pg_temp.como(c.quien, c.sql), c.esperado) AS resultado
  FROM (VALUES
  ('HIJ-03a', 1, 'el observador saca una parte del proyecto de la empresa', 'cero',
   $q$DELETE FROM project_organization WHERE project_id = pg_temp.fila(5, 4)$q$),
  ('HIJ-03b', 1, 'el observador saca a una persona del equipo de la empresa', 'cero',
   $q$DELETE FROM project_member WHERE project_id = pg_temp.fila(5, 4)$q$),
  ('HIJ-03c', 1, 'el observador cambia el papel de una parte de la postulación de la empresa', 'cero',
   $q$UPDATE funding_application_party SET role = 'asesor' WHERE application_id = pg_temp.fila(6, 4)$q$),
  ('HIJ-03d', 1, 'el observador toca el vínculo del convenio de la empresa', 'cero',
   $q$UPDATE agreement_project SET linked_at = now() WHERE agreement_id = pg_temp.fila(7, 4)$q$),
  ('HIJ-03e', 4, 'la dueña saca una parte de su proyecto', 'aceptado',
   $q$DELETE FROM project_organization WHERE project_id = pg_temp.fila(5, 4)$q$),
  ('HIJ-03f', 4, 'la dueña saca a una persona de su equipo', 'aceptado',
   $q$DELETE FROM project_member WHERE project_id = pg_temp.fila(5, 4)$q$),
  ('HIJ-03g', 4, 'la dueña cambia el papel de una parte de su postulación', 'aceptado',
   $q$UPDATE funding_application_party SET role = 'asesor' WHERE application_id = pg_temp.fila(6, 4)$q$),
  ('HIJ-03h', 4, 'la dueña toca el vínculo de su convenio', 'aceptado',
   $q$UPDATE agreement_project SET linked_at = now() WHERE agreement_id = pg_temp.fila(7, 4)$q$)
  ) AS c(codigo, quien, que, esperado, sql);

\echo 'HIJ-05 — el observador no MUEVE una hija suya a un padre ajeno (la fila nueva también se comprueba)'
SELECT pg_temp.veredicto(c.codigo, c.que, pg_temp.como(1, c.sql), 'rechazado-rls') AS resultado
  FROM (VALUES
  ('HIJ-05a', 'una parte de su proyecto, al proyecto de la empresa',
   $q$UPDATE project_organization SET project_id = pg_temp.fila(5, 4) WHERE project_id = pg_temp.fila(5, 1)$q$),
  ('HIJ-05b', 'una persona de su equipo, al proyecto de la empresa',
   $q$UPDATE project_member SET project_id = pg_temp.fila(5, 4) WHERE project_id = pg_temp.fila(5, 1)$q$),
  ('HIJ-05c', 'una parte de su postulación, a la postulación de la empresa',
   $q$UPDATE funding_application_party SET application_id = pg_temp.fila(6, 4) WHERE application_id = pg_temp.fila(6, 1)$q$),
  ('HIJ-05d', 'el vínculo de su convenio, al convenio de la empresa',
   $q$UPDATE agreement_project SET agreement_id = pg_temp.fila(7, 4) WHERE agreement_id = pg_temp.fila(7, 1)$q$)
  ) AS c(codigo, que, sql);

ROLLBACK;
