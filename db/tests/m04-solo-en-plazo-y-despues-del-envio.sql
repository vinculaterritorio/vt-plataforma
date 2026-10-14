-- m04-solo-en-plazo-y-despues-del-envio.sql — suite de ATAQUE de la migración
-- 0096 (#357; decisión interina I-19 del concilio del 14-10-2026).
--
-- Lo que la 0096 cierra, medido antes de escribirla sobre una base construida
-- hasta la 0094 (`m04-la-invitada-lee-y-responde.sql`, INV-21f, «aceptado»):
--   1. EL PLAZO. A la organización que invita la base no le pedía el plazo: por
--      SQL anotaba «aceptada» una invitación vencida, y con eso la invitada
--      pasaba a leer el desafío. También al insertarla ya respondida.
--   2. LA FECHA. Ningún CHECK decía que una respuesta llega después del envío.
--
-- Cada ataque es una respuesta BIEN FORMADA —su lado, su persona, la hora de la
-- transacción— con UNA cosa cambiada, y PASA sólo si la rechaza la restricción
-- que guarda esa cosa (la lección de T-1 de #343, que esta suite hereda).
-- Junto a cada regla va el lado que debe pasar: una guarda que lo rechazara
-- todo también daría «rechazado».
--
-- Requisitos: VT-M04-RF-007, VT-IAM-RF-009, VT-SEC-AUD-001.
--
-- Se ejecuta como `vt_app_runtime` (sin superusuario y sin BYPASSRLS) sobre la
-- base con el seed de desarrollo. Una sola FALLA, o un ERROR suelto, bloquea; y
-- también que falten veredictos (lo lee `scripts/juzgar-suite-sql.mjs`):
-- juez: al menos 18 PASA

\set ON_ERROR_STOP on
SET lc_messages = 'C';
\set UNACH   '00000000-0000-4000-8000-000000000001'
\set ST      '00000000-0000-4000-8000-000000000002'
\set AGRI    '00000000-0000-4000-8000-000000000004'
\set UBB     '00000000-0000-4000-8000-000000000005'
\set MARIA   '00000000-0000-4000-8000-000000000031'
\set RODRIGO '00000000-0000-4000-8000-000000000032'
\set CARLA   '00000000-0000-4000-8000-000000000033'

-- Capacidades de UBB: K1 y K2 (para los desafíos de Agrícola), KU (para el suyo).
\set K1 'e3570000-0000-4000-8000-000000000001'
\set K2 'e3570000-0000-4000-8000-000000000002'
\set KU 'e3570000-0000-4000-8000-0000000000f1'
-- Desafíos. D1: de Agrícola, sólo con invitaciones VENCIDAS (a UBB nada le
-- abre su lectura). D2: de Agrícola, con invitaciones en plazo. DU: de UBB, que
-- se invita a sí misma.
\set D1 'd3570000-0000-4000-8000-000000000001'
\set D2 'd3570000-0000-4000-8000-000000000002'
\set DU 'd3570000-0000-4000-8000-0000000000f1'
\set C1 'c3570000-0000-4000-8000-000000000001'
\set C2 'c3570000-0000-4000-8000-000000000002'
\set CU 'c3570000-0000-4000-8000-0000000000f1'
-- Invitaciones.
\set IA 'a3570000-0000-4000-8000-000000000001'
\set IB 'a3570000-0000-4000-8000-000000000002'
\set IC 'a3570000-0000-4000-8000-000000000003'
\set IF 'a3570000-0000-4000-8000-000000000004'
\set IU 'a3570000-0000-4000-8000-0000000000f1'
\set IN1 'a3570000-0000-4000-8000-0000000000a1'
\set IN2 'a3570000-0000-4000-8000-0000000000a2'
\set IN3 'a3570000-0000-4000-8000-0000000000a3'

-- De INVOCADOR y creada antes de bajar de rol: lo que ejecuta lo ejecuta
-- `vt_app_runtime`, con su RLS. Devuelve 'aceptado', 'cero' (RLS dejó la fila
-- fuera de alcance) o POR QUÉ se rechazó: 'rechazado <SQLSTATE> <restricción>'.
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

CREATE FUNCTION pg_temp.soy(p_org text, p_alcance text) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('vt.organization_id', p_org, true);
  PERFORM set_config('vt.alcance', p_alcance, true);
END
$$;

CREATE FUNCTION pg_temp.persona(p_identidad text) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('vt.identity_id', p_identidad, true);
END
$$;

-- La cláusula SET de una respuesta bien formada, como la escribe el API.
CREATE FUNCTION pg_temp.responde(p_estado text, p_lado text, p_persona text) RETURNS text
LANGUAGE sql AS $$
  SELECT format('status = %L, responded_at = now(), responded_side = %L, responded_by = %L',
                p_estado, p_lado, p_persona)
$$;

CREATE FUNCTION pg_temp.debe_rechazarlo(p_motivo text, p_restriccion text, p_caso text, p_que text) RETURNS text
LANGUAGE sql AS $$
  SELECT CASE
    WHEN p_motivo = 'rechazado 23514 ' || p_restriccion
      THEN 'PASA  ' || p_caso || ' (' || p_que || ')'
    WHEN p_motivo IN ('aceptado', 'cero')
      THEN 'FALLA ' || p_caso || ' (no lo rechazó nadie [' || p_motivo || '] — debía cumplirse: ' || p_que || ')'
    ELSE 'FALLA ' || p_caso || ' (se rechazó, pero NO por ' || p_restriccion || ' [' || p_motivo || ']: el caso no mide lo que dice — ' || p_que || ')'
  END
$$;

CREATE FUNCTION pg_temp.debe_entrar(p_motivo text, p_caso text, p_que text) RETURNS text
LANGUAGE sql AS $$
  SELECT CASE WHEN p_motivo = 'aceptado'
    THEN 'PASA  ' || p_caso || ' (' || p_que || ')'
    ELSE 'FALLA ' || p_caso || ' (debía entrar y no entró [' || p_motivo || ']: ' || p_que || ')'
  END
$$;

SET ROLE vt_app_runtime;

-- ---------------------------------------------------------------------------
\echo '== Partida: UBB comparte tres capacidades; Agrícola publica dos desafíos y UBB uno propio =='
BEGIN;
  SELECT pg_temp.soy(:'UBB', '');
  INSERT INTO capability (id, organization_id, subject_type, title, visibility, created_by) VALUES
    (:'K1', :'UBB', 'organizacion', 'Laboratorio de frio',      'ecosistema', :'CARLA'),
    (:'K2', :'UBB', 'organizacion', 'Centro de biomateriales',  'ecosistema', :'CARLA'),
    (:'KU', :'UBB', 'organizacion', 'Planta piloto propia',     'ecosistema', :'CARLA');
  INSERT INTO challenge (id, organization_id, created_by, title, objective, scope)
  VALUES (:'DU', :'UBB', :'CARLA', 'Desafio de la propia universidad', 'Objetivo escrito', 'Alcance escrito');
  UPDATE challenge SET status = 'submitted', updated_at = now() WHERE id = :'DU';
  SELECT pg_temp.soy(:'AGRI', '');
  INSERT INTO challenge (id, organization_id, created_by, title, objective, scope) VALUES
    (:'D1', :'AGRI', :'RODRIGO', 'Frio en poscosecha',    'Reducir la perdida',  'Packing de Chillan'),
    (:'D2', :'AGRI', :'RODRIGO', 'Envases compostables',  'Cambiar el envase',   'Linea de berries');
  UPDATE challenge SET status = 'submitted', updated_at = now() WHERE id IN (:'D1', :'D2');
COMMIT;
BEGIN;
  SELECT pg_temp.soy(:'ST', 'admisibilidad');
  SELECT pg_temp.persona(:'MARIA');
  UPDATE challenge SET status = 'admissible', reviewed_by = :'MARIA', reviewed_at = now(), updated_at = now()
   WHERE id IN (:'D1', :'D2', :'DU');
COMMIT;
BEGIN;
  SELECT pg_temp.soy(:'AGRI', '');
  UPDATE challenge SET status = 'published', visibility = 'ecosystem', sent_to_matching_at = now(), updated_at = now()
   WHERE id IN (:'D1', :'D2');
  INSERT INTO match_candidate (id, organization_id, challenge_id, capability_id, origin, rationale, status, shortlisted_by, shortlisted_at, created_by) VALUES
    (:'C1', :'AGRI', :'D1', :'K1', 'manual', 'Tienen camara de frio experimental.', 'en_shortlist', :'RODRIGO', now(), :'RODRIGO'),
    (:'C2', :'AGRI', :'D2', :'K2', 'manual', 'Desarrollan envases compostables.',   'en_shortlist', :'RODRIGO', now(), :'RODRIGO');
  -- IA: a UBB sobre D1, enviada hace veinte días y VENCIDA hace seis, sin materializar.
  -- IB: a UBB sobre D2, enviada hace diez días y EN PLAZO cuatro más.
  -- IC: a UBB sobre D2, recién enviada y en plazo (la responde la invitada).
  INSERT INTO collaboration_invitation (id, organization_id, candidate_id, sent_by, sent_at, expires_at) VALUES
    (:'IA', :'AGRI', :'C1', :'RODRIGO', now() - interval '20 days', now() - interval '6 days'),
    (:'IB', :'AGRI', :'C2', :'RODRIGO', now() - interval '10 days', now() + interval '4 days'),
    (:'IC', :'AGRI', :'C2', :'RODRIGO', now(),                      now() + interval '14 days');
COMMIT;
BEGIN;
  SELECT pg_temp.soy(:'UBB', '');
  UPDATE challenge SET status = 'published', visibility = 'ecosystem', sent_to_matching_at = now(), updated_at = now()
   WHERE id = :'DU';
  INSERT INTO match_candidate (id, organization_id, challenge_id, capability_id, origin, rationale, status, shortlisted_by, shortlisted_at, created_by)
  VALUES (:'CU', :'UBB', :'DU', :'KU', 'manual', 'Nuestra propia planta sirve de piloto.', 'en_shortlist', :'CARLA', now(), :'CARLA');
  -- IU: la que UBB se envía a sí misma, VENCIDA.
  INSERT INTO collaboration_invitation (id, organization_id, candidate_id, sent_by, sent_at, expires_at)
  VALUES (:'IU', :'UBB', :'CU', :'CARLA', now() - interval '20 days', now() - interval '6 days');
COMMIT;

-- ---------------------------------------------------------------------------
\echo 'P-01 — EL PLAZO, TAMBIÉN PARA QUIEN INVITA (I-19): ni respondiendo una vencida, ni alargándola o acortándola en la misma sentencia, ni naciendo respondida y vencida'
BEGIN;
  SELECT pg_temp.soy(:'UBB', 'invitacion');
  SELECT set_config('vt.p01_antes', (SELECT count(*)::text FROM challenge WHERE id = :'D1'), true) AS "antes: ¿UBB lee D1?";
  SELECT pg_temp.soy(:'AGRI', '');
  SELECT pg_temp.persona(:'RODRIGO');
  -- Cada intento se deshace después de su veredicto: si uno entrara, no le
  -- taparía el sitio al siguiente.
  SAVEPOINT ataque;
  SELECT pg_temp.debe_rechazarlo(
           pg_temp.intento_con_motivo('UPDATE collaboration_invitation SET ' || pg_temp.responde('aceptada', 'quien_invita', :'RODRIGO') || format(' WHERE id = %L', :'IA')),
           'collaboration_invitation_no_se_responde_vencida', 'P-01a',
           'quien invita no anota «aceptada» una invitación vencida') AS resultado;
  ROLLBACK TO ataque;
  SAVEPOINT ataque;
  SELECT pg_temp.debe_rechazarlo(
           pg_temp.intento_con_motivo('UPDATE collaboration_invitation SET ' || pg_temp.responde('rechazada', 'quien_invita', :'RODRIGO') || format(' WHERE id = %L', :'IA')),
           'collaboration_invitation_no_se_responde_vencida', 'P-01b',
           'ni «rechazada»: una vencida no la responde nadie') AS resultado;
  ROLLBACK TO ataque;
  SAVEPOINT ataque;
  SELECT pg_temp.debe_rechazarlo(
           pg_temp.intento_con_motivo('UPDATE collaboration_invitation SET ' || pg_temp.responde('aceptada', 'quien_invita', :'RODRIGO')
                                      || format(', expires_at = now() + interval ''14 days'' WHERE id = %L', :'IA')),
           'collaboration_invitation_no_se_responde_vencida', 'P-01c',
           'ni la alarga y la responde en la misma sentencia: cuenta el plazo que TENÍA') AS resultado;
  ROLLBACK TO ataque;
  SAVEPOINT ataque;
  SELECT pg_temp.debe_rechazarlo(
           pg_temp.intento_con_motivo('UPDATE collaboration_invitation SET ' || pg_temp.responde('aceptada', 'quien_invita', :'RODRIGO')
                                      || format(', expires_at = now() - interval ''1 hour'' WHERE id = %L', :'IB')),
           'collaboration_invitation_no_se_responde_vencida', 'P-01d',
           'ni acorta el plazo al pasado y responde en la misma sentencia: cuenta también el que QUEDA escrito') AS resultado;
  ROLLBACK TO ataque;
  SAVEPOINT ataque;
  SELECT pg_temp.debe_rechazarlo(
           pg_temp.intento_con_motivo(format(
             'INSERT INTO collaboration_invitation (id, organization_id, candidate_id, status, sent_by, sent_at, expires_at, responded_at, responded_side, responded_by) VALUES (%L, %L, %L, ''aceptada'', %L, now() - interval ''20 days'', now() - interval ''6 days'', now(), ''quien_invita'', %L)',
             :'IN1', :'AGRI', :'C1', :'RODRIGO', :'RODRIGO')),
           'collaboration_invitation_no_se_responde_vencida', 'P-01e',
           'ni nace ya aceptada con el plazo vencido') AS resultado;
  ROLLBACK TO ataque;

  -- Tras los cinco intentos, UBB sigue sin leer D1: ninguno le abrió el desafío.
  SELECT pg_temp.soy(:'UBB', 'invitacion');
  SELECT CASE WHEN current_setting('vt.p01_antes') = '0'
               AND (SELECT count(*) FROM challenge WHERE id = :'D1') = 0
    THEN 'PASA  P-01f (la invitada no pasa a leer el desafío de una invitación que dejó vencer)'
    ELSE 'FALLA P-01f (la invitada lee el desafío de una invitación vencida [antes: ' || current_setting('vt.p01_antes') || '])' END AS resultado;
COMMIT;

\echo 'P-01 — LO QUE DEBE PASAR: en plazo responden las dos partes, y la guarda alcanza también a quien se invita a sí misma'
BEGIN;
  -- LÍMITE DECLARADO en la cabecera de la 0096: la base SIGUE admitiendo que
  -- quien invita registre una respuesta EN PLAZO. Lo que I-19 retira es la ruta
  -- del API (403). El caso fija que la guarda de plazo no rechaza de más.
  SELECT pg_temp.soy(:'AGRI', '');
  SELECT pg_temp.persona(:'RODRIGO');
  SELECT pg_temp.debe_entrar(
           pg_temp.intento_con_motivo('UPDATE collaboration_invitation SET ' || pg_temp.responde('aceptada', 'quien_invita', :'RODRIGO') || format(' WHERE id = %L', :'IB')),
           'P-01g', 'en plazo, la base deja a quien invita registrar la respuesta: el plazo no rechaza de más (el API no lo ofrece desde I-19)') AS resultado;
  -- La INVITADA, en plazo, con su alcance: responde.
  SELECT pg_temp.soy(:'UBB', 'invitacion');
  SELECT pg_temp.persona(:'CARLA');
  SELECT pg_temp.debe_entrar(
           pg_temp.intento_con_motivo('UPDATE collaboration_invitation SET ' || pg_temp.responde('rechazada', 'invitada', :'CARLA') || format(' WHERE id = %L', :'IC')),
           'P-01h', 'la invitada responde su invitación en plazo: la guarda que sube al tramo de las dos partes no la estorba') AS resultado;
COMMIT;
BEGIN;
  -- UBB se invitó a sí misma (IU), y la invitación venció. La lee como dueña,
  -- así que RLS no la aparta: lo que la frena tiene que ser el disparador, por
  -- los DOS lados que admite una invitación a sí misma. Es el caso que mide la
  -- guarda del plazo para el lado «invitada» sin la política de por medio.
  SELECT pg_temp.soy(:'UBB', '');
  SELECT pg_temp.persona(:'CARLA');
  SAVEPOINT ataque;
  SELECT pg_temp.debe_rechazarlo(
           pg_temp.intento_con_motivo('UPDATE collaboration_invitation SET ' || pg_temp.responde('aceptada', 'invitada', :'CARLA') || format(' WHERE id = %L', :'IU')),
           'collaboration_invitation_no_se_responde_vencida', 'P-01i',
           'quien se invitó a sí misma no responde, como invitada, una invitación vencida') AS resultado;
  ROLLBACK TO ataque;
  SAVEPOINT ataque;
  SELECT pg_temp.debe_rechazarlo(
           pg_temp.intento_con_motivo('UPDATE collaboration_invitation SET ' || pg_temp.responde('aceptada', 'quien_invita', :'CARLA') || format(' WHERE id = %L', :'IU')),
           'collaboration_invitation_no_se_responde_vencida', 'P-01j',
           'ni como quien invita') AS resultado;
  ROLLBACK TO ataque;
COMMIT;

-- ---------------------------------------------------------------------------
\echo 'P-02 — UNA RESPUESTA LLEGA DESPUÉS DEL ENVÍO (CHECK collaboration_invitation_respondida_despues_de_enviada)'
BEGIN;
  SELECT pg_temp.soy(:'AGRI', '');
  SELECT pg_temp.persona(:'RODRIGO');
  -- Todo en regla para el disparador —lado, persona, hora y plazo—: lo único
  -- mal es que el envío es posterior a la respuesta. Lo que la rechaza es el CHECK.
  SAVEPOINT ataque;
  SELECT pg_temp.debe_rechazarlo(
           pg_temp.intento_con_motivo(format(
             'INSERT INTO collaboration_invitation (id, organization_id, candidate_id, status, sent_by, sent_at, expires_at, responded_at, responded_side, responded_by) VALUES (%L, %L, %L, ''aceptada'', %L, now() + interval ''1 day'', now() + interval ''14 days'', now(), ''quien_invita'', %L)',
             :'IN2', :'AGRI', :'C2', :'RODRIGO', :'RODRIGO')),
           'collaboration_invitation_respondida_despues_de_enviada', 'P-02a',
           'no nace respondida una invitación que se envía mañana') AS resultado;
  ROLLBACK TO ataque;
  -- IF: enviada «mañana», sin responder. Entra: sin respuesta el CHECK no dice nada.
  INSERT INTO collaboration_invitation (id, organization_id, candidate_id, sent_by, sent_at, expires_at)
  VALUES (:'IF', :'AGRI', :'C2', :'RODRIGO', now() + interval '1 day', now() + interval '14 days');
  SAVEPOINT ataque;
  SELECT pg_temp.debe_rechazarlo(
           pg_temp.intento_con_motivo('UPDATE collaboration_invitation SET ' || pg_temp.responde('aceptada', 'quien_invita', :'RODRIGO') || format(' WHERE id = %L', :'IF')),
           'collaboration_invitation_respondida_despues_de_enviada', 'P-02b',
           'ni se responde hoy una invitación fechada mañana') AS resultado;
  ROLLBACK TO ataque;
  -- IB quedó aceptada en P-01g. Mover su envío a después de la respuesta: el
  -- disparador no mira `sent_at` en una respondida; el CHECK, sí.
  SAVEPOINT ataque;
  SELECT pg_temp.debe_rechazarlo(
           pg_temp.intento_con_motivo(format('UPDATE collaboration_invitation SET sent_at = now() + interval ''1 day'' WHERE id = %L', :'IB')),
           'collaboration_invitation_respondida_despues_de_enviada', 'P-02c',
           'ni se adelanta el envío de una invitación ya respondida a después de su respuesta') AS resultado;
  ROLLBACK TO ataque;
  -- EL BORDE QUE DEBE PASAR: nace respondida con el envío por defecto, que es la
  -- MISMA hora que la respuesta. Por eso el CHECK es `>=` y no `>`.
  SELECT pg_temp.debe_entrar(
           pg_temp.intento_con_motivo(format(
             'INSERT INTO collaboration_invitation (id, organization_id, candidate_id, status, sent_by, expires_at, responded_at, responded_side, responded_by) VALUES (%L, %L, %L, ''rechazada'', %L, now() + interval ''14 days'', now(), ''quien_invita'', %L)',
             :'IN3', :'AGRI', :'C2', :'RODRIGO', :'RODRIGO')),
           'P-02d', 'nace respondida en el mismo instante en que se envía: respuesta y envío iguales entran') AS resultado;
COMMIT;

-- ---------------------------------------------------------------------------
\echo 'P-03 — EL CATÁLOGO: el CHECK validado y con su definición, y la tabla otra vez forzada'
BEGIN;
  SELECT CASE WHEN (SELECT count(*) FROM pg_constraint k
                     WHERE k.conrelid = 'public.collaboration_invitation'::regclass
                       AND k.conname = 'collaboration_invitation_respondida_despues_de_enviada'
                       AND k.contype = 'c' AND k.convalidated
                       AND pg_get_constraintdef(k.oid) = 'CHECK ((responded_at >= sent_at))') = 1
    THEN 'PASA  P-03a (el CHECK está validado y dice responded_at >= sent_at)'
    ELSE 'FALLA P-03a (el CHECK falta, no está validado o dice otra cosa)' END AS resultado;
  SELECT CASE WHEN (SELECT count(*) FROM pg_class c
                     WHERE c.oid = 'public.collaboration_invitation'::regclass
                       AND c.relrowsecurity AND c.relforcerowsecurity) = 1
    THEN 'PASA  P-03b (collaboration_invitation sigue con RLS habilitada y FORZADA tras la ventana de la 0096)'
    ELSE 'FALLA P-03b (la 0096 dejó collaboration_invitation sin FORCE ROW LEVEL SECURITY)' END AS resultado;
COMMIT;

-- ---------------------------------------------------------------------------
\echo 'P-04 — LO RECHAZADO NO DEJÓ HUELLA: las vencidas siguen enviadas y sin respuesta, y no nació ninguna de más'
BEGIN;
  SELECT pg_temp.soy(:'AGRI', '');
  SELECT CASE WHEN (SELECT count(*) FROM collaboration_invitation
                     WHERE id = :'IA' AND status = 'enviada' AND responded_at IS NULL
                       AND responded_side IS NULL AND responded_by IS NULL
                       AND expires_at < now()) = 1
               AND (SELECT count(*) FROM collaboration_invitation WHERE id IN (:'IN1', :'IN2')) = 0
               AND (SELECT count(*) FROM collaboration_invitation WHERE id = :'IN3') = 1
               AND (SELECT count(*) FROM collaboration_invitation
                     WHERE id = :'IB' AND status = 'aceptada' AND sent_at < now()) = 1
    THEN 'PASA  P-04a (IA sigue vencida y sin respuesta, IN1 e IN2 no nacieron, IN3 sí, e IB conserva su envío)'
    ELSE 'FALLA P-04a (algún intento rechazado dejó huella, o el lado que debía pasar no quedó)' END AS resultado;
  SELECT pg_temp.soy(:'UBB', '');
  SELECT CASE WHEN (SELECT count(*) FROM collaboration_invitation
                     WHERE id = :'IU' AND status = 'enviada' AND responded_at IS NULL) = 1
    THEN 'PASA  P-04b (la invitación vencida que UBB se envió a sí misma sigue sin respuesta)'
    ELSE 'FALLA P-04b (la invitación vencida a sí misma quedó respondida)' END AS resultado;
COMMIT;
