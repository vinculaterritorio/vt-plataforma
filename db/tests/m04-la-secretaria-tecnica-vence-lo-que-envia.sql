-- m04-la-secretaria-tecnica-vence-lo-que-envia.sql — suite de ATAQUE de la
-- migración 0101 (#368).
--
-- Las invitaciones que envía la Secretaría Técnica al gestionar el matching de
-- un desafío ajeno (0095) son de la EMPRESA dueña (`organization_id`). Hasta la
-- 0101 nadie podía darlas por vencidas: la Secretaría Técnica no tenía política
-- de UPDATE y la empresa ya no escribe (0100). La 0101 le da a quien gestiona
-- UNA transición —`enviada` vencida → `expirada`— sobre las invitaciones del
-- desafío publicado cuyo matching gestiona, y ninguna otra.
--
-- Se mide por los dos lados:
--   · lo que DEBE PASAR: la Secretaría Técnica, con el alcance de matching, da
--     por vencida la invitación vencida que envió; la ve `expirada` ella y la
--     ve `expirada` la empresa; y puede invitar de nuevo (RF-010);
--   · lo que NO: una vigente; reescribir el mensaje, quién envió, cuándo, el
--     plazo o la nota; volver a abrirla; responderla, ni siendo la invitada;
--     sin el alcance o con otro; un operador de otra región; una organización
--     ajena; la empresa dueña; la invitada; un desafío cerrado. Y lo que cerró
--     el CONTRA de #353 sigue cerrado (H1, H2).
--
-- Requisitos: VT-M04-RF-007, VT-M04-RF-010, VT-SEC-TEN-001, VT-SEC-TEN-004.
--
-- Se ejecuta como `vt_app_runtime` (sin superusuario y sin BYPASSRLS) sobre la
-- base con el seed de desarrollo. El superusuario sólo declara regiones, crea
-- un operador de otra región y ADELANTA EL RELOJ de algunas invitaciones
-- (`sent_at` y `expires_at` en el pasado): una invitación no nace vencida por
-- ningún camino de la aplicación (0095, H3), y esperar catorce días no cabe en
-- una suite.
--
-- Imprime un veredicto por caso, con identificador ÚNICO. Una sola FALLA, o un
-- ERROR suelto, bloquea; y también que falten veredictos (lo lee
-- `scripts/juzgar-suite-sql.mjs`). Al añadir casos el número SUBE.
-- juez: al menos 41 PASA

\set ON_ERROR_STOP on
SET lc_messages = 'C';

\set UNACH   '00000000-0000-4000-8000-000000000001'
\set ST      '00000000-0000-4000-8000-000000000002'
\set ANDES   '00000000-0000-4000-8000-000000000003'
\set AGRI    '00000000-0000-4000-8000-000000000004'
\set UBB     '00000000-0000-4000-8000-000000000005'
\set MARIA   '00000000-0000-4000-8000-000000000031'
\set RODRIGO '00000000-0000-4000-8000-000000000032'
\set CARLA   '00000000-0000-4000-8000-000000000033'

-- Un operador de otra región (Biobío) y una persona suya.
\set OP2     '01010000-0000-4000-8000-000000000002'
-- Capacidades: KU1..KU4 de UBB, KS de la propia Secretaría Técnica.
\set KU1 '01010000-0000-4000-8000-0000000000a1'
\set KU2 '01010000-0000-4000-8000-0000000000a2'
\set KU3 '01010000-0000-4000-8000-0000000000a3'
\set KU4 '01010000-0000-4000-8000-0000000000a4'
\set KS  '01010000-0000-4000-8000-0000000000a5'
-- Desafíos: DA publicado de Agrícola; DC de Agrícola, que se cerrará; DS de la ST.
\set DA '01010000-0000-4000-8000-0000000000d1'
\set DC '01010000-0000-4000-8000-0000000000d2'
\set DS '01010000-0000-4000-8000-0000000000d3'
-- Candidatos: C1..C3 y CK (capacidad de la ST) en DA; CC en DC; CO en DS.
\set C1 '01010000-0000-4000-8000-0000000000c1'
\set C2 '01010000-0000-4000-8000-0000000000c2'
\set C3 '01010000-0000-4000-8000-0000000000c3'
\set CK '01010000-0000-4000-8000-0000000000c4'
\set CC '01010000-0000-4000-8000-0000000000c5'
\set CO '01010000-0000-4000-8000-0000000000c6'
-- Invitaciones. I1: vencida, a UBB (la que se vence). I2: vencida, a UBB (la
-- que se intenta reescribir). I3: VIGENTE, a UBB. IK: vencida, a la propia ST.
-- IKV: VIGENTE, a la propia ST. IC: vencida, en el desafío cerrado. IO: del
-- operador dueño en su desafío. IR: la nueva tras vencer I1 (RF-010).
\set I1  '01010000-0000-4000-8000-0000000000f1'
\set I2  '01010000-0000-4000-8000-0000000000f2'
\set I3  '01010000-0000-4000-8000-0000000000f3'
\set IK  '01010000-0000-4000-8000-0000000000f4'
\set IKV '01010000-0000-4000-8000-0000000000f5'
\set IC  '01010000-0000-4000-8000-0000000000f6'
\set IO  '01010000-0000-4000-8000-0000000000f7'
\set IR  '01010000-0000-4000-8000-0000000000f8'

-- De INVOCADOR y creadas antes de bajar de rol: lo que ejecutan lo ejecuta
-- `vt_app_runtime`, con su RLS. Devuelve 'aceptado', 'cero' (la sentencia no
-- tocó ninguna fila: RLS la dejó fuera de alcance) o POR QUÉ se rechazó.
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

CREATE FUNCTION pg_temp.soy(p_org text, p_alcance text, p_persona text) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('vt.organization_id', p_org, true);
  PERFORM set_config('vt.alcance', p_alcance, true);
  PERFORM set_config('vt.identity_id', p_persona, true);
END
$$;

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

CREATE FUNCTION pg_temp.debe_entrar(p_motivo text, p_caso text, p_que text) RETURNS text
LANGUAGE sql AS $$
  SELECT CASE
    WHEN p_motivo = 'aceptado' THEN 'PASA  ' || p_caso || ' (' || p_que || ')'
    ELSE 'FALLA ' || p_caso || ' (debía entrar y quedó [' || p_motivo || '] — ' || p_que || ')'
  END
$$;

CREATE FUNCTION pg_temp.debe_no_alcanzar(p_motivo text, p_caso text, p_que text) RETURNS text
LANGUAGE sql AS $$
  SELECT CASE
    WHEN p_motivo = 'cero' THEN 'PASA  ' || p_caso || ' (' || p_que || ')'
    ELSE 'FALLA ' || p_caso || ' (debía quedar fuera de alcance [cero] y quedó [' || p_motivo || '] — ' || p_que || ')'
  END
$$;

CREATE FUNCTION pg_temp.debe_quedar(p_visto text, p_esperado text, p_caso text, p_que text) RETURNS text
LANGUAGE sql AS $$
  SELECT CASE
    WHEN COALESCE(p_visto, 'sin fila') = p_esperado
      THEN 'PASA  ' || p_caso || ' (' || p_que || ')'
    ELSE 'FALLA ' || p_caso || ' (quedó [' || COALESCE(p_visto, 'sin fila') || '] y debía quedar [' || COALESCE(p_esperado, '?') || '] — ' || p_que || ')'
  END
$$;

-- La invitación tal como la ve quien pregunta: estado y lo que no debe moverse.
CREATE FUNCTION pg_temp.invitacion(p_id text) RETURNS text
LANGUAGE sql AS $$
  SELECT status || ' msg=' || COALESCE(message, '-') || ' envio=' || COALESCE(sent_by::text, '-')
         || ' resp=' || COALESCE(responded_at::text, '-')
    FROM collaboration_invitation WHERE id = p_id::uuid
$$;

-- Lo que la aplicación no deja hacer a una organización, como superusuario.
INSERT INTO organization (id, legal_name, kind, region) VALUES
  (:'OP2', 'Secretaría Técnica de prueba (0101)', 'operador', 'Biobío');
UPDATE organization SET region = 'Ñuble' WHERE id IN (:'ST', :'AGRI', :'UBB');
UPDATE organization SET region = NULL WHERE id = :'ANDES';

SET ROLE vt_app_runtime;

-- ---------------------------------------------------------------------------
\echo '-- Partida: capacidades, dos desafíos publicados de Agrícola y uno de la ST'
BEGIN;
  SELECT pg_temp.soy(:'UBB', '', :'CARLA');
  INSERT INTO capability (id, organization_id, subject_type, title, visibility, created_by) VALUES
    (:'KU1', :'UBB', 'organizacion', 'Laboratorio de frio (0101)',  'ecosistema', :'CARLA'),
    (:'KU2', :'UBB', 'organizacion', 'Centro de envases (0101)',    'ecosistema', :'CARLA'),
    (:'KU3', :'UBB', 'organizacion', 'Grupo de logistica (0101)',   'ecosistema', :'CARLA'),
    (:'KU4', :'UBB', 'organizacion', 'Grupo de riego (0101)',       'ecosistema', :'CARLA');

  SELECT pg_temp.soy(:'AGRI', '', :'RODRIGO');
  INSERT INTO challenge (id, organization_id, created_by, title, status, visibility, reviewed_by, reviewed_at, sent_to_matching_at) VALUES
    (:'DA', :'AGRI', :'RODRIGO', 'Desafio de Agricola (0101)',            'published', 'ecosystem', :'MARIA', now(), now()),
    (:'DC', :'AGRI', :'RODRIGO', 'Desafio de Agricola que cierra (0101)', 'published', 'ecosystem', :'MARIA', now(), now());

  SELECT pg_temp.soy(:'ST', '', :'MARIA');
  INSERT INTO capability (id, organization_id, subject_type, title, visibility, created_by)
  VALUES (:'KS', :'ST', 'organizacion', 'Mesa tecnica (0101)', 'ecosistema', :'MARIA');
  INSERT INTO challenge (id, organization_id, created_by, title, status, visibility, reviewed_by, reviewed_at, sent_to_matching_at)
  VALUES (:'DS', :'ST', :'MARIA', 'Desafio de la Secretaria (0101)', 'published', 'ecosystem', :'CARLA', now(), now());
  -- El operador dueño propone, pone en lista corta e invita en lo suyo (0100).
  INSERT INTO match_candidate (id, organization_id, challenge_id, capability_id, origin, rationale, created_by)
  VALUES (:'CO', :'ST', :'DS', :'KU4', 'manual', 'Trabajan riego tecnificado.', :'MARIA');
  UPDATE match_candidate SET status = 'en_shortlist', shortlisted_by = :'MARIA', shortlisted_at = now(), updated_at = now()
   WHERE id = :'CO';
  INSERT INTO collaboration_invitation (id, organization_id, candidate_id, sent_by, message, expires_at)
  VALUES (:'IO', :'ST', :'CO', :'MARIA', 'Mensaje del operador dueño.', now() + interval '14 days');
COMMIT;

BEGIN;
  -- La Secretaría Técnica gestiona el matching de Agrícola (0095).
  SELECT pg_temp.soy(:'ST', 'matching', :'MARIA');
  INSERT INTO match_candidate (id, organization_id, challenge_id, capability_id, origin, rationale, created_by) VALUES
    (:'C1', :'AGRI', :'DA', :'KU1', 'manual', 'Tienen camara de frio experimental.', :'MARIA'),
    (:'C2', :'AGRI', :'DA', :'KU2', 'manual', 'Trabajan envases que conservan.',     :'MARIA'),
    (:'C3', :'AGRI', :'DA', :'KU3', 'manual', 'Modelan rutas de despacho en frio.',  :'MARIA'),
    (:'CK', :'AGRI', :'DA', :'KS',  'manual', 'La mesa tecnica puede acompañar.',    :'MARIA'),
    (:'CC', :'AGRI', :'DC', :'KU1', 'manual', 'Tienen camara de frio experimental.', :'MARIA');
  UPDATE match_candidate SET status = 'en_shortlist', shortlisted_by = :'MARIA', shortlisted_at = now(), updated_at = now()
   WHERE id IN (:'C1', :'C2', :'C3', :'CK', :'CC');
  INSERT INTO collaboration_invitation (id, organization_id, candidate_id, sent_by, message, expires_at) VALUES
    (:'I1',  :'AGRI', :'C1', :'MARIA', 'Nos interesa su laboratorio.', now() + interval '14 days'),
    (:'I2',  :'AGRI', :'C2', :'MARIA', 'Nos interesa su centro.',      now() + interval '14 days'),
    (:'I3',  :'AGRI', :'C3', :'MARIA', 'Nos interesa su grupo.',       now() + interval '14 days'),
    (:'IK',  :'AGRI', :'CK', :'MARIA', 'La mesa acompaña.',            now() + interval '14 days'),
    (:'IC',  :'AGRI', :'CC', :'MARIA', 'Para el desafio que cierra.',  now() + interval '14 days');
COMMIT;

-- El reloj, adelantado como superusuario: I1, I2, IK e IC vencieron ayer. I3
-- sigue vigente. Sin inquilino, ningún disparador mira la escritura.
RESET ROLE;
UPDATE collaboration_invitation
   SET sent_at = now() - interval '15 days', expires_at = now() - interval '1 day'
 WHERE id IN (:'I1', :'I2', :'IK', :'IC');
SET ROLE vt_app_runtime;

BEGIN;
  -- Agrícola cierra DC: la búsqueda terminó.
  SELECT pg_temp.soy(:'AGRI', '', :'RODRIGO');
  UPDATE challenge SET status = 'closed', closed_at = now(), closed_by = :'RODRIGO',
         closure_reason = 'Ya encontramos con quien trabajar.', updated_at = now()
   WHERE id = :'DC';
COMMIT;

-- ---------------------------------------------------------------------------
\echo 'VEN-01 — ANTES de vencerla: la ST y la empresa la ven «enviada», aunque el plazo pasó'
BEGIN;
  SELECT pg_temp.soy(:'ST', 'matching', :'MARIA');
  SELECT pg_temp.debe_quedar(
           (SELECT status || ' vencida=' || (expires_at <= now())::text FROM collaboration_invitation WHERE id = :'I1'),
           'enviada vencida=true', 'VEN-01a', 'la ST lee la invitación que envió: enviada, con el plazo pasado') AS resultado;
  SELECT pg_temp.soy(:'AGRI', '', :'RODRIGO');
  SELECT pg_temp.debe_quedar(
           (SELECT status FROM collaboration_invitation WHERE id = :'I1'),
           'enviada', 'VEN-01b', 'la empresa dueña la lee igual: enviada') AS resultado;
COMMIT;

-- ---------------------------------------------------------------------------
\echo 'VEN-02 — LO QUE DEBE PASAR: la ST la da por vencida, todos la ven vencida, y se invita de nuevo'
BEGIN;
  SELECT pg_temp.soy(:'ST', 'matching', :'MARIA');
  SELECT pg_temp.debe_entrar(pg_temp.intento_con_motivo(format(
           'UPDATE collaboration_invitation SET status = ''expirada'' WHERE id = %L', :'I1')),
         'VEN-02a', 'con el alcance de matching, la ST da por vencida la invitación vencida que envió en nombre de Agrícola') AS resultado;
  SELECT pg_temp.debe_quedar(pg_temp.invitacion(:'I1'),
           'expirada msg=Nos interesa su laboratorio. envio=' || :'MARIA' || ' resp=-',
           'VEN-02b', 'la ST la lee expirada, con su mensaje, quién la envió y sin respuesta') AS resultado;
  -- RF-010: con la anterior vencida, se invita de nuevo al mismo candidato.
  SELECT pg_temp.debe_entrar(pg_temp.intento_con_motivo(format(
           'INSERT INTO collaboration_invitation (id, organization_id, candidate_id, sent_by, expires_at) '
           'VALUES (%L, %L, %L, %L, now() + interval ''14 days'')', :'IR', :'AGRI', :'C1', :'MARIA')),
         'VEN-02c', 'e invita de nuevo al candidato (RF-010)') AS resultado;
  -- La materialización es por desafío: así la escribe el API (WHERE challenge_id).
  -- Sobre todo DA sólo alcanza lo vencido: I2 e IK; I3 sigue vigente.
  SELECT pg_temp.debe_quedar(
           (SELECT string_agg(id::text || '=' || status, ',' ORDER BY id) FROM collaboration_invitation
             WHERE challenge_id = :'DA' AND id IN (:'I2', :'I3', :'IK')),
           :'I2' || '=enviada,' || :'I3' || '=enviada,' || :'IK' || '=enviada',
           'VEN-02d', 'las otras tres siguen enviadas antes de pasar por el desafío entero') AS resultado;
COMMIT;
BEGIN;
  SELECT pg_temp.soy(:'AGRI', '', :'RODRIGO');
  SELECT pg_temp.debe_quedar(
           (SELECT string_agg(id::text || '=' || status, ',' ORDER BY id) FROM collaboration_invitation WHERE id IN (:'I1', :'IR')),
           :'I1' || '=expirada,' || :'IR' || '=enviada',
           'VEN-02e', 'la empresa dueña lee la vencida como expirada y la nueva como enviada, sin haber escrito nada') AS resultado;
COMMIT;

-- ---------------------------------------------------------------------------
\echo 'VEN-03 — LO QUE LA ST NO HACE: sólo vence; no reescribe, no reabre, no responde'
BEGIN;
  SELECT pg_temp.soy(:'ST', 'matching', :'MARIA');
  SELECT pg_temp.debe_no_alcanzar(pg_temp.intento_con_motivo(format(
           'UPDATE collaboration_invitation SET status = ''expirada'' WHERE id = %L', :'I3')),
         'VEN-03a', 'no da por vencida una invitación vigente') AS resultado;
  SELECT pg_temp.debe_rechazarlo_por(pg_temp.intento_con_motivo(format(
           'UPDATE collaboration_invitation SET status = ''expirada'', message = ''Otro mensaje.'' WHERE id = %L', :'I2')),
         '23514 collaboration_invitation_quien_gestiona_solo_la_vence', 'VEN-03b',
         'al vencerla no reescribe el mensaje') AS resultado;
  SELECT pg_temp.debe_rechazarlo_por(pg_temp.intento_con_motivo(format(
           'UPDATE collaboration_invitation SET status = ''expirada'', sent_by = %L WHERE id = %L', :'CARLA', :'I2')),
         '23514 collaboration_invitation_quien_gestiona_solo_la_vence', 'VEN-03c',
         'ni quién la envió') AS resultado;
  SELECT pg_temp.debe_rechazarlo_por(pg_temp.intento_con_motivo(format(
           'UPDATE collaboration_invitation SET status = ''expirada'', sent_at = sent_at - interval ''1 day'' WHERE id = %L', :'I2')),
         '23514 collaboration_invitation_quien_gestiona_solo_la_vence', 'VEN-03d',
         'ni cuándo se envió') AS resultado;
  SELECT pg_temp.debe_rechazarlo_por(pg_temp.intento_con_motivo(format(
           'UPDATE collaboration_invitation SET status = ''expirada'', expires_at = expires_at - interval ''1 hour'' WHERE id = %L', :'I2')),
         '23514 collaboration_invitation_quien_gestiona_solo_la_vence', 'VEN-03e',
         'ni el plazo, aunque siga en el pasado') AS resultado;
  SELECT pg_temp.debe_rechazarlo_por(pg_temp.intento_con_motivo(format(
           'UPDATE collaboration_invitation SET status = ''expirada'', response_note = ''Nota de la ST.'' WHERE id = %L', :'I2')),
         '23514 collaboration_invitation_quien_gestiona_solo_la_vence', 'VEN-03f',
         'ni le pone una nota de respuesta') AS resultado;
  SELECT pg_temp.debe_rechazarlo_por(pg_temp.intento_con_motivo(format(
           'UPDATE collaboration_invitation SET expires_at = now() + interval ''30 days'' WHERE id = %L', :'I2')),
         '23514 collaboration_invitation_quien_gestiona_solo_la_vence', 'VEN-03g',
         'no la reabre alargando el plazo de una vencida') AS resultado;
  SELECT pg_temp.debe_rechazarlo_por(pg_temp.intento_con_motivo(format(
           'UPDATE collaboration_invitation SET status = ''enviada'' WHERE id = %L', :'I2')),
         '23514 collaboration_invitation_quien_gestiona_solo_la_vence', 'VEN-03h',
         'ni la «toca» dejándola enviada') AS resultado;
  SELECT pg_temp.debe_no_alcanzar(pg_temp.intento_con_motivo(format(
           'UPDATE collaboration_invitation SET status = ''enviada'' WHERE id = %L', :'I1')),
         'VEN-03i', 'una ya expirada no la devuelve a enviada: la política sólo alcanza enviadas') AS resultado;
  -- Responder. La ST es además la INVITADA de IK e IKV (capacidad suya). Con
  -- el alcance de matching no responde, ni vencida ni vigente.
  SELECT pg_temp.debe_rechazarlo_por(pg_temp.intento_con_motivo(format(
           'UPDATE collaboration_invitation SET status = ''rechazada'', responded_at = now(), responded_side = ''invitada'', responded_by = %L WHERE id = %L',
           :'MARIA', :'IK')),
         '23514 collaboration_invitation_no_se_responde_vencida', 'VEN-03j',
         'no responde una vencida, ni siendo la invitada') AS resultado;
  SELECT pg_temp.debe_rechazarlo_por(pg_temp.intento_con_motivo(format(
           'UPDATE collaboration_invitation SET status = ''expirada'', responded_side = ''invitada'' WHERE id = %L', :'IK')),
         '23514 collaboration_invitation_quien_gestiona_solo_la_vence', 'VEN-03k',
         'ni la vence escribiendo de qué lado se respondió') AS resultado;
COMMIT;
BEGIN;
  SELECT pg_temp.soy(:'ST', 'matching', :'MARIA');
  SELECT pg_temp.debe_entrar(pg_temp.intento_con_motivo(format(
           'INSERT INTO collaboration_invitation (id, organization_id, candidate_id, sent_by, expires_at) '
           'VALUES (%L, %L, %L, %L, now() + interval ''14 days'')', :'IKV', :'AGRI', :'CK', :'MARIA')),
         'VEN-03l', 'invita de nuevo a su propia capacidad (la anterior, IK, vencida)') AS resultado;
  SELECT pg_temp.debe_no_alcanzar(pg_temp.intento_con_motivo(format(
           'UPDATE collaboration_invitation SET status = ''aceptada'', responded_at = now(), responded_side = ''invitada'', responded_by = %L WHERE id = %L',
           :'MARIA', :'IKV')),
         'VEN-03m', 'con el alcance de matching no acepta la vigente en la que es la invitada: eso es con el de invitación') AS resultado;
COMMIT;

-- ---------------------------------------------------------------------------
\echo 'VEN-04 — QUIÉN MÁS NO LA VENCE: sin alcance, otro alcance, otra región, ajenas, la dueña, la invitada, un desafío cerrado'
BEGIN;
  SELECT pg_temp.soy(:'ST', '', :'MARIA');
  SELECT pg_temp.debe_no_alcanzar(pg_temp.intento_con_motivo(format(
           'UPDATE collaboration_invitation SET status = ''expirada'' WHERE id = %L', :'I2')),
         'VEN-04a', 'la ST sin declarar el alcance no la alcanza') AS resultado;
  SELECT pg_temp.soy(:'ST', 'admisibilidad', :'MARIA');
  SELECT pg_temp.debe_no_alcanzar(pg_temp.intento_con_motivo(format(
           'UPDATE collaboration_invitation SET status = ''expirada'' WHERE id = %L', :'I2')),
         'VEN-04b', 'ni con el alcance de admisibilidad') AS resultado;
  SELECT pg_temp.soy(:'ST', 'invitacion', :'MARIA');
  SELECT pg_temp.debe_no_alcanzar(pg_temp.intento_con_motivo(format(
           'UPDATE collaboration_invitation SET status = ''expirada'' WHERE id = %L', :'IK')),
         'VEN-04c', 'ni con el de invitación, donde es la invitada de IK') AS resultado;
  SELECT pg_temp.soy(:'OP2', 'matching', '');
  SELECT pg_temp.debe_no_alcanzar(pg_temp.intento_con_motivo(format(
           'UPDATE collaboration_invitation SET status = ''expirada'' WHERE id = %L', :'I2')),
         'VEN-04d', 'un operador de otra región no la alcanza') AS resultado;
  SELECT pg_temp.soy(:'ANDES', 'matching', :'MARIA');
  SELECT pg_temp.debe_no_alcanzar(pg_temp.intento_con_motivo(format(
           'UPDATE collaboration_invitation SET status = ''expirada'' WHERE id = %L', :'I2')),
         'VEN-04e', 'una organización ajena, declarando el alcance, tampoco') AS resultado;
  SELECT pg_temp.soy(:'AGRI', '', :'RODRIGO');
  SELECT pg_temp.debe_no_alcanzar(pg_temp.intento_con_motivo(format(
           'UPDATE collaboration_invitation SET status = ''expirada'' WHERE id = %L', :'I2')),
         'VEN-04f', 'la empresa dueña no escribe por la ST: no la vence (0100)') AS resultado;
  SELECT pg_temp.soy(:'AGRI', 'matching', :'RODRIGO');
  SELECT pg_temp.debe_no_alcanzar(pg_temp.intento_con_motivo(format(
           'UPDATE collaboration_invitation SET status = ''expirada'' WHERE id = %L', :'I2')),
         'VEN-04g', 'ni declarando el alcance de matching: no es operador') AS resultado;
  SELECT pg_temp.soy(:'UBB', 'invitacion', :'CARLA');
  SELECT pg_temp.debe_no_alcanzar(pg_temp.intento_con_motivo(format(
           'UPDATE collaboration_invitation SET status = ''expirada'' WHERE id = %L', :'I2')),
         'VEN-04h', 'la invitada no da por vencida la invitación que recibió') AS resultado;
  SELECT pg_temp.soy(:'ST', 'matching', :'MARIA');
  SELECT pg_temp.debe_no_alcanzar(pg_temp.intento_con_motivo(format(
           'UPDATE collaboration_invitation SET status = ''expirada'' WHERE id = %L', :'IC')),
         'VEN-04i', 'la ST no alcanza la invitación vencida de un desafío cerrado: ya no gestiona su matching') AS resultado;
  SELECT pg_temp.debe_quedar(pg_temp.invitacion(:'I2'),
           'enviada msg=Nos interesa su centro. envio=' || :'MARIA' || ' resp=-',
           'VEN-04j', 'tras todos los intentos, I2 sigue como se envió') AS resultado;
COMMIT;

-- ---------------------------------------------------------------------------
\echo 'VEN-05 — lo que cerró el CONTRA de #353 sigue cerrado (H1, H2)'
BEGIN;
  -- H2: el operador dueño no reescribe lo que envió en lo suyo.
  SELECT pg_temp.soy(:'ST', '', :'MARIA');
  SELECT pg_temp.debe_rechazarlo_por(pg_temp.intento_con_motivo(format(
           'UPDATE collaboration_invitation SET message = ''Reescrito.'' WHERE id = %L', :'IO')),
         '23514 collaboration_invitation_el_operador_dueno_no_la_reescribe', 'VEN-05a',
         'H2: el operador dueño no reescribe el mensaje de su invitación') AS resultado;
  -- Y declarando el alcance de matching sobre lo suyo, tampoco: es su fila.
  SELECT pg_temp.soy(:'ST', 'matching', :'MARIA');
  SELECT pg_temp.debe_rechazarlo_por(pg_temp.intento_con_motivo(format(
           'UPDATE collaboration_invitation SET message = ''Reescrito.'' WHERE id = %L', :'IO')),
         '23514 collaboration_invitation_el_operador_dueno_no_la_reescribe', 'VEN-05b',
         'H2: ni con el alcance de matching declarado') AS resultado;
COMMIT;
BEGIN;
  -- H1: la dueña que escribe como invitada queda bajo las reglas de la invitada.
  -- Agrícola no es la invitada de I3 (lo es UBB): con el alcance de invitación no la toca.
  SELECT pg_temp.soy(:'AGRI', 'invitacion', :'RODRIGO');
  SELECT pg_temp.debe_no_alcanzar(pg_temp.intento_con_motivo(format(
           'UPDATE collaboration_invitation SET status = ''expirada'' WHERE id = %L', :'I3')),
         'VEN-05c', 'H1: la dueña con el alcance de invitación no vence la invitación que no recibió') AS resultado;
COMMIT;

-- ---------------------------------------------------------------------------
\echo 'VEN-06 — el catálogo: la política nueva es una, de UPDATE, y sólo de vencer'
BEGIN;
  SELECT pg_temp.debe_quedar(
           (SELECT cmd || ' ' || permissive || ' ' || array_to_string(roles, ',') FROM pg_policies
             WHERE tablename = 'collaboration_invitation'
               AND policyname = 'collaboration_invitation_la_vence_quien_gestiona_el_matching'),
           'UPDATE PERMISSIVE public', 'VEN-06a', 'la política de vencer es de UPDATE, permisiva y de todos los roles') AS resultado;
  SELECT pg_temp.debe_quedar(
           (SELECT (position('''enviada''' IN qual) > 0 AND position('expires_at <= now()' IN qual) > 0
                    AND position('''expirada''' IN with_check) > 0 AND position('responded_at IS NULL' IN with_check) > 0)::text
              FROM pg_policies
             WHERE tablename = 'collaboration_invitation'
               AND policyname = 'collaboration_invitation_la_vence_quien_gestiona_el_matching'),
           'true', 'VEN-06b', 'alcanza sólo enviadas vencidas y sólo las deja expiradas, sin respuesta') AS resultado;
COMMIT;

-- ---------------------------------------------------------------------------
\echo 'VEN-07 — el OPERADOR DUEÑO: sólo vence lo vencido y nada vuelve a enviada (QA-24 del CONTRA de #368)'
\set IO2 '01010000-0000-4000-8000-0000000000f9'
BEGIN;
  SELECT pg_temp.soy(:'ST', '', :'MARIA');
  SELECT pg_temp.debe_rechazarlo_por(pg_temp.intento_con_motivo(format(
           'UPDATE collaboration_invitation SET status = ''expirada'' WHERE id = %L', :'IO')),
         '23514 collaboration_invitation_solo_vence_lo_vencido', 'VEN-07a',
         'el operador dueño no da por vencida su invitación vigente') AS resultado;
  SELECT pg_temp.debe_quedar(
           (SELECT count(*) FROM collaboration_invitation
             WHERE candidate_id = :'CO' AND status = 'enviada' AND expires_at > now())::text,
           '1', 'VEN-07b', 'y por eso no puede tener dos enviadas vigentes al mismo candidato: sigue habiendo una') AS resultado;
COMMIT;
RESET ROLE;
UPDATE collaboration_invitation
   SET sent_at = now() - interval '15 days', expires_at = now() - interval '1 day'
 WHERE id = :'IO';
SET ROLE vt_app_runtime;
BEGIN;
  SELECT pg_temp.soy(:'ST', '', :'MARIA');
  SELECT pg_temp.debe_entrar(pg_temp.intento_con_motivo(format(
           'UPDATE collaboration_invitation SET status = ''expirada'' WHERE id = %L', :'IO')),
         'VEN-07c', 'vencido el plazo, el operador dueño sí la da por vencida') AS resultado;
  SELECT pg_temp.debe_entrar(pg_temp.intento_con_motivo(format(
           'INSERT INTO collaboration_invitation (id, organization_id, candidate_id, sent_by, expires_at) '
           'VALUES (%L, %L, %L, %L, now() + interval ''14 days'')', :'IO2', :'ST', :'CO', :'MARIA')),
         'VEN-07d', 'e invita de nuevo (RF-010)') AS resultado;
  SELECT pg_temp.debe_rechazarlo_por(pg_temp.intento_con_motivo(format(
           'UPDATE collaboration_invitation SET status = ''enviada'' WHERE id = %L', :'IO')),
         '23514 collaboration_invitation_no_vuelve_a_enviada', 'VEN-07e',
         'la vieja no vuelve a enviada (QA-24d: eran dos enviadas al mismo candidato)') AS resultado;
  SELECT pg_temp.debe_quedar(
           (SELECT string_agg(status, ',' ORDER BY sent_at) FROM collaboration_invitation WHERE candidate_id = :'CO'),
           'expirada,enviada', 'VEN-07f', 'queda una vencida y una enviada') AS resultado;
COMMIT;
