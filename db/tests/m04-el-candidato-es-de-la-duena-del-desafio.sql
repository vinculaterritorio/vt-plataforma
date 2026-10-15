-- m04-el-candidato-es-de-la-duena-del-desafio.sql — suite de ATAQUE de la
-- migración 0099 (#358).
--
-- El defecto: `match_candidate.challenge_id` era una clave foránea LLANA a
-- `challenge (id)` (0014) y la integridad referencial no pasa por RLS. Una
-- organización colgaba un candidato SUYO del desafío publicado de OTRA; la
-- dueña no lo veía, y por `match_candidate_unico` («una capacidad se propone
-- una vez por desafío») ya no podía proponer esa capacidad: 409 «ya está
-- propuesta», con su lista sin ella (prueba HTTP N-2 de
-- `apps/api/src/m04-la-invitada-lee-y-responde-http.test.ts`).
--
-- La 0099 añade `match_candidate_desafio_de_su_organizacion`:
-- `(challenge_id, organization_id) → challenge (id, organization_id)`. Esta
-- suite comprueba que el candidato cruzado no entra por ningún camino —insertar
-- ni mover uno propio—, ni como `vt_app_runtime` ni como superusuario; que la
-- dueña propone lo suyo; y que la unicidad de siempre sigue en pie.
--
-- Requisitos: VT-M04-RF-001, VT-M04-RF-002, VT-SEC-TEN-001, VT-SEC-TEN-004.
--
-- Se ejecuta sobre la base con el seed de desarrollo. El corpus se monta como
-- `vt_app_runtime`, por el camino real: cada organización escribe con su
-- inquilino y el desafío recorre el grafo de la 0036. Cada caso imprime un
-- veredicto «PASA …» o «FALLA …»; un rechazo cuenta sólo si lo dio la
-- restricción que el caso nombra.
--
-- La línea de abajo la lee el juez (`scripts/juzgar-suite-sql.mjs`): con menos
-- «PASA» de los que declara, la suite está en rojo aunque no haya ninguna FALLA.
-- juez: al menos 14 PASA

\set ON_ERROR_STOP on
-- Los mensajes del motor, en su idioma de origen: CAND-01c compara el de RLS,
-- que no nombra ninguna restricción.
SET lc_messages = 'C';
\set ST      '00000000-0000-4000-8000-000000000002'
\set ANDES   '00000000-0000-4000-8000-000000000003'
\set AGRI    '00000000-0000-4000-8000-000000000004'
\set UBB     '00000000-0000-4000-8000-000000000005'
\set MARIA   '00000000-0000-4000-8000-000000000031'
\set RODRIGO '00000000-0000-4000-8000-000000000032'
\set CARLA   '00000000-0000-4000-8000-000000000033'

-- KU: capacidad de UBB compartida con el ecosistema. KA: capacidad de Andes.
\set KU 'e3580000-0000-4000-8000-000000000001'
\set KA 'e3580000-0000-4000-8000-000000000002'
-- DG: desafío publicado de Agrícola. DA: desafío publicado de Andes.
\set DG 'd3580000-0000-4000-8000-000000000001'
\set DA 'd3580000-0000-4000-8000-000000000002'
-- Candidatos: CX y CY, los cruzados que Andes intenta colgar de DG; CA, uno de
-- Andes sobre su propio DA; CG, el de Agrícola sobre DG.
\set CX 'c3580000-0000-4000-8000-000000000001'
\set CY 'c3580000-0000-4000-8000-000000000002'
\set CZ 'c3580000-0000-4000-8000-000000000003'
\set CS 'c3580000-0000-4000-8000-000000000004'
\set CA 'c3580000-0000-4000-8000-0000000000a1'
\set CG 'c3580000-0000-4000-8000-0000000000b1'

-- De INVOCADOR y creada antes de bajar de rol: lo que ejecuta lo ejecuta el rol
-- vigente, con su RLS. Devuelve 'aceptado', 'cero' (RLS dejó la fila fuera de
-- alcance) o POR QUÉ se rechazó:
--     'rechazado <SQLSTATE> <restricción>'   si el error nombra una restricción
--     'rechazado <SQLSTATE> «<mensaje>»'     si no la nombra (un permiso, RLS)
CREATE FUNCTION pg_temp.intento_con_motivo(p_sql text) RETURNS text
LANGUAGE plpgsql AS $$
DECLARE
  n             bigint;
  v_estado      text;
  v_restriccion text;
  v_mensaje     text;
BEGIN
  BEGIN
    EXECUTE p_sql;
    GET DIAGNOSTICS n = ROW_COUNT;
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_estado = RETURNED_SQLSTATE, v_restriccion = CONSTRAINT_NAME, v_mensaje = MESSAGE_TEXT;
    RETURN 'rechazado ' || v_estado || ' ' || COALESCE(NULLIF(v_restriccion, ''), '«' || v_mensaje || '»');
  END;
  IF n = 0 THEN RETURN 'cero'; END IF;
  RETURN 'aceptado';
END
$$;

-- PASA sólo si el rechazo es exactamente el esperado. Si entró, o si lo tumbó
-- otra cosa, FALLA y dice cuál: un rechazo por otro motivo no acredita nada.
CREATE FUNCTION pg_temp.debe_rechazarlo_por(p_motivo text, p_esperado text, p_caso text, p_que text) RETURNS text
LANGUAGE sql AS $$
  SELECT CASE
    WHEN p_motivo = 'rechazado ' || p_esperado
      THEN 'PASA  ' || p_caso || ' (' || p_que || ')'
    WHEN p_motivo IN ('aceptado', 'cero')
      THEN 'FALLA ' || p_caso || ' (no lo rechazó nadie [' || p_motivo || '] — debía cumplirse: ' || p_que || ')'
    ELSE 'FALLA ' || p_caso || ' (se rechazó, pero NO por ' || p_esperado || ' [' || p_motivo || ']: el caso no mide lo que dice — ' || p_que || ')'
  END
$$;

-- El INSERT de un candidato en lista corta, como lo escribe una organización.
CREATE FUNCTION pg_temp.candidato(p_id text, p_org text, p_desafio text, p_capacidad text, p_persona text) RETURNS text
LANGUAGE sql AS $$
  SELECT format('INSERT INTO match_candidate (id, organization_id, challenge_id, capability_id, origin, rationale, status, shortlisted_by, shortlisted_at, created_by) VALUES (%L, %L, %L, %L, ''manual'', ''Fundamento del candidato de la suite 0099.'', ''en_shortlist'', %L, now(), %L)',
                p_id, p_org, p_desafio, p_capacidad, p_persona, p_persona)
$$;

-- Fija quién pregunta. `p_alcance` vacío = sin alcance declarado.
CREATE FUNCTION pg_temp.soy(p_org text, p_alcance text) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('vt.organization_id', p_org, true);
  PERFORM set_config('vt.alcance', p_alcance, true);
END
$$;

SET ROLE vt_app_runtime;

-- ---------------------------------------------------------------------------
\echo '== Partida: UBB comparte una capacidad; Andes declara una propia =='
BEGIN;
  SELECT pg_temp.soy(:'UBB', '');
  INSERT INTO capability (id, organization_id, subject_type, title, visibility, created_by)
  VALUES (:'KU', :'UBB', 'organizacion', 'Laboratorio de logistica', 'ecosistema', :'CARLA');
  SELECT pg_temp.soy(:'ANDES', '');
  INSERT INTO capability (id, organization_id, subject_type, title, visibility, created_by)
  VALUES (:'KA', :'ANDES', 'organizacion', 'Consultoria de procesos', 'institucional', :'MARIA');
COMMIT;

\echo '== Agrícola y Andes registran un desafío cada una y lo envían a revisión =='
BEGIN;
  SELECT pg_temp.soy(:'AGRI', '');
  INSERT INTO challenge (id, organization_id, created_by, title, objective, scope)
  VALUES (:'DG', :'AGRI', :'RODRIGO', 'Logistica de despacho', 'Ordenar el despacho', 'Bodega de San Carlos');
  UPDATE challenge SET status = 'submitted', updated_at = now() WHERE id = :'DG';
  SELECT pg_temp.soy(:'ANDES', '');
  INSERT INTO challenge (id, organization_id, created_by, title, objective, scope)
  VALUES (:'DA', :'ANDES', :'CARLA', 'Ordenar la bodega', 'Bajar las mermas', 'Bodega de Chillan');
  UPDATE challenge SET status = 'submitted', updated_at = now() WHERE id = :'DA';
COMMIT;

\echo '== La Secretaría Técnica los declara admisibles, y cada dueña envía el suyo a matching =='
BEGIN;
  SELECT pg_temp.soy(:'ST', 'admisibilidad');
  SELECT set_config('vt.identity_id', :'MARIA', true);
  UPDATE challenge SET status = 'admissible', reviewed_by = :'MARIA', reviewed_at = now(), updated_at = now()
   WHERE id IN (:'DG', :'DA');
COMMIT;
BEGIN;
  SELECT pg_temp.soy(:'AGRI', '');
  UPDATE challenge SET status = 'published', visibility = 'ecosystem', sent_to_matching_at = now(), updated_at = now()
   WHERE id = :'DG';
  SELECT pg_temp.soy(:'ANDES', '');
  UPDATE challenge SET status = 'published', visibility = 'ecosystem', sent_to_matching_at = now(), updated_at = now()
   WHERE id = :'DA';
COMMIT;

-- ---------------------------------------------------------------------------
\echo 'CAND-01 — EL CANDIDATO CRUZADO NO ENTRA: ni con capacidad ajena, ni propia, ni firmando como la dueña, ni como superusuario'
BEGIN;
  -- La partida, con veredicto: los dos desafíos están en matching y Andes no
  -- lee el de Agrícola. Sin esto los rechazos de abajo podrían ser de la 0037
  -- (desafío sin enviar) y no de la 0099.
  SELECT pg_temp.soy(:'ANDES', '');
  SELECT CASE WHEN (SELECT count(*) FROM challenge WHERE id = :'DG') = 0
               AND (SELECT count(*) FROM challenge WHERE id = :'DA' AND matchable) = 1
    THEN 'PASA  CAND-00 (partida: Andes no lee el desafío de Agrícola y el suyo está en matching)'
    ELSE 'FALLA CAND-00 (la partida no es la que se describe)' END AS resultado;

  -- #353 (0100): como `vt_app_runtime` una empresa ya no escribe candidatos y la
  -- pararía la RLS (42501) antes que la clave. CAND-01a y CAND-01b se escriben
  -- SIN RLS, con el inquilino de Andes, para medir la clave de la 0099.
  RESET ROLE;
  SELECT pg_temp.debe_rechazarlo_por(
           pg_temp.intento_con_motivo(pg_temp.candidato(:'CX', :'ANDES', :'DG', :'KU', :'MARIA')),
           '23503 match_candidate_desafio_de_su_organizacion', 'CAND-01a',
           'Andes no cuelga un candidato suyo, con la capacidad compartida de UBB, del desafío de Agrícola') AS resultado;
  SELECT pg_temp.debe_rechazarlo_por(
           pg_temp.intento_con_motivo(pg_temp.candidato(:'CY', :'ANDES', :'DG', :'KA', :'MARIA')),
           '23503 match_candidate_desafio_de_su_organizacion', 'CAND-01b',
           'ni con una capacidad propia') AS resultado;
  SET ROLE vt_app_runtime;
  -- Firmar la fila como la dueña no es salida: la política de la 0014 exige
  -- que la organización de la fila sea la del inquilino.
  SELECT pg_temp.debe_rechazarlo_por(
           pg_temp.intento_con_motivo(pg_temp.candidato(:'CZ', :'AGRI', :'DG', :'KU', :'MARIA')),
           '42501 «new row violates row-level security policy for table "match_candidate"»', 'CAND-01c',
           'ni escribiéndolo a nombre de Agrícola: lo para la RLS (0014; desde la 0100, la dueña que no es operador no tiene política de inserción)') AS resultado;
  -- #353 (X-08 del CONTRA). Un OPERADOR —la Secretaría Técnica, con su inquilino
  -- y sin alcance— cuelga un candidato propio del desafío de Agrícola. Desde H2
  -- lo para primero la RLS de la 0100 (`…lo_propone_el_operador_dueno` exige un
  -- desafío PUBLICADO DE SU organización); la 0099 queda de segunda barrera, y
  -- la miden CAND-01a/b sin RLS.
  SELECT pg_temp.soy(:'ST', '');
  SELECT set_config('vt.identity_id', :'MARIA', true);
  SELECT pg_temp.debe_rechazarlo_por(
           pg_temp.intento_con_motivo(pg_temp.candidato('c3580000-0000-4000-8000-0000000000f8', :'ST', :'DG', :'KU', :'MARIA')),
           '42501 «new row violates row-level security policy for table "match_candidate"»', 'CAND-01f',
           'ni un operador cuelga un candidato propio del desafío de Agrícola: lo para la RLS de la 0100, y detrás la 0099') AS resultado;
COMMIT;

-- La regla la pone el MOTOR: tampoco entra sin RLS de por medio. El
-- superusuario no pasa por políticas; si entrara, sería que sólo la RLS lo
-- impedía.
RESET ROLE;
SELECT pg_temp.debe_rechazarlo_por(
         pg_temp.intento_con_motivo(pg_temp.candidato(:'CS', :'ANDES', :'DG', :'KU', :'MARIA')),
         '23503 match_candidate_desafio_de_su_organizacion', 'CAND-01d',
         'ni escrito por un superusuario, que no pasa por RLS: lo impide la clave, no una política') AS resultado;
SET ROLE vt_app_runtime;

BEGIN;
  SELECT pg_temp.soy(:'ANDES', '');
  SELECT CASE WHEN (SELECT count(*) FROM match_candidate WHERE challenge_id = :'DG') = 0
    THEN 'PASA  CAND-01e (Andes no dejó ningún candidato sobre el desafío de Agrícola)'
    ELSE 'FALLA CAND-01e (quedó un candidato de Andes colgado del desafío de Agrícola)' END AS resultado;
COMMIT;

-- ---------------------------------------------------------------------------
\echo 'CAND-02 — NI MOVIENDO UNO PROPIO: un candidato de Andes no se pasa al desafío de Agrícola'
-- #353 (0100): una empresa dueña ya no escribe sus candidatos (eso lo mide
-- `m04-la-empresa-lee-su-matching.sql`). CAND-02 y CAND-03 miden la CLAVE de la
-- 0099, que vale para quien escriba: van sin RLS, con el inquilino puesto.
BEGIN;
  RESET ROLE;
  SELECT pg_temp.soy(:'ANDES', '');
  SELECT CASE pg_temp.intento_con_motivo(pg_temp.candidato(:'CA', :'ANDES', :'DA', :'KU', :'MARIA'))
    WHEN 'aceptado'
      THEN 'PASA  CAND-02a (Andes sí propone la capacidad de UBB para SU desafío: la clave no estorba lo legítimo)'
    ELSE 'FALLA CAND-02a (Andes no pudo proponer una capacidad para su propio desafío)' END AS resultado;
  SELECT pg_temp.debe_rechazarlo_por(
           pg_temp.intento_con_motivo(format('UPDATE match_candidate SET challenge_id = %L WHERE id = %L', :'DG', :'CA')),
           '23503 match_candidate_desafio_de_su_organizacion', 'CAND-02b',
           'y no lo cuelga después del desafío de Agrícola cambiándole el desafío') AS resultado;
  SELECT CASE WHEN (SELECT count(*) FROM match_candidate WHERE id = :'CA' AND challenge_id = :'DA') = 1
    THEN 'PASA  CAND-02c (el candidato sigue en el desafío de Andes)'
    ELSE 'FALLA CAND-02c (el candidato de Andes cambió de desafío)' END AS resultado;
  SET ROLE vt_app_runtime;
COMMIT;

-- ---------------------------------------------------------------------------
\echo 'CAND-03 — LA DUEÑA PROPONE LO SUYO, y la unicidad de siempre sigue en pie'
BEGIN;
  -- Lo que el candidato cruzado le impedía (N-2): proponer la capacidad de UBB
  -- para su propio desafío. Sin RLS (0100), con su inquilino.
  RESET ROLE;
  SELECT pg_temp.soy(:'AGRI', '');
  SELECT CASE pg_temp.intento_con_motivo(pg_temp.candidato(:'CG', :'AGRI', :'DG', :'KU', :'RODRIGO'))
    WHEN 'aceptado'
      THEN 'PASA  CAND-03a (Agrícola propone la capacidad de UBB para su desafío: nada invisible se lo impide)'
    ELSE 'FALLA CAND-03a (Agrícola no pudo proponer la capacidad de UBB para su propio desafío)' END AS resultado;
  SELECT CASE WHEN (SELECT count(*) FROM match_candidate WHERE challenge_id = :'DG') = 1
               AND (SELECT count(*) FROM match_candidate WHERE challenge_id = :'DG' AND capability_id = :'KU' AND id = :'CG') = 1
    THEN 'PASA  CAND-03b (y lo ve en su lista: es el único candidato de su desafío)'
    ELSE 'FALLA CAND-03b (la lista de Agrícola no es la que se describe)' END AS resultado;
  SELECT pg_temp.debe_rechazarlo_por(
           pg_temp.intento_con_motivo(pg_temp.candidato('c3580000-0000-4000-8000-0000000000b2', :'AGRI', :'DG', :'KU', :'RODRIGO')),
           '23505 match_candidate_unico', 'CAND-03c',
           'la misma capacidad no se propone dos veces para el mismo desafío') AS resultado;
  SET ROLE vt_app_runtime;
COMMIT;

-- ---------------------------------------------------------------------------
\echo 'CAND-04 — LA CLAVE, EN EL CATÁLOGO: compuesta, validada y en ese orden'
RESET ROLE;
SELECT CASE WHEN (
         SELECT count(*)
           FROM pg_constraint k
          WHERE k.conrelid = 'public.match_candidate'::regclass
            AND k.conname = 'match_candidate_desafio_de_su_organizacion'
            AND k.contype = 'f' AND k.convalidated AND k.confdeltype = 'c'
            AND k.confrelid = 'public.challenge'::regclass
            AND (SELECT array_agg(a.attname::text ORDER BY u.ord)
                   FROM unnest(k.conkey) WITH ORDINALITY AS u(attnum, ord)
                   JOIN pg_attribute a ON a.attrelid = k.conrelid AND a.attnum = u.attnum)
                = ARRAY['challenge_id', 'organization_id']
            AND (SELECT array_agg(a.attname::text ORDER BY u.ord)
                   FROM unnest(k.confkey) WITH ORDINALITY AS u(attnum, ord)
                   JOIN pg_attribute a ON a.attrelid = k.confrelid AND a.attnum = u.attnum)
                = ARRAY['id', 'organization_id']) = 1
  THEN 'PASA  CAND-04a (match_candidate_desafio_de_su_organizacion: (challenge_id, organization_id) contra challenge (id, organization_id), validada, ON DELETE CASCADE)'
  ELSE 'FALLA CAND-04a (la clave compuesta del candidato no está, o no tiene la forma que dice la 0099)' END AS resultado;
