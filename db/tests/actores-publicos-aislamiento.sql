-- actores-publicos-aislamiento.sql — suite de CARACTERIZACIÓN (#325).
--
-- El dueño ordenó el 06-10-2026 que los actores públicos sean ORGANIZACIONES
-- `kind = 'estado'` independientes (no roles) y que el gobierno regional sólo
-- observe. Antes de abrir ninguna lectura ajena hace falta un suelo: hoy una
-- organización `estado` no ve ni escribe NADA de otra organización, sea empresa,
-- universidad u otra `estado`. Esta suite fija ese suelo. Quien abra una lectura
-- (el futuro observador) la pondrá en rojo, y tendrá que decir aquí qué fila
-- pasa a verse y por qué.
--
-- No ataca una migración: caracteriza las políticas de 0003, 0012, 0014, 0017 y
-- 0018 tal como están. Requisitos: VT-SEC-TEN-001, VT-SEC-TEN-004.
--
-- Corre sobre la base con el seed de desarrollo (usa su identidad …031 y su
-- convocatoria). Todo ocurre en UNA transacción que termina en ROLLBACK. La
-- partida se siembra como superusuario; los casos corren como `vt_app_runtime`
-- (sin superusuario y sin BYPASSRLS) con el inquilino en `vt.organization_id`,
-- que es como lo fija el API.
--
-- Nombres neutros a propósito: tres organismos públicos, una empresa y una
-- universidad. Cada una tiene UNA fila propia en cada tabla. Además cada
-- proyecto y cada postulación nombra como PARTE a otra organización. Hasta
-- 0127 ser parte no daba lectura; desde 0128 (D13) sí abre `project` y las
-- hijas `project_*` del anillo —ACT-02/03 lo dejan escrito.
--
-- `pg_temp.intento(sql)` ejecuta la sentencia en una subtransacción que SIEMPRE
-- se deshace y dice qué hizo el motor: 'aceptado', 'cero' (RLS dejó la fila
-- fuera: cero filas), 'rechazado-rls', 'rechazado-permiso' (el rol no tiene el
-- privilegio) o 'rechazado-otro'.
-- Para el juez de la puerta (#361): los casos que esta suite da hoy, como mínimo.
-- juez: al menos 77 PASA en 17 casos

\set ON_ERROR_STOP on
\set IDENT '00000000-0000-4000-8000-000000000031'
\set REVISA '00000000-0000-4000-8000-000000000032'

BEGIN;

-- Identificador de la fila de la tabla `t` que pertenece a la organización `n`.
-- t: 0 organización · 1 need · 2 challenge · 3 capability · 4 match_candidate
--    5 project · 6 funding_application · 7 agreement · 8 membership
-- n: 1, 2 y 3 son `estado`; 4 es la empresa; 5 es la universidad.
CREATE FUNCTION pg_temp.fila(t int, n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS
$$ SELECT format('e5000000-0000-4000-8000-0000000000%s%s', t, n)::uuid $$;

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

-- Lo que el inquilino `n` ve en cada tabla: cuántas filas propias y cuántas
-- ajenas. De INVOCADOR: la ejecuta `vt_app_runtime`, con su RLS.
CREATE FUNCTION pg_temp.vista(n int) RETURNS TABLE (tabla text, propias bigint, ajenas bigint)
LANGUAGE sql AS $$
  SELECT 'project', count(*) FILTER (WHERE id = pg_temp.fila(5, n)), count(*) FILTER (WHERE id <> pg_temp.fila(5, n)) FROM project
  UNION ALL
  SELECT 'project_organization', count(*) FILTER (WHERE project_id = pg_temp.fila(5, n)), count(*) FILTER (WHERE project_id <> pg_temp.fila(5, n)) FROM project_organization
  UNION ALL
  SELECT 'project_member', count(*) FILTER (WHERE project_id = pg_temp.fila(5, n)), count(*) FILTER (WHERE project_id <> pg_temp.fila(5, n)) FROM project_member
  UNION ALL
  SELECT 'need', count(*) FILTER (WHERE id = pg_temp.fila(1, n)), count(*) FILTER (WHERE id <> pg_temp.fila(1, n)) FROM need
  UNION ALL
  SELECT 'challenge', count(*) FILTER (WHERE id = pg_temp.fila(2, n)), count(*) FILTER (WHERE id <> pg_temp.fila(2, n)) FROM challenge
  UNION ALL
  SELECT 'match_candidate', count(*) FILTER (WHERE id = pg_temp.fila(4, n)), count(*) FILTER (WHERE id <> pg_temp.fila(4, n)) FROM match_candidate
  UNION ALL
  SELECT 'funding_application', count(*) FILTER (WHERE id = pg_temp.fila(6, n)), count(*) FILTER (WHERE id <> pg_temp.fila(6, n)) FROM funding_application
  UNION ALL
  SELECT 'funding_application_party', count(*) FILTER (WHERE application_id = pg_temp.fila(6, n)), count(*) FILTER (WHERE application_id <> pg_temp.fila(6, n)) FROM funding_application_party
  UNION ALL
  SELECT 'agreement', count(*) FILTER (WHERE id = pg_temp.fila(7, n)), count(*) FILTER (WHERE id <> pg_temp.fila(7, n)) FROM agreement
  UNION ALL
  SELECT 'agreement_project', count(*) FILTER (WHERE agreement_id = pg_temp.fila(7, n)), count(*) FILTER (WHERE agreement_id <> pg_temp.fila(7, n)) FROM agreement_project
$$;

-- Cuántas filas de la organización `otra` alcanza a ver el inquilino actual,
-- sumadas las diez tablas.
CREATE FUNCTION pg_temp.ve_de(otra int) RETURNS bigint LANGUAGE sql AS $$
  SELECT (SELECT count(*) FROM project WHERE id = pg_temp.fila(5, otra))
       + (SELECT count(*) FROM project_organization WHERE project_id = pg_temp.fila(5, otra))
       + (SELECT count(*) FROM project_member WHERE project_id = pg_temp.fila(5, otra))
       + (SELECT count(*) FROM need WHERE id = pg_temp.fila(1, otra))
       + (SELECT count(*) FROM challenge WHERE id = pg_temp.fila(2, otra))
       + (SELECT count(*) FROM match_candidate WHERE id = pg_temp.fila(4, otra))
       + (SELECT count(*) FROM funding_application WHERE id = pg_temp.fila(6, otra))
       + (SELECT count(*) FROM funding_application_party WHERE application_id = pg_temp.fila(6, otra))
       + (SELECT count(*) FROM agreement WHERE id = pg_temp.fila(7, otra))
       + (SELECT count(*) FROM agreement_project WHERE agreement_id = pg_temp.fila(7, otra))
$$;

-- ---------------------------------------------------------------------------
\echo '== Partida: tres organismos públicos, una empresa y una universidad, cada una con una fila propia por tabla =='
INSERT INTO organization (id, legal_name, kind) VALUES
  (pg_temp.fila(0, 1), 'Organismo Público Uno',  'estado'),
  (pg_temp.fila(0, 2), 'Organismo Público Dos',  'estado'),
  (pg_temp.fila(0, 3), 'Organismo Público Tres', 'estado'),
  (pg_temp.fila(0, 4), 'Empresa de Prueba',      'empresa'),
  (pg_temp.fila(0, 5), 'Universidad de Prueba',  'universidad');

-- #333 (0085): cada membresía lleva el rol de SU tipo de organización. Antes
-- las cinco eran gestor_institucional, que en un organismo del Estado y en una
-- empresa ya no se puede dar. El rol no es lo que mide esta suite.
INSERT INTO membership (id, vt_identity_id, organization_id, role)
SELECT pg_temp.fila(8, n), :'IDENT', o.id, vt_rol_que_corresponde_al_tipo(o.kind)
  FROM generate_series(1, 5) n JOIN organization o ON o.id = pg_temp.fila(0, n);

-- La necesidad nace CONVERTIDA y el desafío PUBLICADO: son los estados que más
-- abren hoy (0081 a 0083), así que son los que tienen que seguir cerrados aquí.
--
-- #333 (0085): cuatro de las cinco son de un organismo del Estado o de una
-- universidad, y una necesidad NUEVA sólo la registra una empresa. Se plantan
-- como lo que son en producción —necesidades ANTERIORES a la regla: la copia
-- del 01-10-2026 tiene 2 de estado y 6 de universidad—, con el disparador
-- apagado sólo para esta sentencia. El aislamiento tiene que valer también
-- para ellas, que es lo que esta suite mide.
ALTER TABLE need DISABLE TRIGGER need_la_registra_una_empresa;
INSERT INTO need (id, organization_id, created_by, title, status)
SELECT pg_temp.fila(1, n), pg_temp.fila(0, n), :'IDENT', 'Necesidad de la organización ' || n, 'converted' FROM generate_series(1, 5) n;
ALTER TABLE need ENABLE TRIGGER need_la_registra_una_empresa;

-- Quien revisa no es quien crea (0036), y publicar sube la visibilidad.
INSERT INTO challenge (id, organization_id, created_by, need_id, title, status, visibility,
                       reviewed_by, reviewed_at, sent_to_matching_at)
SELECT pg_temp.fila(2, n), pg_temp.fila(0, n), :'IDENT', pg_temp.fila(1, n), 'Desafío de la organización ' || n,
       'published', 'ecosystem', :'REVISA', now(), now() FROM generate_series(1, 5) n;

INSERT INTO capability (id, organization_id, subject_type, title)
SELECT pg_temp.fila(3, n), pg_temp.fila(0, n), 'organizacion', 'Capacidad de la organización ' || n FROM generate_series(1, 5) n;

-- #353 (0100): el candidato nace EN LA LISTA CORTA. Desde la 0100 la dueña de
-- un desafío que no es la Secretaría Técnica lee de sus candidatos sólo los de
-- la lista corta (L-214, «Lista corta e invitaciones»): con uno `propuesto`,
-- cada organización vería 0 propias y esta suite dejaría de medir el
-- aislamiento de la tabla. Lo que se mide aquí no es el estado del candidato,
-- sino que ninguna organización vea el ajeno.
INSERT INTO match_candidate (id, organization_id, challenge_id, capability_id, origin, rationale,
                             status, shortlisted_by, shortlisted_at)
SELECT pg_temp.fila(4, n), pg_temp.fila(0, n), pg_temp.fila(2, n), pg_temp.fila(3, n), 'manual',
       'Candidato de la partida de aislamiento.', 'en_shortlist', :'REVISA', now() FROM generate_series(1, 5) n;

INSERT INTO project (id, organization_id, challenge_id, created_by, title)
SELECT pg_temp.fila(5, n), pg_temp.fila(0, n), pg_temp.fila(2, n), :'IDENT', 'Proyecto de la organización ' || n FROM generate_series(1, 5) n;

-- La parte de cada proyecto y de cada postulación es la organización SIGUIENTE
-- (1→2, 2→3, 3→4, 4→5, 5→1): un organismo público financia el proyecto de otro,
-- y otro el de la universidad.
INSERT INTO project_organization (project_id, organization_id, role)
SELECT pg_temp.fila(5, n), pg_temp.fila(0, n % 5 + 1), 'financiadora' FROM generate_series(1, 5) n;

INSERT INTO project_member (project_id, membership_id, role)
SELECT pg_temp.fila(5, n), pg_temp.fila(8, n), 'responsable' FROM generate_series(1, 5) n;

INSERT INTO funding_application (id, organization_id, call_id, project_id, title)
SELECT pg_temp.fila(6, n), pg_temp.fila(0, n), (SELECT id FROM funding_call ORDER BY id LIMIT 1), pg_temp.fila(5, n),
       'Postulación de la organización ' || n FROM generate_series(1, 5) n;

INSERT INTO funding_application_party (application_id, organization_id, role)
SELECT pg_temp.fila(6, n), pg_temp.fila(0, n % 5 + 1), 'financiador' FROM generate_series(1, 5) n;

INSERT INTO agreement (id, organization_id, title)
SELECT pg_temp.fila(7, n), pg_temp.fila(0, n), 'Convenio de la organización ' || n FROM generate_series(1, 5) n;

INSERT INTO agreement_project (agreement_id, project_id)
SELECT pg_temp.fila(7, n), pg_temp.fila(5, n) FROM generate_series(1, 5) n;

SELECT CASE WHEN (SELECT count(*) FROM project WHERE id IN (SELECT pg_temp.fila(5, n) FROM generate_series(1, 5) n)) = 5
             AND (SELECT count(*) FROM match_candidate WHERE id IN (SELECT pg_temp.fila(4, n) FROM generate_series(1, 5) n)) = 5
             AND (SELECT count(*) FROM agreement_project WHERE agreement_id IN (SELECT pg_temp.fila(7, n) FROM generate_series(1, 5) n)) = 5
  THEN 'PASA  ACT-00 (la partida existe: cinco organizaciones con sus filas)'
  ELSE 'FALLA ACT-00 (la partida no se sembró: el resto de la suite sería vacuo)' END AS resultado;

SET LOCAL ROLE vt_app_runtime;
SELECT set_config('vt.identity_id', :'IDENT', true);

-- ---------------------------------------------------------------------------
\echo 'ACT-01 — sin inquilino, el rol de la aplicación no ve nada'
SELECT set_config('vt.organization_id', '', true);
SELECT CASE WHEN sum(propias) + sum(ajenas) = 0
  THEN 'PASA  ACT-01 (sin inquilino: 0 filas en las diez tablas)'
  ELSE 'FALLA ACT-01 (sin inquilino se leen filas)' END AS resultado
  FROM pg_temp.vista(0);

\echo 'ACT-02 — cada organismo ve lo suyo; D13 (0128): también el proyecto donde es parte (1 ajena en project/PO/member)'
-- Semilla: org n financia el proyecto (n-1) del anillo (1→5, 2→1, 3→2).
-- Desde 0128 eso abre project + project_organization + project_member ajenos.
SELECT set_config('vt.organization_id', pg_temp.fila(0, 1)::text, true);
SELECT CASE
  WHEN tabla IN ('project', 'project_organization', 'project_member')
       AND propias = 1 AND ajenas = 1
    THEN 'PASA  ACT-02 estado-1 ' || tabla || ' (1 propia, 1 ajena por D13)'
  WHEN tabla NOT IN ('project', 'project_organization', 'project_member')
       AND propias = 1 AND ajenas = 0
    THEN 'PASA  ACT-02 estado-1 ' || tabla || ' (1 propia, 0 ajenas)'
  ELSE 'FALLA ACT-02 estado-1 ' || tabla || ' (' || propias || ' propias, ' || ajenas || ' ajenas)'
END AS resultado
  FROM pg_temp.vista(1);
SELECT set_config('vt.organization_id', pg_temp.fila(0, 2)::text, true);
SELECT CASE
  WHEN tabla IN ('project', 'project_organization', 'project_member')
       AND propias = 1 AND ajenas = 1
    THEN 'PASA  ACT-02 estado-2 ' || tabla || ' (1 propia, 1 ajena por D13)'
  WHEN tabla NOT IN ('project', 'project_organization', 'project_member')
       AND propias = 1 AND ajenas = 0
    THEN 'PASA  ACT-02 estado-2 ' || tabla || ' (1 propia, 0 ajenas)'
  ELSE 'FALLA ACT-02 estado-2 ' || tabla || ' (' || propias || ' propias, ' || ajenas || ' ajenas)'
END AS resultado
  FROM pg_temp.vista(2);
SELECT set_config('vt.organization_id', pg_temp.fila(0, 3)::text, true);
SELECT CASE
  WHEN tabla IN ('project', 'project_organization', 'project_member')
       AND propias = 1 AND ajenas = 1
    THEN 'PASA  ACT-02 estado-3 ' || tabla || ' (1 propia, 1 ajena por D13)'
  WHEN tabla NOT IN ('project', 'project_organization', 'project_member')
       AND propias = 1 AND ajenas = 0
    THEN 'PASA  ACT-02 estado-3 ' || tabla || ' (1 propia, 0 ajenas)'
  ELSE 'FALLA ACT-02 estado-3 ' || tabla || ' (' || propias || ' propias, ' || ajenas || ' ajenas)'
END AS resultado
  FROM pg_temp.vista(3);

\echo 'ACT-03 — aislados entre sí salvo el proyecto del anillo donde participan (D13 / 0128)'
-- Cada org n financia el proyecto de (n-1). ve_de(otra) cuenta filas de esa
-- otra: debe ser >0 sólo cuando otra = n-1 (mod 5), y 0 en el resto.
SELECT CASE
  WHEN x.otra = ((x.yo + 3) % 5) + 1 AND x.n > 0
    THEN 'PASA  ACT-03 estado-' || x.yo || ' ve el proyecto de estado-' || x.otra || ' donde participa (' || x.n || ')'
  WHEN x.otra <> ((x.yo + 3) % 5) + 1 AND x.n = 0
    THEN 'PASA  ACT-03 estado-' || x.yo || ' no ve nada de estado-' || x.otra
  ELSE 'FALLA ACT-03 estado-' || x.yo || ' ve ' || x.n || ' filas de estado-' || x.otra
END AS resultado
  FROM (SELECT p.yo, p.otra,
               (SELECT pg_temp.ve_de(p.otra)
                  FROM set_config('vt.organization_id', pg_temp.fila(0, p.yo)::text, true)) AS n
          FROM (VALUES (1, 2), (1, 3), (2, 1), (2, 3), (3, 1), (3, 2)) AS p(yo, otra)
         ORDER BY 1, 2) x;

\echo 'ACT-04 — empresa/universidad aisladas salvo el anillo D13 (1→5, 4→3)'
-- Org n financia el proyecto n-1: (1,5) y (4,3) ven 3 filas (project+PO+PM).
SELECT CASE
  WHEN x.otra = ((x.yo + 3) % 5) + 1 AND x.n > 0
    THEN 'PASA  ACT-04 organización-' || x.yo || ' ve el proyecto de organización-' || x.otra || ' donde participa (' || x.n || ')'
  WHEN x.otra <> ((x.yo + 3) % 5) + 1 AND x.n = 0
    THEN 'PASA  ACT-04 organización-' || x.yo || ' no ve nada de organización-' || x.otra
  ELSE 'FALLA ACT-04 organización-' || x.yo || ' ve ' || x.n || ' filas de organización-' || x.otra
END AS resultado
  FROM (SELECT p.yo, p.otra,
               (SELECT pg_temp.ve_de(p.otra)
                  FROM set_config('vt.organization_id', pg_temp.fila(0, p.yo)::text, true)) AS n
          FROM (VALUES (1, 4), (1, 5), (2, 4), (2, 5), (3, 4), (3, 5),
                       (4, 1), (4, 2), (4, 3), (5, 1), (5, 2), (5, 3)) AS p(yo, otra)
         ORDER BY 1, 2) x;

\echo 'ACT-05 — el alcance de admisibilidad no abre más que D13 (proyecto 5 donde org 1 participa)'
SELECT set_config('vt.organization_id', pg_temp.fila(0, 1)::text, true);
SELECT set_config('vt.alcance', 'admisibilidad', true);
SELECT CASE WHEN sum(ajenas) = 3 AND sum(propias) = 10
  THEN 'PASA  ACT-05 (con el alcance declarado: 10 propias, 3 ajenas D13 del anillo)'
  ELSE 'FALLA ACT-05 (con el alcance declarado un organismo público lee ' || sum(ajenas) || ' filas ajenas)' END AS resultado
  FROM pg_temp.vista(1);
SELECT set_config('vt.alcance', '', true);

-- ---------------------------------------------------------------------------
\echo 'ACT-06 — EL LADO QUE DEBE PASAR: un organismo público escribe lo suyo'
SELECT set_config('vt.organization_id', pg_temp.fila(0, 1)::text, true);
SELECT CASE pg_temp.intento($q$UPDATE project SET title = 'Retitulado' WHERE id = pg_temp.fila(5, 1)$q$)
  WHEN 'aceptado' THEN 'PASA  ACT-06a (modifica su proyecto)'
  ELSE 'FALLA ACT-06a (no pudo modificar su propio proyecto)' END AS resultado;
SELECT CASE pg_temp.intento($q$INSERT INTO project (organization_id, created_by, title) VALUES (pg_temp.fila(0, 1), '00000000-0000-4000-8000-000000000031', 'Otro proyecto propio')$q$)
  WHEN 'aceptado' THEN 'PASA  ACT-06b (crea un proyecto propio)'
  ELSE 'FALLA ACT-06b (no pudo crear un proyecto propio)' END AS resultado;

\echo 'ACT-07 — UPDATE sobre un proyecto ajeno toca 0 filas (el de la empresa y el de otro organismo público)'
SELECT CASE pg_temp.intento(format($q$UPDATE project SET title = 'Tomado' WHERE id = pg_temp.fila(5, %s)$q$, p.otra))
  WHEN 'cero' THEN 'PASA  ACT-07 estado-' || p.yo || ' no modifica el proyecto de organización-' || p.otra || ' (0 filas)'
  ELSE 'FALLA ACT-07 estado-' || p.yo || ' modificó o chocó con el proyecto de organización-' || p.otra END AS resultado
  FROM (VALUES (1, 4), (1, 2), (2, 4), (2, 3), (3, 4), (3, 1)) AS p(yo, otra),
       LATERAL set_config('vt.organization_id', pg_temp.fila(0, p.yo)::text, true);

\echo 'ACT-08 — tampoco se lo apropia ni lo regala: mover la fila de organización se rechaza'
SELECT set_config('vt.organization_id', pg_temp.fila(0, 1)::text, true);
SELECT CASE pg_temp.intento($q$UPDATE project SET organization_id = pg_temp.fila(0, 1) WHERE id = pg_temp.fila(5, 4)$q$)
  WHEN 'cero' THEN 'PASA  ACT-08a (apropiarse del proyecto de la empresa: 0 filas)'
  ELSE 'FALLA ACT-08a (se apropió del proyecto de la empresa)' END AS resultado;
SELECT CASE pg_temp.intento($q$UPDATE project SET organization_id = pg_temp.fila(0, 2) WHERE id = pg_temp.fila(5, 1)$q$)
  WHEN 'rechazado-rls' THEN 'PASA  ACT-08b (pasar su proyecto a otro organismo: lo rechaza la RLS)'
  ELSE 'FALLA ACT-08b (movió su proyecto a otra organización)' END AS resultado;

\echo 'ACT-09 — un INSERT con organization_id ajeno lo rechaza la RLS'
SELECT CASE pg_temp.intento(format($q$INSERT INTO project (organization_id, created_by, title) VALUES (pg_temp.fila(0, %s), '00000000-0000-4000-8000-000000000031', 'Inyectado')$q$, p.otra))
  WHEN 'rechazado-rls' THEN 'PASA  ACT-09 estado-' || p.yo || ' no crea un proyecto en organización-' || p.otra
  ELSE 'FALLA ACT-09 estado-' || p.yo || ' creó (o falló por otra causa) un proyecto en organización-' || p.otra END AS resultado
  FROM (VALUES (1, 4), (1, 2), (2, 4), (2, 3), (3, 4), (3, 1)) AS p(yo, otra),
       LATERAL set_config('vt.organization_id', pg_temp.fila(0, p.yo)::text, true);
SELECT set_config('vt.organization_id', pg_temp.fila(0, 1)::text, true);
SELECT CASE pg_temp.intento($q$INSERT INTO need (organization_id, created_by, title) VALUES (pg_temp.fila(0, 4), '00000000-0000-4000-8000-000000000031', 'Inyectada')$q$)
  WHEN 'rechazado-rls' THEN 'PASA  ACT-09g (tampoco una necesidad en la empresa)'
  ELSE 'FALLA ACT-09g (creó una necesidad en la empresa)' END AS resultado;
SELECT CASE pg_temp.intento($q$INSERT INTO agreement (organization_id, title) VALUES (pg_temp.fila(0, 5), 'Inyectado')$q$)
  WHEN 'rechazado-rls' THEN 'PASA  ACT-09h (ni un convenio en la universidad)'
  ELSE 'FALLA ACT-09h (creó un convenio en la universidad)' END AS resultado;

\echo 'ACT-10 — DELETE sobre un proyecto: el rol de la aplicación no tiene el privilegio (0012), ni sobre el propio'
SELECT CASE pg_temp.intento($q$DELETE FROM project WHERE id = pg_temp.fila(5, 4)$q$)
  WHEN 'rechazado-permiso' THEN 'PASA  ACT-10a (borrar el proyecto de la empresa: sin privilegio)'
  ELSE 'FALLA ACT-10a (el rol de la aplicación pudo intentar el borrado)' END AS resultado;

-- El privilegio es la primera barrera y la RLS la segunda. Para medir la
-- segunda se concede DELETE DENTRO de esta transacción, que se deshace: si
-- mañana alguien lo concede de verdad, la política ya tiene que aguantar.
RESET ROLE;
GRANT DELETE ON project TO vt_app_runtime;
SET LOCAL ROLE vt_app_runtime;

\echo 'ACT-11 — con DELETE concedido en la prueba, borrar un proyecto ajeno toca 0 filas'
SELECT CASE pg_temp.intento(format($q$DELETE FROM project WHERE id = pg_temp.fila(5, %s)$q$, p.otra))
  WHEN 'cero' THEN 'PASA  ACT-11 estado-' || p.yo || ' no borra el proyecto de organización-' || p.otra || ' (0 filas)'
  ELSE 'FALLA ACT-11 estado-' || p.yo || ' borró o chocó con el proyecto de organización-' || p.otra END AS resultado
  FROM (VALUES (1, 4), (1, 2), (2, 4), (2, 3), (3, 4), (3, 1)) AS p(yo, otra),
       LATERAL set_config('vt.organization_id', pg_temp.fila(0, p.yo)::text, true);

-- ---------------------------------------------------------------------------
RESET ROLE;
\echo 'ACT-12 — tras todos los intentos, los cinco proyectos siguen intactos'
SELECT CASE WHEN (SELECT count(*) FROM project p
                   WHERE EXISTS (SELECT 1 FROM generate_series(1, 5) n
                                  WHERE p.id = pg_temp.fila(5, n)
                                    AND p.organization_id = pg_temp.fila(0, n)
                                    AND p.title = 'Proyecto de la organización ' || n)) = 5
  THEN 'PASA  ACT-12 (cinco proyectos, cada uno con su dueña y su título)'
  ELSE 'FALLA ACT-12 (algún intento dejó huella en un proyecto)' END AS resultado;

ROLLBACK;
