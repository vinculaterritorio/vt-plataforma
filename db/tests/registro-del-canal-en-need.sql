-- juez: al menos 5 PASA
-- registro-del-canal-en-need.sql — #005, T004: el disparador del alta de need
-- admite dueño 'empresa' o 'territorial' (migración 0120, que sustituye la
-- función de la 0085 conservando nombre de función y de disparador).
--
-- Corre sobre la base de módulos (seed-dev): …001 UnACh (universidad), …004
-- Agrícola Las Vegas (empresa), …006 Corporación Territorial de Chillán
-- (territorial); identidades …031 (María) y …033 (Carla); necesidades …051
-- (de …001, anterior a la 0085) y …052 (de …004).
--
-- LO QUE MIDE, como vt_app_runtime con el inquilino que fijaría el API:
--   · el alta en una territorial entra (0120);
--   · el alta en una universidad sigue rechazándose con 23514 y el nombre de
--     la restricción que el API traduce (las pruebas A2/A4 HTTP lo afirman);
--   · un UPDATE que no muda organization_id no se comprueba: …051 (de una
--     universidad, anterior a la 0085) se sigue editando;
--   · mudar una necesidad a territorial entra; mudarla a universidad no.

CREATE FUNCTION pg_temp.intenta(p_sql text) RETURNS text
LANGUAGE plpgsql AS $f$
DECLARE
  v_restriccion text;
  v_estado      text;
  n             bigint;
BEGIN
  EXECUTE p_sql;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN 'aceptada:' || n;
EXCEPTION WHEN OTHERS THEN
  GET STACKED DIAGNOSTICS v_restriccion = CONSTRAINT_NAME, v_estado = RETURNED_SQLSTATE;
  RETURN 'rechazada:' || v_estado || ':' || coalesce(v_restriccion, '');
END
$f$;

-- ---------------------------------------------------------------------------
\echo '== (1) El alta en una organización territorial entra =='
SET ROLE vt_app_runtime;
BEGIN;
SELECT set_config('vt.organization_id', '00000000-0000-4000-8000-000000000006', true);
SELECT CASE WHEN pg_temp.intenta($$
    INSERT INTO need (id, organization_id, created_by, title, origin)
    VALUES ('00500000-0000-4000-8000-000000000101', '00000000-0000-4000-8000-000000000006',
            '00000000-0000-4000-8000-000000000033', 'Necesidad de la territorial 005', 'canal_formulario')
  $$) = 'aceptada:1'
  THEN 'PASA  005-20 (el alta en una territorial entra: 0120)'
  ELSE 'FALLA 005-20 (el alta en una territorial fue rechazada, o aceptó otra cosa)'
END AS resultado;
ROLLBACK;

-- ---------------------------------------------------------------------------
\echo '== (2) El alta en una universidad sigue rechazándose con la misma restricción =='
BEGIN;
SELECT set_config('vt.organization_id', '00000000-0000-4000-8000-000000000001', true);
SELECT CASE WHEN pg_temp.intenta($$
    INSERT INTO need (id, organization_id, created_by, title)
    VALUES ('00500000-0000-4000-8000-000000000102', '00000000-0000-4000-8000-000000000001',
            '00000000-0000-4000-8000-000000000031', 'x')
  $$) = 'rechazada:23514:need_la_registra_una_empresa'
  THEN 'PASA  005-21 (el alta en una universidad: rechazada por la misma restricción que traduce el API)'
  ELSE 'FALLA 005-21 (el alta en una universidad entró, o rechazó con otra cosa)'
END AS resultado;
ROLLBACK;

-- ---------------------------------------------------------------------------
\echo '== (3) Un UPDATE que no muda organization_id no se comprueba: la fila anterior a la 0085 se sigue editando =='
BEGIN;
SELECT set_config('vt.organization_id', '00000000-0000-4000-8000-000000000001', true);
SELECT CASE WHEN pg_temp.intenta($$
    UPDATE need SET title = 'Pérdidas post-cosecha (editada por la suite 005)'
     WHERE id = '00000000-0000-4000-8000-000000000051'
  $$) = 'aceptada:1'
  THEN 'PASA  005-22 (una necesidad anterior a la 0085 de una universidad se sigue editando)'
  ELSE 'FALLA 005-22 (una necesidad anterior a la 0085 no pudo editarse sin mudarla)'
END AS resultado;
ROLLBACK;

-- ---------------------------------------------------------------------------
\echo '== (4) Mudar a territorial entra; mudar a universidad no (como superusuario: la RLS de WITH CHECK se interpondría antes que el disparador; y sobre una necesidad SIN hijos, porque las FKs compuestas —p. ej. ai_suggestion— atan una necesidad con hijos a su organización) =='
RESET ROLE;
BEGIN;
SELECT pg_temp.intenta($$
  INSERT INTO need (id, organization_id, created_by, title)
  VALUES ('00500000-0000-4000-8000-000000000103', '00000000-0000-4000-8000-000000000004',
          '00000000-0000-4000-8000-000000000032', 'Necesidad de mudanza 005')
$$);
SELECT CASE WHEN pg_temp.intenta($$
    UPDATE need SET organization_id = '00000000-0000-4000-8000-000000000006'
     WHERE id = '00500000-0000-4000-8000-000000000103'
  $$) = 'aceptada:1'
  THEN 'PASA  005-23 (mudar una necesidad sin hijos a una territorial entra: 0120)'
  ELSE 'FALLA 005-23 (mudar una necesidad sin hijos a una territorial fue rechazada)'
END AS resultado;
SELECT CASE WHEN pg_temp.intenta($$
    UPDATE need SET organization_id = '00000000-0000-4000-8000-000000000001'
     WHERE id = '00500000-0000-4000-8000-000000000103'
  $$) = 'rechazada:23514:need_la_registra_una_empresa'
  THEN 'PASA  005-24 (mudar una necesidad a una universidad: rechazada por la misma restricción)'
  ELSE 'FALLA 005-24 (mudar una necesidad a una universidad entró, o rechazó con otra cosa)'
END AS resultado;
ROLLBACK;

RESET ROLE;
