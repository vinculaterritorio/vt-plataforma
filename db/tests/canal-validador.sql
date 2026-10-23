-- juez: al menos 3 PASA
-- canal-validador.sql — #005, T006: la tabla del mandato de validación del
-- canal (migración 0122) y su seed del piloto (seed-dev: …001 UnACh).
--
-- LO QUE MIDE, como vt_app_runtime:
--   · el rol de la aplicación LEE el mandato (sirve al PolicyGuard de T007);
--   · el rol no escribe: el mandato lo firma la plataforma (INSERT y UPDATE
--     rechazados 42501).
-- Corre sobre la base de módulos (seed-dev): sin la semilla, el veredicto
-- 006-02 falla — el seed y la migración son del mismo cuerpo de tareas.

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

SET ROLE vt_app_runtime;

-- ---------------------------------------------------------------------------
\echo '== (1) El rol de la aplicación lee el mandato del piloto =='
SELECT CASE WHEN (SELECT count(*) FROM canal_validador WHERE vigente) = 1
           AND (SELECT organization_id FROM canal_validador WHERE vigente)
                 = '00000000-0000-4000-8000-000000000001'
  THEN 'PASA  006-01 (el rol de la aplicación lee el mandato: …001 UnACh, vigente)'
  ELSE 'FALLA 006-01 (el mandato del piloto no se lee como se espera)'
END AS resultado;

-- ---------------------------------------------------------------------------
\echo '== (2) El rol de la aplicación no escribe el mandato =='
SELECT CASE WHEN pg_temp.intenta($$
    INSERT INTO canal_validador (organization_id) VALUES ('00000000-0000-4000-8000-000000000002')
  $$) LIKE 'rechazada:42501:%'
  THEN 'PASA  006-02 (INSERT rechazado: el mandato lo firma la plataforma)'
  ELSE 'FALLA 006-02 (el rol de la aplicación insertó un mandato)'
END AS resultado;
SELECT CASE WHEN pg_temp.intenta($$
    UPDATE canal_validador SET vigente = false WHERE organization_id = '00000000-0000-4000-8000-000000000001'
  $$) LIKE 'rechazada:42501:%'
  THEN 'PASA  006-03 (UPDATE rechazado: revocar el mandato es de la plataforma)'
  ELSE 'FALLA 006-03 (el rol de la aplicación revocó el mandato)'
END AS resultado;

RESET ROLE;
