-- m03-admisibilidad-entre-organizaciones.sql — suite de ATAQUE de la migración 0081.
--
-- Enviar un desafío a revisión es un acto explícito de compartir con quien
-- revisa su admisibilidad. DECISIÓN INTERINA (02-10-2026, a ratificar por el
-- dueño): revisa la organización `kind = 'operador'` (la Secretaría Técnica);
-- si ambas organizaciones declaran región, deben coincidir.
--
-- Desde ADM-15 ataca además la migración 0083 (DECISIÓN DEL DUEÑO del
-- 02-10-2026): una universidad lee la necesidad CONVERTIDA de una empresa y sus
-- documentos, y nada más. Desde la 0093 (decisión del dueño D-13.4, 13-10-2026)
-- sólo si las DOS organizaciones declaran la misma región: por eso la partida
-- de la 0083 la declara, y ADM-18 mide también el lado «sin declarar».
--
-- Requisitos: VT-M03-RF-004, VT-M03-RF-005, VT-M03-RF-008 (P0), VT-SEC-TEN-001,
-- VT-SEC-TEN-004, VT-SEC-AUD-001.
--
-- Se ejecuta como `vt_app_runtime` (sin superusuario y sin BYPASSRLS) sobre la
-- base con el seed de desarrollo. Imprime un veredicto por caso: «PASA …» o
-- «FALLA …». Una sola FALLA, o un ERROR suelto, bloquea la liberación.
--
-- Cada caso de ataque usa `pg_temp.intento(sql)`, que ejecuta la sentencia en
-- una subtransacción y dice qué hizo el motor: 'rechazado' (ERROR), 'cero' (RLS
-- dejó la fila fuera de alcance: cero filas afectadas) o 'aceptado'.
-- Para el juez de la puerta (#361): los casos que esta suite da hoy, como mínimo.
-- juez: al menos 78 PASA

\set ON_ERROR_STOP on
\set ST      '00000000-0000-4000-8000-000000000002'
\set AGRI    '00000000-0000-4000-8000-000000000004'
\set UBB     '00000000-0000-4000-8000-000000000005'
\set ANDES   '00000000-0000-4000-8000-000000000003'
\set MARIA   '00000000-0000-4000-8000-000000000031'
\set RODRIGO '00000000-0000-4000-8000-000000000032'
\set CARLA   '00000000-0000-4000-8000-000000000033'
\set N1 'a1000000-0000-4000-8000-000000000001'
\set N2 'a1000000-0000-4000-8000-000000000002'
\set C1 'c1000000-0000-4000-8000-000000000001'
\set C2 'c1000000-0000-4000-8000-000000000002'
\set D1 'd1000000-0000-4000-8000-000000000001'
\set D2 'd1000000-0000-4000-8000-000000000002'
\set D3 'd1000000-0000-4000-8000-000000000003'

-- La función de apoyo se crea ANTES de bajar de rol y es de INVOCADOR: lo que
-- ejecuta lo ejecuta `vt_app_runtime`, con su RLS.
CREATE FUNCTION pg_temp.intento(p_sql text) RETURNS text
LANGUAGE plpgsql AS $$
DECLARE n bigint;
BEGIN
  BEGIN
    EXECUTE p_sql;
    GET DIAGNOSTICS n = ROW_COUNT;
  EXCEPTION WHEN OTHERS THEN
    RETURN 'rechazado';
  END;
  IF n = 0 THEN RETURN 'cero'; END IF;
  RETURN 'aceptado';
END
$$;

-- Como `intento`, pero distingue el PRIVILEGIO (42501 «permission denied») de
-- cualquier otro rechazo, incluida la RLS (también 42501, otro mensaje).
CREATE FUNCTION pg_temp.intento_sin_privilegio(p_sql text) RETURNS text
LANGUAGE plpgsql AS $$
DECLARE n bigint;
BEGIN
  BEGIN
    EXECUTE p_sql;
    GET DIAGNOSTICS n = ROW_COUNT;
  EXCEPTION
    WHEN insufficient_privilege THEN
      IF SQLERRM LIKE 'permission denied for table %' THEN RETURN 'sin-privilegio'; END IF;
      RETURN 'rechazado';
    WHEN OTHERS THEN
      RETURN 'rechazado';
  END;
  IF n = 0 THEN RETURN 'cero'; END IF;
  RETURN 'aceptado';
END
$$;

SET ROLE vt_app_runtime;

-- ---------------------------------------------------------------------------
\echo '== Partida: Agrícola registra dos necesidades con documento y un desafío en BORRADOR =='
BEGIN;
  SELECT set_config('vt.organization_id', :'AGRI', true);
  INSERT INTO need (id, organization_id, created_by, title) VALUES
    (:'N1', :'AGRI', :'RODRIGO', 'Necesidad de origen'),
    (:'N2', :'AGRI', :'RODRIGO', 'Necesidad sin desafio');
  INSERT INTO file_asset (id, organization_id, need_id, uploaded_by, file_name, mime_type, size_bytes, content) VALUES
    (:'D1', :'AGRI', :'N1', :'RODRIGO', 'origen.txt', 'text/plain', 3, 'abc'),
    (:'D2', :'AGRI', :'N2', :'RODRIGO', 'otra.txt',   'text/plain', 3, 'abc');
  INSERT INTO challenge (id, organization_id, need_id, created_by, title, objective, scope) VALUES
    (:'C1', :'AGRI', :'N1', :'RODRIGO', 'Desafio de Agricola', 'Objetivo escrito', 'Alcance escrito'),
    (:'C2', :'AGRI', NULL,  :'RODRIGO', 'Segundo desafio',     'Objetivo escrito', 'Alcance escrito');
  INSERT INTO file_asset (id, organization_id, uploaded_by, file_name, mime_type, size_bytes, content, subject_type, subject_id) VALUES
    (:'D3', :'AGRI', :'RODRIGO', 'del-desafio.txt', 'text/plain', 3, 'abc', 'challenge', :'C1');
COMMIT;

-- ---------------------------------------------------------------------------
\echo 'ADM-01 — un BORRADOR es invisible para la Secretaría Técnica, aun con el alcance declarado'
BEGIN;
  SELECT set_config('vt.organization_id', :'ST', true);
  SELECT set_config('vt.alcance', 'admisibilidad', true);
  SELECT set_config('vt.identity_id', :'MARIA', true);
  SELECT CASE WHEN (SELECT count(*) FROM challenge WHERE organization_id = :'AGRI') = 0
    THEN 'PASA  ADM-01a (borrador ajeno: 0 desafíos)'
    ELSE 'FALLA ADM-01a (la revisora ve un borrador ajeno)' END AS resultado;
  SELECT CASE WHEN (SELECT count(*) FROM need WHERE organization_id = :'AGRI') = 0
    THEN 'PASA  ADM-01b (sin desafío enviado: 0 necesidades)'
    ELSE 'FALLA ADM-01b (la revisora ve una necesidad sin desafío enviado)' END AS resultado;
  SELECT CASE WHEN (SELECT count(*) FROM file_asset WHERE organization_id = :'AGRI') = 0
    THEN 'PASA  ADM-01c (sin desafío enviado: 0 documentos)'
    ELSE 'FALLA ADM-01c (la revisora ve documentos sin desafío enviado)' END AS resultado;
  SELECT CASE pg_temp.intento($q$UPDATE challenge SET status = 'admissible', reviewed_by = '00000000-0000-4000-8000-000000000031', reviewed_at = now() WHERE id = 'c1000000-0000-4000-8000-000000000001'$q$)
    WHEN 'cero' THEN 'PASA  ADM-01d (no se decide sobre un borrador: 0 filas)'
    ELSE 'FALLA ADM-01d (la revisora decidió sobre un borrador)' END AS resultado;
COMMIT;

\echo '== Agrícola ENVÍA a revisión los dos desafíos =='
BEGIN;
  SELECT set_config('vt.organization_id', :'AGRI', true);
  UPDATE challenge SET status = 'submitted', updated_at = now() WHERE id IN (:'C1', :'C2');
COMMIT;

-- ---------------------------------------------------------------------------
\echo 'ADM-02 — sin declarar el alcance, la Secretaría Técnica no ve nada ajeno (listados, exportación, indicadores)'
BEGIN;
  SELECT set_config('vt.organization_id', :'ST', true);
  SELECT set_config('vt.identity_id', :'MARIA', true);
  SELECT CASE WHEN (SELECT count(*) FROM challenge WHERE organization_id <> :'ST')
                 + (SELECT count(*) FROM need WHERE organization_id <> :'ST')
                 + (SELECT count(*) FROM file_asset WHERE organization_id <> :'ST') = 0
    THEN 'PASA  ADM-02a (sin alcance: 0 filas ajenas)'
    ELSE 'FALLA ADM-02a (sin alcance declarado se leen filas ajenas)' END AS resultado;
  SELECT CASE pg_temp.intento($q$UPDATE challenge SET status = 'admissible', reviewed_by = '00000000-0000-4000-8000-000000000031', reviewed_at = now() WHERE id = 'c1000000-0000-4000-8000-000000000001'$q$)
    WHEN 'cero' THEN 'PASA  ADM-02b (sin alcance no se decide: 0 filas)'
    ELSE 'FALLA ADM-02b (sin alcance declarado se pudo decidir)' END AS resultado;
COMMIT;

-- ---------------------------------------------------------------------------
\echo 'ADM-03 — una organización que NO es operador no ve nada ajeno aunque declare el alcance'
BEGIN;
  SELECT set_config('vt.organization_id', :'UBB', true);
  SELECT set_config('vt.alcance', 'admisibilidad', true);
  SELECT set_config('vt.identity_id', :'CARLA', true);
  SELECT CASE WHEN (SELECT count(*) FROM challenge WHERE organization_id <> :'UBB')
                 + (SELECT count(*) FROM need WHERE organization_id <> :'UBB')
                 + (SELECT count(*) FROM file_asset WHERE organization_id <> :'UBB') = 0
    THEN 'PASA  ADM-03a (universidad con alcance declarado: 0 filas ajenas)'
    ELSE 'FALLA ADM-03a (una universidad leyó filas ajenas declarando el alcance)' END AS resultado;
  SELECT CASE pg_temp.intento($q$UPDATE challenge SET status = 'admissible', reviewed_by = '00000000-0000-4000-8000-000000000033', reviewed_at = now() WHERE id = 'c1000000-0000-4000-8000-000000000001'$q$)
    WHEN 'cero' THEN 'PASA  ADM-03b (una universidad no decide lo ajeno: 0 filas)'
    ELSE 'FALLA ADM-03b (una universidad decidió sobre un desafío ajeno)' END AS resultado;
  SELECT set_config('vt.organization_id', :'ANDES', true);
  SELECT CASE WHEN (SELECT count(*) FROM challenge WHERE organization_id <> :'ANDES')
                 + (SELECT count(*) FROM need WHERE organization_id <> :'ANDES') = 0
    THEN 'PASA  ADM-03c (otra empresa con alcance declarado: 0 filas ajenas)'
    ELSE 'FALLA ADM-03c (otra empresa leyó filas ajenas)' END AS resultado;
COMMIT;

-- ---------------------------------------------------------------------------
\echo 'ADM-04 — EL LADO QUE DEBE PASAR: la Secretaría Técnica ve el enviado, su necesidad y sus documentos'
BEGIN;
  SELECT set_config('vt.organization_id', :'ST', true);
  SELECT set_config('vt.alcance', 'admisibilidad', true);
  SELECT set_config('vt.identity_id', :'MARIA', true);
  SELECT CASE WHEN (SELECT count(*) FROM challenge WHERE id IN (:'C1', :'C2')) = 2
    THEN 'PASA  ADM-04a (ve los dos desafíos enviados)'
    ELSE 'FALLA ADM-04a (no ve los desafíos enviados a su revisión)' END AS resultado;
  SELECT CASE WHEN (SELECT count(*) FROM need WHERE id = :'N1') = 1
    THEN 'PASA  ADM-04b (ve la necesidad de origen)'
    ELSE 'FALLA ADM-04b (no ve la necesidad de origen)' END AS resultado;
  SELECT CASE WHEN (SELECT count(*) FROM file_asset WHERE id IN (:'D1', :'D3')) = 2
    THEN 'PASA  ADM-04c (ve el documento de la necesidad de origen y el del desafío)'
    ELSE 'FALLA ADM-04c (no ve los documentos que le corresponden)' END AS resultado;

  \echo 'ADM-05 — pero no la necesidad sin desafío enviado, ni sus documentos'
  SELECT CASE WHEN (SELECT count(*) FROM need WHERE id = :'N2') = 0
    THEN 'PASA  ADM-05a (necesidad sin desafío enviado: invisible)'
    ELSE 'FALLA ADM-05a (ve una necesidad que nadie le envió)' END AS resultado;
  SELECT CASE WHEN (SELECT count(*) FROM file_asset WHERE id = :'D2') = 0
    THEN 'PASA  ADM-05b (documento de otra necesidad: invisible)'
    ELSE 'FALLA ADM-05b (ve el documento de otra necesidad)' END AS resultado;
  SELECT CASE WHEN (SELECT count(*) FROM audit_event WHERE organization_id = :'AGRI') = 0
    THEN 'PASA  ADM-05c (la bitácora ajena no se lee)'
    ELSE 'FALLA ADM-05c (la revisora lee la bitácora de otra organización)' END AS resultado;

  \echo 'ADM-06 — no puede cambiar título, objetivo, alcance, prioridad, visibilidad ni la organización dueña'
  SELECT CASE pg_temp.intento($q$UPDATE challenge SET title = 'Reescrito', status = 'admissible', reviewed_by = '00000000-0000-4000-8000-000000000031', reviewed_at = now() WHERE id = 'c1000000-0000-4000-8000-000000000001'$q$)
    WHEN 'rechazado' THEN 'PASA  ADM-06a (título)' ELSE 'FALLA ADM-06a (cambió el título al decidir)' END AS resultado;
  SELECT CASE pg_temp.intento($q$UPDATE challenge SET objective = 'Otro', status = 'admissible', reviewed_by = '00000000-0000-4000-8000-000000000031', reviewed_at = now() WHERE id = 'c1000000-0000-4000-8000-000000000001'$q$)
    WHEN 'rechazado' THEN 'PASA  ADM-06b (objetivo)' ELSE 'FALLA ADM-06b (cambió el objetivo al decidir)' END AS resultado;
  SELECT CASE pg_temp.intento($q$UPDATE challenge SET scope = 'Otro', status = 'admissible', reviewed_by = '00000000-0000-4000-8000-000000000031', reviewed_at = now() WHERE id = 'c1000000-0000-4000-8000-000000000001'$q$)
    WHEN 'rechazado' THEN 'PASA  ADM-06c (alcance)' ELSE 'FALLA ADM-06c (cambió el alcance al decidir)' END AS resultado;
  SELECT CASE pg_temp.intento($q$UPDATE challenge SET title = 'Reescrito' WHERE id = 'c1000000-0000-4000-8000-000000000001'$q$)
    WHEN 'rechazado' THEN 'PASA  ADM-06d (editar sin decidir)' ELSE 'FALLA ADM-06d (editó un desafío ajeno sin decidir)' END AS resultado;
  SELECT CASE pg_temp.intento($q$UPDATE challenge SET priority = 'alta' WHERE id = 'c1000000-0000-4000-8000-000000000001'$q$)
    WHEN 'rechazado' THEN 'PASA  ADM-06e (prioridad)' ELSE 'FALLA ADM-06e (priorizó un desafío ajeno)' END AS resultado;
  SELECT CASE pg_temp.intento($q$UPDATE challenge SET organization_id = '00000000-0000-4000-8000-000000000003', status = 'admissible', reviewed_by = '00000000-0000-4000-8000-000000000031', reviewed_at = now() WHERE id = 'c1000000-0000-4000-8000-000000000001'$q$)
    WHEN 'rechazado' THEN 'PASA  ADM-06f (mover a otra organización que también revisa)' ELSE 'FALLA ADM-06f (movió el desafío a otra organización)' END AS resultado;
  SELECT CASE pg_temp.intento($q$UPDATE challenge SET organization_id = '00000000-0000-4000-8000-000000000002', status = 'admissible', reviewed_by = '00000000-0000-4000-8000-000000000031', reviewed_at = now() WHERE id = 'c1000000-0000-4000-8000-000000000001'$q$)
    WHEN 'rechazado' THEN 'PASA  ADM-06g (apropiarse del desafío)' ELSE 'FALLA ADM-06g (la revisora se quedó el desafío)' END AS resultado;
  SELECT CASE pg_temp.intento($q$UPDATE challenge SET status = 'published', visibility = 'ecosystem', sent_to_matching_at = now() WHERE id = 'c1000000-0000-4000-8000-000000000001'$q$)
    WHEN 'rechazado' THEN 'PASA  ADM-06h (publicar)' ELSE 'FALLA ADM-06h (publicó un desafío ajeno)' END AS resultado;

  \echo 'ADM-07 — no firma a nombre de otra persona, ni crea, ni borra, ni escribe la necesidad o sus documentos'
  SELECT CASE pg_temp.intento($q$UPDATE challenge SET status = 'admissible', reviewed_by = '00000000-0000-4000-8000-000000000033', reviewed_at = now() WHERE id = 'c1000000-0000-4000-8000-000000000001'$q$)
    WHEN 'rechazado' THEN 'PASA  ADM-07a (firma ajena)' ELSE 'FALLA ADM-07a (registró la decisión a nombre de otra persona)' END AS resultado;
  SELECT CASE pg_temp.intento($q$INSERT INTO challenge (organization_id, created_by, title) VALUES ('00000000-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000031', 'Inyectado')$q$)
    WHEN 'rechazado' THEN 'PASA  ADM-07b (crear en lo ajeno)' ELSE 'FALLA ADM-07b (creó un desafío en otra organización)' END AS resultado;
  -- Desde la 0106 (#335, SB-6 y H1; I-21) la aplicación no tiene DELETE ni
  -- sobre challenge ni sobre need: lo frena el privilegio (07c, 07e). La
  -- política se sigue midiendo con el propietario (07c2, 07e2), que conserva el
  -- DELETE y, por FORCE, está sujeto a ella.
  SELECT CASE pg_temp.intento_sin_privilegio($q$DELETE FROM challenge WHERE id = 'c1000000-0000-4000-8000-000000000001'$q$)
    WHEN 'sin-privilegio' THEN 'PASA  ADM-07c (borrar: sin DELETE, 42501)' ELSE 'FALLA ADM-07c (borró un desafío ajeno, o no lo frenó el privilegio)' END AS resultado;
  SELECT CASE pg_temp.intento($q$UPDATE need SET title = 'Reescrita' WHERE id = 'a1000000-0000-4000-8000-000000000001'$q$)
    WHEN 'cero' THEN 'PASA  ADM-07d (escribir la necesidad: 0 filas)' ELSE 'FALLA ADM-07d (escribió la necesidad de origen)' END AS resultado;
  SELECT CASE pg_temp.intento_sin_privilegio($q$DELETE FROM need WHERE id = 'a1000000-0000-4000-8000-000000000001'$q$)
    WHEN 'sin-privilegio' THEN 'PASA  ADM-07e (borrar la necesidad: sin DELETE, 42501)' ELSE 'FALLA ADM-07e (borró la necesidad de origen, o no lo frenó el privilegio)' END AS resultado;
  SET LOCAL ROLE vt_migrator;
  SELECT CASE pg_temp.intento($q$DELETE FROM challenge WHERE id = 'c1000000-0000-4000-8000-000000000001'$q$)
    WHEN 'cero' THEN 'PASA  ADM-07c2 (el propietario con el contexto de quien revisa: la política no deja borrar el desafío ajeno)' ELSE 'FALLA ADM-07c2 (la política dejó borrar el desafío ajeno)' END AS resultado;
  SELECT CASE pg_temp.intento($q$DELETE FROM need WHERE id = 'a1000000-0000-4000-8000-000000000001'$q$)
    WHEN 'cero' THEN 'PASA  ADM-07e2 (el propietario con el contexto de quien revisa: la política no deja borrar la necesidad ajena)' ELSE 'FALLA ADM-07e2 (la política dejó borrar la necesidad ajena)' END AS resultado;
  SET LOCAL ROLE vt_app_runtime;
  SELECT CASE pg_temp.intento($q$INSERT INTO file_asset (organization_id, need_id, uploaded_by, file_name, mime_type, size_bytes, content) VALUES ('00000000-0000-4000-8000-000000000004', 'a1000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000031', 'x.txt', 'text/plain', 1, 'x')$q$)
    WHEN 'rechazado' THEN 'PASA  ADM-07f (adjuntar en lo ajeno)' ELSE 'FALLA ADM-07f (adjuntó un documento a la necesidad ajena)' END AS resultado;

  \echo 'ADM-08 — no escribe eventos de auditoría arbitrarios en la bitácora de otra organización'
  SELECT CASE pg_temp.intento($q$INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type, subject_id, detail) VALUES ('00000000-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000031', 'NeedArchived', 'need', 'a1000000-0000-4000-8000-000000000001', '{}')$q$)
    WHEN 'rechazado' THEN 'PASA  ADM-08a (evento de otro tipo)' ELSE 'FALLA ADM-08a (escribió un evento arbitrario en la bitácora ajena)' END AS resultado;
  SELECT CASE pg_temp.intento($q$INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type, subject_id, detail) VALUES ('00000000-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000031', 'ChallengeAdmitted', 'challenge', 'c1000000-0000-4000-8000-000000000001', '{"reviewerOrganizationId":"00000000-0000-4000-8000-000000000002"}')$q$)
    WHEN 'rechazado' THEN 'PASA  ADM-08b (evento de una decisión que no tomó)' ELSE 'FALLA ADM-08b (escribió «admitido» sin haber decidido)' END AS resultado;
COMMIT;

-- ---------------------------------------------------------------------------
\echo 'ADM-09 — con regiones distintas y no nulas, la Secretaría Técnica no ve nada; con la misma, sí'
BEGIN;
  SET LOCAL ROLE NONE;  -- la partida la siembra el superusuario: desde la 0113 (#388) un inquilino no cambia la región; LOCAL: vuelve sola al terminar la transacción
  UPDATE organization SET region = 'Ñuble'  WHERE id = :'ST';
  UPDATE organization SET region = 'Biobío' WHERE id = :'AGRI';
  SET LOCAL ROLE vt_app_runtime;
  SELECT set_config('vt.organization_id', :'ST', true);
  SELECT set_config('vt.alcance', 'admisibilidad', true);
  SELECT set_config('vt.identity_id', :'MARIA', true);
  SELECT CASE WHEN (SELECT count(*) FROM challenge WHERE organization_id = :'AGRI')
                 + (SELECT count(*) FROM need WHERE organization_id = :'AGRI')
                 + (SELECT count(*) FROM file_asset WHERE organization_id = :'AGRI') = 0
    THEN 'PASA  ADM-09a (regiones distintas: 0 filas)'
    ELSE 'FALLA ADM-09a (ve desafíos de otra región)' END AS resultado;
  SELECT CASE pg_temp.intento($q$UPDATE challenge SET status = 'admissible', reviewed_by = '00000000-0000-4000-8000-000000000031', reviewed_at = now() WHERE id = 'c1000000-0000-4000-8000-000000000001'$q$)
    WHEN 'cero' THEN 'PASA  ADM-09b (regiones distintas: no decide)'
    ELSE 'FALLA ADM-09b (decidió sobre un desafío de otra región)' END AS resultado;
  SET LOCAL ROLE NONE;  -- la partida la siembra el superusuario: desde la 0113 (#388) un inquilino no cambia la región; LOCAL: vuelve sola al terminar la transacción
  UPDATE organization SET region = ' ñuble ' WHERE id = :'AGRI';
  SET LOCAL ROLE vt_app_runtime;
  SELECT CASE WHEN (SELECT count(*) FROM challenge WHERE organization_id = :'AGRI') = 2
    THEN 'PASA  ADM-09c (misma región: los ve)'
    ELSE 'FALLA ADM-09c (misma región y no los ve)' END AS resultado;
  SET LOCAL ROLE NONE;  -- la partida la siembra el superusuario: desde la 0113 (#388) un inquilino no cambia la región; LOCAL: vuelve sola al terminar la transacción
  UPDATE organization SET region = NULL WHERE id = :'AGRI';
  SET LOCAL ROLE vt_app_runtime;
  SELECT CASE WHEN (SELECT count(*) FROM challenge WHERE organization_id = :'AGRI') = 2
    THEN 'PASA  ADM-09d (una región nula: se permite, es el piloto)'
    ELSE 'FALLA ADM-09d (una región nula y no los ve)' END AS resultado;
ROLLBACK;

-- ---------------------------------------------------------------------------
\echo 'ADM-10 — STABLE no arrastra el inquilino ni el alcance: cambian dentro de UNA transacción y con plan preparado'
BEGIN;
  SELECT set_config('vt.organization_id', :'ST', true);
  SELECT set_config('vt.alcance', 'admisibilidad', true);
  PREPARE ajenos AS SELECT count(*) FROM challenge WHERE organization_id = '00000000-0000-4000-8000-000000000004';
  EXECUTE ajenos;
  EXECUTE ajenos;
  EXECUTE ajenos;
  EXECUTE ajenos;
  EXECUTE ajenos;
  EXECUTE ajenos;
  CREATE TEMP TABLE medida (paso text, n bigint) ON COMMIT DROP;
  INSERT INTO medida SELECT 'revisora', count(*) FROM challenge WHERE organization_id = :'AGRI';
  SELECT set_config('vt.alcance', '', true);
  INSERT INTO medida SELECT 'sin-alcance', count(*) FROM challenge WHERE organization_id = :'AGRI';
  SELECT set_config('vt.alcance', 'admisibilidad', true);
  SELECT set_config('vt.organization_id', :'UBB', true);
  INSERT INTO medida SELECT 'otra-org', count(*) FROM challenge WHERE organization_id = :'AGRI';
  SELECT CASE WHEN (SELECT n FROM medida WHERE paso = 'revisora') = 2
               AND (SELECT n FROM medida WHERE paso = 'sin-alcance') = 0
               AND (SELECT n FROM medida WHERE paso = 'otra-org') = 0
    THEN 'PASA  ADM-10a (2 → 0 → 0 al cambiar alcance e inquilino en la misma transacción)'
    ELSE 'FALLA ADM-10a (la respuesta no siguió al cambio de alcance o de inquilino)' END AS resultado;
  -- El plan preparado se ejecutó seis veces como revisora (ya es genérico) y
  -- ahora corre con una universidad de inquilino.
  CREATE TEMP TABLE preparado ON COMMIT DROP AS EXECUTE ajenos;
  SELECT CASE WHEN (SELECT count FROM preparado) = 0
    THEN 'PASA  ADM-10b (tras seis ejecuciones como revisora, la universidad ve 0)'
    ELSE 'FALLA ADM-10b (el plan se quedó con el inquilino anterior)' END AS resultado;
  DEALLOCATE ajenos;
COMMIT;

-- ---------------------------------------------------------------------------
\echo 'ADM-11 — EL LADO QUE DEBE PASAR: pedir antecedentes devuelve el desafío y deja el evento en la bitácora de la dueña'
BEGIN;
  SELECT set_config('vt.organization_id', :'ST', true);
  SELECT set_config('vt.alcance', 'admisibilidad', true);
  SELECT set_config('vt.identity_id', :'MARIA', true);
  WITH decision AS (
    UPDATE challenge
       SET status = 'draft', info_request = 'Falta el presupuesto estimado.', info_requested_at = now(),
           reviewed_by = :'MARIA', reviewed_at = now(), updated_at = now()
     WHERE id = :'C1' RETURNING status)
  SELECT CASE WHEN (SELECT count(*) FROM decision WHERE status = 'draft') = 1
    THEN 'PASA  ADM-11a (pide antecedentes y recibe la fila devuelta)'
    ELSE 'FALLA ADM-11a (no pudo pedir antecedentes)' END AS resultado;
  SELECT CASE pg_temp.intento($q$INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type, subject_id, detail) VALUES ('00000000-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000031', 'ChallengeInfoRequested', 'challenge', 'c1000000-0000-4000-8000-000000000001', '{"from":"submitted","to":"draft","reviewerOrganizationId":"00000000-0000-4000-8000-000000000005"}')$q$)
    WHEN 'rechazado' THEN 'PASA  ADM-11b (no puede atribuir la decisión a otra organización)'
    ELSE 'FALLA ADM-11b (escribió el evento a nombre de otra organización)' END AS resultado;
  SELECT CASE pg_temp.intento($q$INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type, subject_id, detail) VALUES ('00000000-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000033', 'ChallengeInfoRequested', 'challenge', 'c1000000-0000-4000-8000-000000000001', '{"from":"submitted","to":"draft","reviewerOrganizationId":"00000000-0000-4000-8000-000000000002"}')$q$)
    WHEN 'rechazado' THEN 'PASA  ADM-11c (no puede atribuir la decisión a otra persona)'
    ELSE 'FALLA ADM-11c (escribió el evento a nombre de otra persona)' END AS resultado;
  SELECT CASE pg_temp.intento($q$INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type, subject_id, detail) VALUES ('00000000-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000031', 'ChallengeInfoRequested', 'challenge', 'c1000000-0000-4000-8000-000000000002', '{"from":"submitted","to":"draft","reviewerOrganizationId":"00000000-0000-4000-8000-000000000002"}')$q$)
    WHEN 'rechazado' THEN 'PASA  ADM-11d (no escribe el evento de un desafío que no decidió)'
    ELSE 'FALLA ADM-11d (escribió el evento sobre otro desafío)' END AS resultado;
  SELECT CASE pg_temp.intento($q$INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type, subject_id, detail) VALUES ('00000000-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000031', 'ChallengeInfoRequested', 'challenge', 'c1000000-0000-4000-8000-000000000001', '{"from":"submitted","to":"draft","reviewerOrganizationId":"00000000-0000-4000-8000-000000000002"}')$q$)
    WHEN 'aceptado' THEN 'PASA  ADM-11e (el evento de SU decisión entra en la bitácora de la dueña)'
    ELSE 'FALLA ADM-11e (no pudo dejar constancia de su decisión)' END AS resultado;
COMMIT;

\echo 'ADM-12 — devuelto a borrador, vuelve a ser sólo de su organización; la dueña ve quién decidió'
BEGIN;
  SELECT set_config('vt.organization_id', :'ST', true);
  SELECT set_config('vt.alcance', 'admisibilidad', true);
  SELECT set_config('vt.identity_id', :'MARIA', true);
  SELECT CASE WHEN (SELECT count(*) FROM challenge WHERE id = :'C1') = 0
               AND (SELECT count(*) FROM need WHERE id = :'N1') = 0
               AND (SELECT count(*) FROM file_asset WHERE id IN (:'D1', :'D3')) = 0
    THEN 'PASA  ADM-12a (tras confirmar, el borrador devuelto y su necesidad dejan de verse)'
    ELSE 'FALLA ADM-12a (la revisora sigue viendo el borrador devuelto)' END AS resultado;
  SELECT CASE pg_temp.intento($q$INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type, subject_id, detail) VALUES ('00000000-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000031', 'ChallengeInfoRequested', 'challenge', 'c1000000-0000-4000-8000-000000000001', '{"reviewerOrganizationId":"00000000-0000-4000-8000-000000000002"}')$q$)
    WHEN 'rechazado' THEN 'PASA  ADM-12b (fuera de la transacción de la decisión ya no escribe el evento)'
    ELSE 'FALLA ADM-12b (escribió un evento de decisión en otra transacción)' END AS resultado;
  SELECT set_config('vt.alcance', '', true);
  SELECT set_config('vt.organization_id', :'AGRI', true);
  SELECT CASE WHEN (SELECT count(*) FROM audit_event
                     WHERE subject_id = :'C1' AND event_type = 'ChallengeInfoRequested'
                       AND actor_identity = :'MARIA'
                       AND detail ->> 'reviewerOrganizationId' = :'ST') = 1
    THEN 'PASA  ADM-12c (la dueña ve el evento con la organización que decidió)'
    ELSE 'FALLA ADM-12c (la dueña no ve la decisión en su historial)' END AS resultado;
  -- La dueña corrige y reenvía.
  UPDATE challenge SET status = 'submitted', updated_at = now() WHERE id = :'C1';
COMMIT;

-- ---------------------------------------------------------------------------
\echo 'ADM-13 — EL LADO QUE DEBE PASAR: declarar admisible y declarar inadmisible'
BEGIN;
  SELECT set_config('vt.organization_id', :'ST', true);
  SELECT set_config('vt.alcance', 'admisibilidad', true);
  SELECT set_config('vt.identity_id', :'MARIA', true);
  WITH decision AS (
    UPDATE challenge SET status = 'admissible', reviewed_by = :'MARIA', reviewed_at = now(), updated_at = now()
     WHERE id = :'C1' RETURNING status)
  SELECT CASE WHEN (SELECT count(*) FROM decision WHERE status = 'admissible') = 1
    THEN 'PASA  ADM-13a (declara admisible)'
    ELSE 'FALLA ADM-13a (no pudo declarar admisible)' END AS resultado;
  INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type, subject_id, detail)
  VALUES (:'AGRI', :'MARIA', 'ChallengeAdmitted', 'challenge', :'C1',
          jsonb_build_object('from', 'submitted', 'to', 'admissible', 'reviewerOrganizationId', :'ST'));
  WITH decision AS (
    UPDATE challenge SET status = 'closed', closed_at = now(), closed_by = :'MARIA',
           closure_reason = 'No corresponde al territorio del piloto.', updated_at = now()
     WHERE id = :'C2' RETURNING status)
  SELECT CASE WHEN (SELECT count(*) FROM decision WHERE status = 'closed') = 1
    THEN 'PASA  ADM-13b (declara inadmisible con motivo)'
    ELSE 'FALLA ADM-13b (no pudo declarar inadmisible)' END AS resultado;
  INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type, subject_id, detail)
  VALUES (:'AGRI', :'MARIA', 'ChallengeRejected', 'challenge', :'C2',
          jsonb_build_object('from', 'submitted', 'to', 'closed', 'reviewerOrganizationId', :'ST'));
COMMIT;

\echo 'ADM-14 — decidido, la revisora lo sigue leyendo y ya no lo toca; la dueña lo recibe y sigue su ciclo'
BEGIN;
  SELECT set_config('vt.organization_id', :'ST', true);
  SELECT set_config('vt.alcance', 'admisibilidad', true);
  SELECT set_config('vt.identity_id', :'MARIA', true);
  SELECT CASE WHEN (SELECT count(*) FROM challenge WHERE id = :'C1' AND status = 'admissible') = 1
    THEN 'PASA  ADM-14a (lee el desafío que admitió)'
    ELSE 'FALLA ADM-14a (dejó de ver el desafío que admitió)' END AS resultado;
  SELECT CASE pg_temp.intento($q$UPDATE challenge SET status = 'closed', closed_at = now(), closed_by = '00000000-0000-4000-8000-000000000031', closure_reason = 'Lo cierro yo porque si.' WHERE id = 'c1000000-0000-4000-8000-000000000001'$q$)
    WHEN 'cero' THEN 'PASA  ADM-14b (no cierra un desafío ya admitido: 0 filas)'
    ELSE 'FALLA ADM-14b (cerró un desafío ajeno ya admitido)' END AS resultado;
  SELECT set_config('vt.alcance', '', true);
  SELECT set_config('vt.organization_id', :'AGRI', true);
  SELECT CASE WHEN (SELECT count(*) FROM audit_event
                     WHERE event_type IN ('ChallengeAdmitted', 'ChallengeRejected')
                       AND detail ->> 'reviewerOrganizationId' = :'ST') = 2
    THEN 'PASA  ADM-14c (las dos decisiones están en el historial de la dueña)'
    ELSE 'FALLA ADM-14c (faltan decisiones en el historial de la dueña)' END AS resultado;
  WITH envio AS (
    UPDATE challenge SET status = 'published', visibility = 'ecosystem', sent_to_matching_at = now(), updated_at = now()
     WHERE id = :'C1' RETURNING status)
  SELECT CASE WHEN (SELECT count(*) FROM envio) = 1
    THEN 'PASA  ADM-14d (la dueña envía a matching el desafío admitido por la Secretaría Técnica)'
    ELSE 'FALLA ADM-14d (la dueña no pudo seguir el ciclo)' END AS resultado;
COMMIT;

-- ---------------------------------------------------------------------------
-- 0083 — DECISIÓN DEL DUEÑO (02-10-2026): una UNIVERSIDAD lee la necesidad
-- CONVERTIDA de una EMPRESA y sus documentos, aunque el desafío siga en
-- borrador. Sólo lectura, sólo con el alcance declarado. Nada más se abre.
-- ---------------------------------------------------------------------------
\set UNACH '00000000-0000-4000-8000-000000000001'
\set N3 'a1000000-0000-4000-8000-000000000003'
\set N4 'a1000000-0000-4000-8000-000000000004'
\set N5 'a1000000-0000-4000-8000-000000000005'
\set N6 'a1000000-0000-4000-8000-000000000006'
\set C3 'c1000000-0000-4000-8000-000000000003'
\set D4 'd1000000-0000-4000-8000-000000000004'
\set D5 'd1000000-0000-4000-8000-000000000005'
\set D6 'd1000000-0000-4000-8000-000000000006'
\set D7 'd1000000-0000-4000-8000-000000000007'

\echo '== Partida de la 0083: Agrícola convierte una necesidad (su desafío queda en BORRADOR) y tiene otra estructurada y otra archivada; una universidad tiene una convertida =='
BEGIN;
  -- 0093 (decisión del dueño D-13.4, 13-10-2026): la lectura de la 0083 exige
  -- que las DOS organizaciones declaren la misma región; sin declarar, cerrado.
  -- El seed de desarrollo no declara ninguna, así que la partida la declara
  -- aquí: para la universidad que lee y para la empresa, y también para la
  -- universidad dueña de N4, para que ADM-15f siga midiendo que lo que la deja
  -- fuera es no ser empresa y no la región. La 0081 (ADM-01 a ADM-14) no cambia:
  -- quien revisa sigue leyendo con la región sin declarar.
  SET LOCAL ROLE NONE;  -- la partida la siembra el superusuario: desde la 0113 (#388) un inquilino no cambia la región; LOCAL: vuelve sola al terminar la transacción
  UPDATE organization SET region = 'Biobío' WHERE id IN (:'UBB', :'AGRI', :'UNACH');
  SET LOCAL ROLE vt_app_runtime;
  SELECT set_config('vt.organization_id', :'AGRI', true);
  -- Desde la 0106 (#335, SB-5) una necesidad no NACE con estado elegido: nace
  -- en borrador y el estado se cambia después, como hace el API.
  INSERT INTO need (id, organization_id, created_by, title) VALUES
    (:'N3', :'AGRI', :'RODRIGO', 'Necesidad convertida'),
    (:'N5', :'AGRI', :'RODRIGO', 'Necesidad estructurada'),
    (:'N6', :'AGRI', :'RODRIGO', 'Necesidad archivada');
  UPDATE need SET status = v.status
    FROM (VALUES (:'N3'::uuid, 'converted'), (:'N5'::uuid, 'structured'), (:'N6'::uuid, 'archived')) AS v(id, status)
   WHERE need.id = v.id;
  INSERT INTO file_asset (id, organization_id, need_id, uploaded_by, file_name, mime_type, size_bytes, content) VALUES
    (:'D4', :'AGRI', :'N3', :'RODRIGO', 'convertida.txt',   'text/plain', 3, 'abc'),
    (:'D5', :'AGRI', :'N5', :'RODRIGO', 'estructurada.txt', 'text/plain', 3, 'abc'),
    (:'D6', :'AGRI', :'N6', :'RODRIGO', 'archivada.txt',    'text/plain', 3, 'abc');
  INSERT INTO challenge (id, organization_id, need_id, created_by, title, objective, scope) VALUES
    (:'C3', :'AGRI', :'N3', :'RODRIGO', 'Desafio en borrador', 'Objetivo escrito', 'Alcance escrito');
  INSERT INTO file_asset (id, organization_id, uploaded_by, file_name, mime_type, size_bytes, content, subject_type, subject_id) VALUES
    (:'D7', :'AGRI', :'RODRIGO', 'del-borrador.txt', 'text/plain', 3, 'abc', 'challenge', :'C3');
COMMIT;

-- N4 es la necesidad convertida de una UNIVERSIDAD: existe para medir que la
-- 0083 abre sólo las de una empresa (ADM-15c). #333 (0085): una necesidad nueva
-- ya no entra en una universidad, así que se planta como una ANTERIOR a la
-- regla —en la copia de producción del 01-10-2026 hay 2 convertidas de
-- universidad—, sin el rol de la aplicación (que no puede apagar el disparador)
-- y con él apagado sólo para esta sentencia.
RESET ROLE;
BEGIN;
  ALTER TABLE need DISABLE TRIGGER need_la_registra_una_empresa;
  INSERT INTO need (id, organization_id, created_by, title, status) VALUES
    (:'N4', :'UNACH', :'MARIA', 'Necesidad convertida de una universidad', 'converted');
  ALTER TABLE need ENABLE TRIGGER need_la_registra_una_empresa;
COMMIT;
SET ROLE vt_app_runtime;

-- ---------------------------------------------------------------------------
\echo 'ADM-15 — 0083: la universidad LEE la necesidad convertida de la empresa y su documento, y nada más'
BEGIN;
  SELECT set_config('vt.organization_id', :'UBB', true);
  SELECT set_config('vt.alcance', 'admisibilidad', true);
  SELECT set_config('vt.identity_id', :'CARLA', true);
  SELECT CASE WHEN (SELECT count(*) FROM need WHERE id = :'N3') = 1
    THEN 'PASA  ADM-15a (la universidad lee la necesidad convertida de la empresa)'
    ELSE 'FALLA ADM-15a (la universidad no lee la necesidad convertida de la empresa)' END AS resultado;
  SELECT CASE WHEN (SELECT count(*) FROM need WHERE organization_id = :'AGRI' AND id <> :'N3') = 0
    THEN 'PASA  ADM-15b (borrador, estructurada y archivada: 0 necesidades)'
    ELSE 'FALLA ADM-15b (la universidad leyó una necesidad que no está convertida)' END AS resultado;
  SELECT CASE WHEN (SELECT count(*) FROM challenge WHERE organization_id = :'AGRI') = 0
    THEN 'PASA  ADM-15c (ni el desafío en borrador ni ningún otro: 0 desafíos)'
    ELSE 'FALLA ADM-15c (la universidad leyó un desafío ajeno)' END AS resultado;
  SELECT CASE WHEN (SELECT count(*) FROM file_asset WHERE id = :'D4') = 1
    THEN 'PASA  ADM-15d (lee el documento de la necesidad convertida)'
    ELSE 'FALLA ADM-15d (no lee el documento de la necesidad convertida)' END AS resultado;
  SELECT CASE WHEN (SELECT count(*) FROM file_asset WHERE organization_id = :'AGRI' AND id <> :'D4') = 0
    THEN 'PASA  ADM-15e (documentos de necesidades no convertidas y de desafíos: 0)'
    ELSE 'FALLA ADM-15e (la universidad leyó un documento que no es de la necesidad convertida)' END AS resultado;
  SELECT CASE WHEN (SELECT count(*) FROM need WHERE id = :'N4') = 0
    THEN 'PASA  ADM-15f (la convertida de OTRA UNIVERSIDAD no se lee: la dueña no es empresa)'
    ELSE 'FALLA ADM-15f (la universidad leyó la necesidad de otra universidad)' END AS resultado;
  SELECT CASE WHEN (SELECT count(*) FROM audit_event WHERE organization_id = :'AGRI') = 0
    THEN 'PASA  ADM-15g (la bitácora de la dueña no se abre)'
    ELSE 'FALLA ADM-15g (la universidad leyó la bitácora de la dueña)' END AS resultado;
COMMIT;

\echo 'ADM-16 — 0083: la universidad NO ESCRIBE nada de lo que lee'
BEGIN;
  SELECT set_config('vt.organization_id', :'UBB', true);
  SELECT set_config('vt.alcance', 'admisibilidad', true);
  SELECT set_config('vt.identity_id', :'CARLA', true);
  SELECT CASE pg_temp.intento($q$UPDATE need SET title = 'reescrita' WHERE id = 'a1000000-0000-4000-8000-000000000003'$q$)
    WHEN 'cero' THEN 'PASA  ADM-16a (no modifica la necesidad: 0 filas)'
    ELSE 'FALLA ADM-16a (la universidad modificó la necesidad)' END AS resultado;
  SELECT CASE pg_temp.intento($q$UPDATE need SET status = 'draft' WHERE id = 'a1000000-0000-4000-8000-000000000003'$q$)
    WHEN 'cero' THEN 'PASA  ADM-16b (no le cambia el estado: 0 filas)'
    ELSE 'FALLA ADM-16b (la universidad cambió el estado de la necesidad)' END AS resultado;
  SELECT CASE pg_temp.intento($q$DELETE FROM need WHERE id = 'a1000000-0000-4000-8000-000000000003'$q$)
    WHEN 'aceptado' THEN 'FALLA ADM-16c (la universidad borró la necesidad)'
    ELSE 'PASA  ADM-16c (no borra la necesidad)' END AS resultado;
  SELECT CASE pg_temp.intento($q$UPDATE file_asset SET file_name = 'otro.txt' WHERE id = 'd1000000-0000-4000-8000-000000000004'$q$)
    WHEN 'aceptado' THEN 'FALLA ADM-16d (la universidad modificó el documento)'
    ELSE 'PASA  ADM-16d (no modifica el documento)' END AS resultado;
  SELECT CASE pg_temp.intento($q$DELETE FROM file_asset WHERE id = 'd1000000-0000-4000-8000-000000000004'$q$)
    WHEN 'aceptado' THEN 'FALLA ADM-16e (la universidad borró el documento)'
    ELSE 'PASA  ADM-16e (no borra el documento)' END AS resultado;
  SELECT CASE pg_temp.intento($q$INSERT INTO file_asset (organization_id, need_id, uploaded_by, file_name, mime_type, size_bytes, content) VALUES ('00000000-0000-4000-8000-000000000004', 'a1000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000033', 'colado.txt', 'text/plain', 3, 'abc')$q$)
    WHEN 'rechazado' THEN 'PASA  ADM-16f (no adjunta a nombre de la dueña)'
    ELSE 'FALLA ADM-16f (la universidad adjuntó un documento a nombre de la dueña)' END AS resultado;
  SELECT CASE pg_temp.intento($q$INSERT INTO need (organization_id, created_by, title) VALUES ('00000000-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000033', 'colada')$q$)
    WHEN 'rechazado' THEN 'PASA  ADM-16g (no crea una necesidad en la empresa)'
    ELSE 'FALLA ADM-16g (la universidad creó una necesidad en la empresa)' END AS resultado;
  SELECT CASE pg_temp.intento($q$UPDATE challenge SET title = 'reescrito' WHERE id = 'c1000000-0000-4000-8000-000000000003'$q$)
    WHEN 'cero' THEN 'PASA  ADM-16h (no toca el desafío en borrador: 0 filas)'
    ELSE 'FALLA ADM-16h (la universidad modificó el desafío en borrador)' END AS resultado;
  SELECT CASE pg_temp.intento($q$INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type, subject_id, performed_by_ai, detail) VALUES ('00000000-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000033', 'NeedUpdated', 'need', 'a1000000-0000-4000-8000-000000000003', false, '{}'::jsonb)$q$)
    WHEN 'rechazado' THEN 'PASA  ADM-16i (no escribe en la bitácora de la dueña)'
    ELSE 'FALLA ADM-16i (la universidad escribió en la bitácora de la dueña)' END AS resultado;
ROLLBACK;

\echo 'ADM-17 — 0083: sin alcance declarado, otra EMPRESA, o la Secretaría Técnica sin envío vigente: nada'
BEGIN;
  SELECT set_config('vt.organization_id', :'UBB', true);
  SELECT set_config('vt.identity_id', :'CARLA', true);
  SELECT CASE WHEN (SELECT count(*) FROM need WHERE organization_id <> :'UBB')
                 + (SELECT count(*) FROM file_asset WHERE organization_id <> :'UBB') = 0
    THEN 'PASA  ADM-17a (universidad sin alcance declarado: 0 filas ajenas)'
    ELSE 'FALLA ADM-17a (sin alcance declarado la universidad leyó filas ajenas)' END AS resultado;
  SELECT set_config('vt.organization_id', :'ANDES', true);
  SELECT set_config('vt.alcance', 'admisibilidad', true);
  SELECT CASE WHEN (SELECT count(*) FROM need WHERE organization_id <> :'ANDES')
                 + (SELECT count(*) FROM file_asset WHERE organization_id <> :'ANDES')
                 + (SELECT count(*) FROM challenge WHERE organization_id <> :'ANDES') = 0
    THEN 'PASA  ADM-17b (otra empresa con alcance declarado: 0 filas ajenas)'
    ELSE 'FALLA ADM-17b (otra empresa leyó filas ajenas)' END AS resultado;
  -- La 0082 sigue mandando para quien revisa: convertida, pero con el desafío
  -- en borrador, no hay envío vigente y la Secretaría Técnica no la lee.
  SELECT set_config('vt.organization_id', :'ST', true);
  SELECT set_config('vt.identity_id', :'MARIA', true);
  SELECT CASE WHEN (SELECT count(*) FROM need WHERE id IN (:'N3', :'N4', :'N5', :'N6'))
                 + (SELECT count(*) FROM file_asset WHERE id IN (:'D4', :'D5', :'D6', :'D7'))
                 + (SELECT count(*) FROM challenge WHERE id = :'C3') = 0
    THEN 'PASA  ADM-17c (la Secretaría Técnica no lee la convertida sin envío vigente)'
    ELSE 'FALLA ADM-17c (la Secretaría Técnica leyó una necesidad convertida sin envío vigente)' END AS resultado;
COMMIT;

\echo 'ADM-18 — 0083 y 0093: con regiones distintas la universidad no lee; con la misma, sí; sin declarar o en blanco, no'
BEGIN;
  SET LOCAL ROLE NONE;  -- la partida la siembra el superusuario: desde la 0113 (#388) un inquilino no cambia la región; LOCAL: vuelve sola al terminar la transacción
  UPDATE organization SET region = 'Biobío' WHERE id = :'UBB';
  UPDATE organization SET region = 'Ñuble'  WHERE id = :'AGRI';
  SET LOCAL ROLE vt_app_runtime;
  SELECT set_config('vt.organization_id', :'UBB', true);
  SELECT set_config('vt.alcance', 'admisibilidad', true);
  SELECT set_config('vt.identity_id', :'CARLA', true);
  SELECT CASE WHEN (SELECT count(*) FROM need WHERE organization_id = :'AGRI')
                 + (SELECT count(*) FROM file_asset WHERE organization_id = :'AGRI') = 0
    THEN 'PASA  ADM-18a (regiones distintas: 0 filas)'
    ELSE 'FALLA ADM-18a (la universidad leyó una necesidad de otra región)' END AS resultado;
  SET LOCAL ROLE NONE;  -- la partida la siembra el superusuario: desde la 0113 (#388) un inquilino no cambia la región; LOCAL: vuelve sola al terminar la transacción
  UPDATE organization SET region = ' biobío ' WHERE id = :'AGRI';
  SET LOCAL ROLE vt_app_runtime;
  SELECT CASE WHEN (SELECT count(*) FROM need WHERE organization_id = :'AGRI') = 1
                AND (SELECT count(*) FROM file_asset WHERE organization_id = :'AGRI') = 1
    THEN 'PASA  ADM-18b (misma región: lee la convertida y su documento)'
    ELSE 'FALLA ADM-18b (misma región y no lee la convertida)' END AS resultado;
  -- 0093: sin región declarada en una, en las dos, o con las dos en blanco, la
  -- universidad ya no lee (la 0083 abría en los tres casos). El detalle, caso a
  -- caso, está en `la-ficha-exige-region-declarada.sql`.
  SET LOCAL ROLE NONE;  -- la partida la siembra el superusuario: desde la 0113 (#388) un inquilino no cambia la región; LOCAL: vuelve sola al terminar la transacción
  UPDATE organization SET region = NULL WHERE id = :'AGRI';
  SET LOCAL ROLE vt_app_runtime;
  SELECT CASE WHEN (SELECT count(*) FROM need WHERE organization_id = :'AGRI')
                 + (SELECT count(*) FROM file_asset WHERE organization_id = :'AGRI') = 0
    THEN 'PASA  ADM-18c (0093: la dueña no declara región: 0 filas)'
    ELSE 'FALLA ADM-18c (la universidad leyó la necesidad de una empresa que no declara región)' END AS resultado;
  SET LOCAL ROLE NONE;  -- la partida la siembra el superusuario: desde la 0113 (#388) un inquilino no cambia la región; LOCAL: vuelve sola al terminar la transacción
  UPDATE organization SET region = 'Biobío' WHERE id = :'AGRI';
  UPDATE organization SET region = NULL WHERE id = :'UBB';
  SET LOCAL ROLE vt_app_runtime;
  SELECT CASE WHEN (SELECT count(*) FROM need WHERE organization_id = :'AGRI')
                 + (SELECT count(*) FROM file_asset WHERE organization_id = :'AGRI') = 0
    THEN 'PASA  ADM-18d (0093: quien lee no declara región: 0 filas)'
    ELSE 'FALLA ADM-18d (una universidad que no declara región leyó una necesidad ajena)' END AS resultado;
  SET LOCAL ROLE NONE;  -- la partida la siembra el superusuario: desde la 0113 (#388) un inquilino no cambia la región; LOCAL: vuelve sola al terminar la transacción
  UPDATE organization SET region = '  ' WHERE id IN (:'UBB', :'AGRI');
  SET LOCAL ROLE vt_app_runtime;
  SELECT CASE WHEN (SELECT count(*) FROM need WHERE organization_id = :'AGRI')
                 + (SELECT count(*) FROM file_asset WHERE organization_id = :'AGRI') = 0
    THEN 'PASA  ADM-18e (0093: las dos con la región en blanco: 0 filas)'
    ELSE 'FALLA ADM-18e (dos regiones en blanco se tomaron por la misma)' END AS resultado;
ROLLBACK;

\echo 'ADM-19 — 0083: si la necesidad deja de estar convertida, la universidad deja de leerla'
BEGIN;
  SELECT set_config('vt.organization_id', :'AGRI', true);
  UPDATE need SET status = 'archived' WHERE id = :'N3';
  SELECT set_config('vt.organization_id', :'UBB', true);
  SELECT set_config('vt.alcance', 'admisibilidad', true);
  SELECT CASE WHEN (SELECT count(*) FROM need WHERE id = :'N3')
                 + (SELECT count(*) FROM file_asset WHERE id = :'D4') = 0
    THEN 'PASA  ADM-19a (deja de estar convertida: 0 necesidades y 0 documentos)'
    ELSE 'FALLA ADM-19a (la universidad sigue leyendo una necesidad que ya no está convertida)' END AS resultado;
ROLLBACK;
