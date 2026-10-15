-- m04-solo-en-plazo-y-despues-del-envio.sql — suite de ATAQUE de las migraciones
-- 0096 y 0098 (#357; decisión interina I-19 del concilio del 14-10-2026).
--
-- Lo que la 0096 cierra, medido antes de escribirla sobre una base construida
-- hasta la 0094 (`m04-la-invitada-lee-y-responde.sql`, INV-21f, «aceptado»):
--   1. EL PLAZO. A la organización que invita la base no le pedía el plazo: por
--      SQL anotaba «aceptada» una invitación vencida, y con eso la invitada
--      pasaba a leer el desafío. También al insertarla ya respondida.
--   2. LA FECHA. Ningún CHECK decía que una respuesta llega después del envío.
-- Lo que la 0098 cierra, medido por el CONTRA el 14-10-2026 sobre la 0096
-- (`F:/Code/qa-357/ataque-a1b.out`, `ataques-h2.out`):
--   3. SÓLO RESPONDE LA INVITADA. El lado `quien_invita` se aceptaba con sólo ser
--      la dueña de la fila: Agrícola dejaba «aceptada» la invitación que envió
--      a UBB (A1, A1b), o alargaba el plazo de una vencida y la respondía en
--      otra sentencia (A2), o la insertaba ya aceptada. Bloque P-05.
--
-- Cada ataque es una respuesta BIEN FORMADA —su lado, su persona, la hora de la
-- transacción— con UNA cosa cambiada, y PASA sólo si la rechaza la restricción
-- que guarda esa cosa (la lección de T-1 de #343, que esta suite hereda).
-- Junto a cada regla va el lado que debe pasar: una guarda que lo rechazara
-- todo también daría «rechazado». Desde la 0098 el lado que debe pasar de quien
-- invita es la invitación que una organización se hace a sí misma (desde la 0100, la Secretaría Técnica dueña de DU).
--
-- Requisitos: VT-M04-RF-007, VT-IAM-RF-009, VT-SEC-AUD-001.
--
-- Se ejecuta como `vt_app_runtime` (sin superusuario y sin BYPASSRLS) sobre la
-- base con el seed de desarrollo. Una sola FALLA, o un ERROR suelto, bloquea; y
-- también que falten veredictos (lo lee `scripts/juzgar-suite-sql.mjs`). El
-- número SUBE al añadir casos (era 18 con la 0096 sola):
-- juez: al menos 28 PASA

\set ON_ERROR_STOP on
SET lc_messages = 'C';
\set UNACH   '00000000-0000-4000-8000-000000000001'
\set ST      '00000000-0000-4000-8000-000000000002'
\set AGRI    '00000000-0000-4000-8000-000000000004'
\set UBB     '00000000-0000-4000-8000-000000000005'
\set MARIA   '00000000-0000-4000-8000-000000000031'
\set RODRIGO '00000000-0000-4000-8000-000000000032'
\set CARLA   '00000000-0000-4000-8000-000000000033'

-- Capacidades: K1 y K2 de UBB (para los desafíos de la ST), KU de la ST (para el suyo).
\set K1 'e3570000-0000-4000-8000-000000000001'
\set K2 'e3570000-0000-4000-8000-000000000002'
\set KU 'e3570000-0000-4000-8000-0000000000f1'
-- Desafíos, todos de la Secretaría Técnica (ST) desde la 0100. D1: sólo con invitaciones VENCIDAS (a UBB nada le
-- abre su lectura). D2: con invitaciones en plazo a UBB. DU: aquel en que la ST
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
\set IU2 'a3570000-0000-4000-8000-0000000000f2'
\set IN1 'a3570000-0000-4000-8000-0000000000a1'
\set IN2 'a3570000-0000-4000-8000-0000000000a2'
\set IN3 'a3570000-0000-4000-8000-0000000000a3'
\set IN4 'a3570000-0000-4000-8000-0000000000a4'
\set IN5 'a3570000-0000-4000-8000-0000000000a5'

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
\echo '== Partida: UBB comparte dos capacidades; la Secretaría Técnica es dueña de dos desafíos que invitan a UBB y de uno propio en que se invita a sí misma =='
-- #353 (0100). Hasta la 0100 quien invitaba como DUEÑA era Agrícola (una
-- empresa) y quien se invitaba a sí misma, UBB (una universidad). Desde la 0100
-- la dueña de un desafío sólo escribe sus candidatos y sus invitaciones si es
-- `kind = 'operador'`: una empresa o una universidad dueñas ya no escriben nada
-- (eso lo mide `m04-la-empresa-lee-su-matching.sql`). Las reglas del disparador
-- que esta suite ataca (0096, 0098) valen para cualquier dueña que escriba, así
-- que la dueña que escribe aquí es la que todavía puede hacerlo: la Secretaría
-- Técnica (ST), con desafíos SUYOS. Los desafíos se insertan ya publicados, como
-- en `rf004-no-hay-invitacion-sin-persona.sql`: la ST no se revisa a sí misma
-- la admisibilidad (0081), y el ciclo de vida sólo lo vigila el UPDATE (0036).
BEGIN;
  SELECT pg_temp.soy(:'UBB', '');
  INSERT INTO capability (id, organization_id, subject_type, title, visibility, created_by) VALUES
    (:'K1', :'UBB', 'organizacion', 'Laboratorio de frio',      'ecosistema', :'CARLA'),
    (:'K2', :'UBB', 'organizacion', 'Centro de biomateriales',  'ecosistema', :'CARLA');
  -- Lo de la ST se siembra como superusuario (H2 del CONTRA de #353): desde la
  -- 0100 el operador dueño escribe con las reglas de la 0095 —nace propuesto,
  -- con su persona y la hora de la transacción—, y estos fixtures necesitan
  -- candidatos ya en lista corta e invitaciones fechadas en el pasado. Es
  -- preparación; lo que se mide va después, como vt_app_runtime.
  RESET ROLE;
  SELECT pg_temp.soy(:'ST', '');
  INSERT INTO capability (id, organization_id, subject_type, title, visibility, created_by) VALUES
    (:'KU', :'ST', 'organizacion', 'Planta piloto propia',     'ecosistema', :'MARIA');
  INSERT INTO challenge (id, organization_id, created_by, title, objective, scope,
                         status, visibility, reviewed_by, reviewed_at, sent_to_matching_at) VALUES
    (:'D1', :'ST', :'MARIA', 'Frio en poscosecha',    'Reducir la perdida',  'Packing de Chillan', 'published', 'ecosystem', :'CARLA', now(), now()),
    (:'D2', :'ST', :'MARIA', 'Envases compostables',  'Cambiar el envase',   'Linea de berries',   'published', 'ecosystem', :'CARLA', now(), now()),
    (:'DU', :'ST', :'MARIA', 'Desafio de la propia Secretaria', 'Objetivo escrito', 'Alcance escrito', 'published', 'ecosystem', :'CARLA', now(), now());
  INSERT INTO match_candidate (id, organization_id, challenge_id, capability_id, origin, rationale, status, shortlisted_by, shortlisted_at, created_by) VALUES
    (:'C1', :'ST', :'D1', :'K1', 'manual', 'Tienen camara de frio experimental.', 'en_shortlist', :'MARIA', now(), :'MARIA'),
    (:'C2', :'ST', :'D2', :'K2', 'manual', 'Desarrollan envases compostables.',   'en_shortlist', :'MARIA', now(), :'MARIA'),
    (:'CU', :'ST', :'DU', :'KU', 'manual', 'Nuestra propia planta sirve de piloto.', 'en_shortlist', :'MARIA', now(), :'MARIA');
  -- IA: a UBB sobre D1, enviada hace veinte días y VENCIDA hace seis, sin materializar.
  -- IB: a UBB sobre D2, enviada hace diez días y EN PLAZO cuatro más.
  -- IC: a UBB sobre D2, recién enviada y en plazo (la responde la invitada).
  -- IF: a UBB sobre D2, fechada MAÑANA y en plazo: su respuesta de hoy sería
  --     anterior a su envío.
  -- IU: la que la ST se envía a sí misma, VENCIDA. IU2: otra, EN PLAZO.
  INSERT INTO collaboration_invitation (id, organization_id, candidate_id, sent_by, sent_at, expires_at) VALUES
    (:'IA',  :'ST', :'C1', :'MARIA', now() - interval '20 days', now() - interval '6 days'),
    (:'IB',  :'ST', :'C2', :'MARIA', now() - interval '10 days', now() + interval '4 days'),
    (:'IC',  :'ST', :'C2', :'MARIA', now(),                      now() + interval '14 days'),
    (:'IF',  :'ST', :'C2', :'MARIA', now() + interval '1 day',   now() + interval '14 days'),
    (:'IU',  :'ST', :'CU', :'MARIA', now() - interval '20 days', now() - interval '6 days'),
    (:'IU2', :'ST', :'CU', :'MARIA', now() - interval '1 day',   now() + interval '13 days');
  SET ROLE vt_app_runtime;
COMMIT;

-- ---------------------------------------------------------------------------
\echo 'P-01 — EL PLAZO, TAMBIÉN PARA QUIEN INVITA (0096): ni respondiendo una vencida, ni alargándola o acortándola en la misma sentencia, ni naciendo respondida y vencida'
BEGIN;
  SELECT pg_temp.soy(:'UBB', 'invitacion');
  SELECT set_config('vt.p01_antes', (SELECT count(*)::text FROM challenge WHERE id = :'D1'), true) AS "antes: ¿UBB lee D1?";
  SELECT pg_temp.soy(:'ST', '');
  SELECT pg_temp.persona(:'MARIA');
  -- Cada intento se deshace después de su veredicto: si uno entrara, no le
  -- taparía el sitio al siguiente. Son de quien invita a OTRA organización, así
  -- que desde la 0098 también los rechazaría I-19: el plazo va antes, y es el
  -- plazo lo que tiene que rechazarlos.
  SAVEPOINT ataque;
  SELECT pg_temp.debe_rechazarlo(
           pg_temp.intento_con_motivo('UPDATE collaboration_invitation SET ' || pg_temp.responde('aceptada', 'quien_invita', :'MARIA') || format(' WHERE id = %L', :'IA')),
           'collaboration_invitation_no_se_responde_vencida', 'P-01a',
           'quien invita no anota «aceptada» una invitación vencida') AS resultado;
  ROLLBACK TO ataque;
  SAVEPOINT ataque;
  SELECT pg_temp.debe_rechazarlo(
           pg_temp.intento_con_motivo('UPDATE collaboration_invitation SET ' || pg_temp.responde('rechazada', 'quien_invita', :'MARIA') || format(' WHERE id = %L', :'IA')),
           'collaboration_invitation_no_se_responde_vencida', 'P-01b',
           'ni «rechazada»: una vencida no la responde nadie') AS resultado;
  ROLLBACK TO ataque;
  SAVEPOINT ataque;
  SELECT pg_temp.debe_rechazarlo(
           pg_temp.intento_con_motivo('UPDATE collaboration_invitation SET ' || pg_temp.responde('aceptada', 'quien_invita', :'MARIA')
                                      || format(', expires_at = now() + interval ''14 days'' WHERE id = %L', :'IA')),
           'collaboration_invitation_no_se_responde_vencida', 'P-01c',
           'ni la alarga y la responde en la misma sentencia: cuenta el plazo que TENÍA') AS resultado;
  ROLLBACK TO ataque;
  SAVEPOINT ataque;
  SELECT pg_temp.debe_rechazarlo(
           pg_temp.intento_con_motivo('UPDATE collaboration_invitation SET ' || pg_temp.responde('aceptada', 'quien_invita', :'MARIA')
                                      || format(', expires_at = now() - interval ''1 hour'' WHERE id = %L', :'IB')),
           'collaboration_invitation_no_se_responde_vencida', 'P-01d',
           'ni acorta el plazo al pasado y responde en la misma sentencia: cuenta también el que QUEDA escrito') AS resultado;
  ROLLBACK TO ataque;
  SAVEPOINT ataque;
  SELECT pg_temp.debe_rechazarlo(
           pg_temp.intento_con_motivo(format(
             'INSERT INTO collaboration_invitation (id, organization_id, candidate_id, status, sent_by, sent_at, expires_at, responded_at, responded_side, responded_by) VALUES (%L, %L, %L, ''aceptada'', %L, now() - interval ''20 days'', now() - interval ''6 days'', now(), ''quien_invita'', %L)',
             :'IN1', :'ST', :'C1', :'MARIA', :'MARIA')),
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

\echo 'P-01 — LO QUE DEBE PASAR: en plazo responden la invitada y quien se invitó a sí misma, y el plazo alcanza también a ésta'
BEGIN;
  -- Quien se invitó a sí misma (la ST, IU2) responde como quien invita, en plazo.
  -- Hasta la 0098 este caso lo hacía Agrícola sobre su invitación a UBB, como
  -- límite declarado; desde la 0098 (I-19) eso lo rechaza la base (P-05a).
  SELECT pg_temp.soy(:'ST', '');
  SELECT pg_temp.persona(:'MARIA');
  SELECT pg_temp.debe_entrar(
           pg_temp.intento_con_motivo('UPDATE collaboration_invitation SET ' || pg_temp.responde('aceptada', 'quien_invita', :'MARIA') || format(' WHERE id = %L', :'IU2')),
           'P-01g', 'en plazo, quien se invitó a sí misma la responde: el plazo y I-19 no rechazan de más') AS resultado;
  -- La INVITADA, en plazo, con su alcance: responde.
  SELECT pg_temp.soy(:'UBB', 'invitacion');
  SELECT pg_temp.persona(:'CARLA');
  SELECT pg_temp.debe_entrar(
           pg_temp.intento_con_motivo('UPDATE collaboration_invitation SET ' || pg_temp.responde('rechazada', 'invitada', :'CARLA') || format(' WHERE id = %L', :'IC')),
           'P-01h', 'la invitada responde su invitación en plazo: la guarda que sube al tramo de las dos partes no la estorba') AS resultado;
COMMIT;
BEGIN;
  -- La ST se invitó a sí misma (IU), y la invitación venció. La lee como dueña,
  -- así que RLS no la aparta: lo que la frena tiene que ser el disparador, por
  -- los DOS lados que admite una invitación a sí misma. Es el caso que mide la
  -- guarda del plazo para el lado «invitada» sin la política de por medio.
  SELECT pg_temp.soy(:'ST', '');
  SELECT pg_temp.persona(:'MARIA');
  SAVEPOINT ataque;
  SELECT pg_temp.debe_rechazarlo(
           pg_temp.intento_con_motivo('UPDATE collaboration_invitation SET ' || pg_temp.responde('aceptada', 'invitada', :'MARIA') || format(' WHERE id = %L', :'IU')),
           'collaboration_invitation_no_se_responde_vencida', 'P-01i',
           'quien se invitó a sí misma no responde, como invitada, una invitación vencida') AS resultado;
  ROLLBACK TO ataque;
  SAVEPOINT ataque;
  SELECT pg_temp.debe_rechazarlo(
           pg_temp.intento_con_motivo('UPDATE collaboration_invitation SET ' || pg_temp.responde('aceptada', 'quien_invita', :'MARIA') || format(' WHERE id = %L', :'IU')),
           'collaboration_invitation_no_se_responde_vencida', 'P-01j',
           'ni como quien invita') AS resultado;
  ROLLBACK TO ataque;
COMMIT;

-- ---------------------------------------------------------------------------
\echo 'P-02 — UNA RESPUESTA LLEGA DESPUÉS DEL ENVÍO (CHECK collaboration_invitation_respondida_despues_de_enviada, 0096)'
BEGIN;
  -- Todo en regla para el disparador —lado, persona, hora, plazo y, desde la
  -- 0098, que sólo responda la invitada—: lo único mal es que el envío es
  -- posterior a la respuesta. Lo que la rechaza es el CHECK.
  -- Al NACER: sólo puede nacer respondida una invitación a sí misma (0098).
  -- Como superusuario, con el inquilino de la ST (#353, H2 del CONTRA): por la
  -- aplicación el operador dueño ya no hace nacer respondida una invitación ni
  -- le mueve el envío (lo mide `m04-la-empresa-lee-su-matching.sql`, EMP-09);
  -- aquí se mide la regla de la TABLA, que vale para cualquiera que escriba.
  RESET ROLE;
  SELECT pg_temp.soy(:'ST', '');
  SELECT pg_temp.persona(:'MARIA');
  SAVEPOINT ataque;
  SELECT pg_temp.debe_rechazarlo(
           pg_temp.intento_con_motivo(format(
             'INSERT INTO collaboration_invitation (id, organization_id, candidate_id, status, sent_by, sent_at, expires_at, responded_at, responded_side, responded_by) VALUES (%L, %L, %L, ''aceptada'', %L, now() + interval ''1 day'', now() + interval ''14 days'', now(), ''quien_invita'', %L)',
             :'IN2', :'ST', :'CU', :'MARIA', :'MARIA')),
           'collaboration_invitation_respondida_despues_de_enviada', 'P-02a',
           'no nace respondida una invitación que se envía mañana') AS resultado;
  ROLLBACK TO ataque;
  SET ROLE vt_app_runtime;
  -- La INVITADA responde hoy IF, fechada mañana.
  SELECT pg_temp.soy(:'UBB', 'invitacion');
  SELECT pg_temp.persona(:'CARLA');
  SAVEPOINT ataque;
  SELECT pg_temp.debe_rechazarlo(
           pg_temp.intento_con_motivo('UPDATE collaboration_invitation SET ' || pg_temp.responde('aceptada', 'invitada', :'CARLA') || format(' WHERE id = %L', :'IF')),
           'collaboration_invitation_respondida_despues_de_enviada', 'P-02b',
           'ni se responde hoy una invitación fechada mañana') AS resultado;
  ROLLBACK TO ataque;
  -- IC la rechazó la invitada en P-01h. Que su dueña mueva su envío a después
  -- de la respuesta: el disparador no mira `sent_at` en una respondida; el
  -- CHECK, sí.
  -- Como superusuario, con el inquilino de la ST (#353, H2 del CONTRA): por la
  -- aplicación el operador dueño ya no hace nacer respondida una invitación ni
  -- le mueve el envío (lo mide `m04-la-empresa-lee-su-matching.sql`, EMP-09);
  -- aquí se mide la regla de la TABLA, que vale para cualquiera que escriba.
  RESET ROLE;
  SELECT pg_temp.soy(:'ST', '');
  SELECT pg_temp.persona(:'MARIA');
  SAVEPOINT ataque;
  SELECT pg_temp.debe_rechazarlo(
           pg_temp.intento_con_motivo(format('UPDATE collaboration_invitation SET sent_at = now() + interval ''1 day'' WHERE id = %L', :'IC')),
           'collaboration_invitation_respondida_despues_de_enviada', 'P-02c',
           'ni se adelanta el envío de una invitación ya respondida a después de su respuesta') AS resultado;
  ROLLBACK TO ataque;
  -- EL BORDE QUE DEBE PASAR: nace respondida con el envío por defecto, que es la
  -- MISMA hora que la respuesta. Por eso el CHECK es `>=` y no `>`. Una
  -- invitación a sí misma, la única que puede nacer respondida desde la 0098.
  -- Sigue como superusuario (ver P-02c).
  SELECT pg_temp.soy(:'ST', '');
  SELECT pg_temp.persona(:'MARIA');
  SELECT pg_temp.debe_entrar(
           pg_temp.intento_con_motivo(format(
             'INSERT INTO collaboration_invitation (id, organization_id, candidate_id, status, sent_by, expires_at, responded_at, responded_side, responded_by) VALUES (%L, %L, %L, ''rechazada'', %L, now() + interval ''14 days'', now(), ''quien_invita'', %L)',
             :'IN3', :'ST', :'CU', :'MARIA', :'MARIA')),
           'P-02d', 'nace respondida en el mismo instante en que se envía: respuesta y envío iguales entran') AS resultado;
  SET ROLE vt_app_runtime;
COMMIT;

-- ---------------------------------------------------------------------------
\echo 'P-05 — SÓLO RESPONDE LA INVITADA (0098, I-19): quien invita a OTRA organización no registra su respuesta, ni al responder ni al insertarla respondida'
BEGIN;
  SELECT pg_temp.soy(:'UBB', 'invitacion');
  SELECT set_config('vt.p05_antes', (SELECT count(*)::text FROM challenge WHERE id = :'D1'), true) AS "antes: ¿UBB lee D1?";
  SELECT pg_temp.soy(:'ST', '');
  SELECT pg_temp.persona(:'MARIA');
  -- A1 del CONTRA: en plazo y bien formada. Hasta la 0098, «aceptado».
  SAVEPOINT ataque;
  SELECT pg_temp.debe_rechazarlo(
           pg_temp.intento_con_motivo('UPDATE collaboration_invitation SET ' || pg_temp.responde('aceptada', 'quien_invita', :'MARIA') || format(' WHERE id = %L', :'IB')),
           'collaboration_invitation_solo_responde_la_invitada', 'P-05a',
           'A1: quien invita no deja «aceptada» la invitación que envió a otra organización, aunque esté en plazo') AS resultado;
  ROLLBACK TO ataque;
  -- A1b del CONTRA: primero mueve el envío una hora atrás (lo que el CHECK de
  -- la 0096 le impedía responder), y luego la acepta.
  -- Como superusuario, con el inquilino de la ST (#353, H2 del CONTRA): por la
  -- aplicación el operador dueño ya no hace nacer respondida una invitación ni
  -- le mueve el envío ni el plazo (lo mide `m04-la-empresa-lee-su-matching.sql`, EMP-09);
  -- aquí se mide la regla de la TABLA, que vale para cualquiera que escriba.
  RESET ROLE;
  SAVEPOINT ataque;
  SELECT set_config('vt.p05b_envio', pg_temp.intento_con_motivo(format(
           'UPDATE collaboration_invitation SET sent_at = now() - interval ''1 hour'' WHERE id = %L', :'IF')), true)
         AS "A1b, paso 1: el envío, una hora atrás";
  SELECT set_config('vt.p05b_responder', pg_temp.intento_con_motivo(
           'UPDATE collaboration_invitation SET ' || pg_temp.responde('aceptada', 'quien_invita', :'MARIA') || format(' WHERE id = %L', :'IF')), true)
         AS "A1b, paso 2: responderla";
  SELECT CASE
    WHEN current_setting('vt.p05b_envio') <> 'aceptado'
      THEN 'FALLA P-05b (la premisa no se cumple [' || current_setting('vt.p05b_envio') || ']: mover el envío de una enviada no entró, y el caso no mide la respuesta)'
    WHEN current_setting('vt.p05b_responder') = 'rechazado 23514 collaboration_invitation_solo_responde_la_invitada'
      THEN 'PASA  P-05b (A1b: aunque mueva antes el envío para esquivar el CHECK, quien invita no responde por la invitada)'
    ELSE 'FALLA P-05b (A1b: quien invita respondió por la invitada tras mover el envío, o la rechazó otra cosa [' || current_setting('vt.p05b_responder') || '])' END AS resultado;
  ROLLBACK TO ataque;
  -- A2 del CONTRA: alarga el plazo de una VENCIDA en una sentencia y la
  -- responde en otra. El plazo de la 0096 ya no la detiene (en la segunda
  -- sentencia el plazo que tenía está en el futuro); I-19, sí.
  SAVEPOINT ataque;
  SELECT set_config('vt.p05c_alargar', pg_temp.intento_con_motivo(format(
           'UPDATE collaboration_invitation SET expires_at = now() + interval ''1 day'' WHERE id = %L', :'IA')), true)
         AS "A2, paso 1: alargar el plazo de la vencida";
  SELECT set_config('vt.p05c_responder', pg_temp.intento_con_motivo(
           'UPDATE collaboration_invitation SET ' || pg_temp.responde('aceptada', 'quien_invita', :'MARIA') || format(' WHERE id = %L', :'IA')), true)
         AS "A2, paso 2: responderla";
  SELECT CASE
    WHEN current_setting('vt.p05c_alargar') <> 'aceptado'
      THEN 'FALLA P-05c (la premisa no se cumple [' || current_setting('vt.p05c_alargar') || ']: alargar el plazo de una enviada no entró, y el caso no mide la respuesta)'
    WHEN current_setting('vt.p05c_responder') = 'rechazado 23514 collaboration_invitation_solo_responde_la_invitada'
      THEN 'PASA  P-05c (A2: alargar el plazo de una vencida y responderla en otra sentencia no le sirve a quien invita)'
    ELSE 'FALLA P-05c (A2: quien invita respondió una vencida tras alargarla, o la rechazó otra cosa [' || current_setting('vt.p05c_responder') || '])' END AS resultado;
  ROLLBACK TO ataque;
  SET ROLE vt_app_runtime;
  -- Y por la aplicación (#353, H2): el operador dueño ya no da el PRIMER paso
  -- de A1b ni de A2. Lo para el disparador del operador dueño (0100).
  SAVEPOINT ataque;
  SELECT pg_temp.debe_rechazarlo(
           pg_temp.intento_con_motivo(format('UPDATE collaboration_invitation SET sent_at = now() - interval ''1 hour'' WHERE id = %L', :'IF')),
           'collaboration_invitation_el_operador_dueno_no_la_reescribe', 'P-05h',
           'A1b por la aplicación: el operador dueño no mueve el envío de una invitación enviada') AS resultado;
  ROLLBACK TO ataque;
  SAVEPOINT ataque;
  SELECT pg_temp.debe_rechazarlo(
           pg_temp.intento_con_motivo(format('UPDATE collaboration_invitation SET expires_at = now() + interval ''1 day'' WHERE id = %L', :'IA')),
           'collaboration_invitation_el_operador_dueno_no_la_reescribe', 'P-05i',
           'A2 por la aplicación: ni alarga el plazo de una vencida') AS resultado;
  ROLLBACK TO ataque;
  -- La tercera vía al mismo sitio: INSERTARLA ya aceptada, en plazo y bien formada.
  SAVEPOINT ataque;
  SELECT pg_temp.debe_rechazarlo(
           pg_temp.intento_con_motivo(format(
             'INSERT INTO collaboration_invitation (id, organization_id, candidate_id, status, sent_by, expires_at, responded_at, responded_side, responded_by) VALUES (%L, %L, %L, ''aceptada'', %L, now() + interval ''14 days'', now(), ''quien_invita'', %L)',
             :'IN4', :'ST', :'C2', :'MARIA', :'MARIA')),
           'collaboration_invitation_solo_responde_la_invitada', 'P-05d',
           'ni la inserta ya aceptada: una invitación a otra organización no nace respondida') AS resultado;
  ROLLBACK TO ataque;
  -- …ni diciendo en la sentencia que se invita a sí misma. Al insertar, la
  -- columna todavía es lo que manda quien inserta (el sello corre después): la
  -- regla tiene que leer a quién se invita del candidato, no de ahí.
  SAVEPOINT ataque;
  SELECT pg_temp.debe_rechazarlo(
           pg_temp.intento_con_motivo(format(
             'INSERT INTO collaboration_invitation (id, organization_id, candidate_id, status, sent_by, expires_at, responded_at, responded_side, responded_by, invited_organization_id) VALUES (%L, %L, %L, ''aceptada'', %L, now() + interval ''14 days'', now(), ''quien_invita'', %L, %L)',
             :'IN5', :'ST', :'C2', :'MARIA', :'MARIA', :'ST')),
           'collaboration_invitation_solo_responde_la_invitada', 'P-05e',
           'ni declarando en la sentencia que la invitada es ella misma: a quién se invita se lee del candidato') AS resultado;
  ROLLBACK TO ataque;

  -- Y ninguno de los cinco le abrió a UBB el desafío D1, ni dejó respondidas
  -- IA, IB o IF.
  SELECT CASE WHEN (SELECT count(*) FROM collaboration_invitation
                     WHERE id IN (:'IA', :'IB', :'IF') AND status = 'enviada' AND responded_at IS NULL) = 3
               AND (SELECT count(*) FROM collaboration_invitation WHERE id IN (:'IN4', :'IN5')) = 0
    THEN 'PASA  P-05f (IA, IB e IF siguen enviadas y sin respuesta, y no nació ninguna de más)'
    ELSE 'FALLA P-05f (algún intento de quien invita dejó una respuesta o una invitación de más)' END AS resultado;
  SELECT pg_temp.soy(:'UBB', 'invitacion');
  SELECT CASE WHEN current_setting('vt.p05_antes') = '0'
               AND (SELECT count(*) FROM challenge WHERE id = :'D1') = 0
    THEN 'PASA  P-05g (la invitada sigue sin leer el desafío de la invitación que dejó vencer)'
    ELSE 'FALLA P-05g (la invitada pasó a leer D1 [antes: ' || current_setting('vt.p05_antes') || '])' END AS resultado;
COMMIT;

-- ---------------------------------------------------------------------------
\echo 'P-03 — EL CATÁLOGO: el CHECK validado y con su definición, la tabla otra vez forzada, y I-19 en la función'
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
  SELECT CASE WHEN (SELECT (length(p.prosrc) - length(replace(p.prosrc, 'collaboration_invitation_solo_responde_la_invitada', '')))
                           / length('collaboration_invitation_solo_responde_la_invitada')
                      FROM pg_proc p
                     WHERE p.oid = to_regprocedure('public.collaboration_invitation_la_invitada_solo_responde()')) = 2
    THEN 'PASA  P-03c (la función del disparador exige I-19 en sus dos tramos: al nacer respondida y al responder)'
    ELSE 'FALLA P-03c (la función del disparador no exige I-19 en los dos tramos)' END AS resultado;
COMMIT;

-- ---------------------------------------------------------------------------
\echo 'P-04 — LO RECHAZADO NO DEJÓ HUELLA, y lo que debía pasar quedó'
BEGIN;
  SELECT pg_temp.soy(:'ST', '');
  SELECT CASE WHEN (SELECT count(*) FROM collaboration_invitation
                     WHERE id = :'IA' AND status = 'enviada' AND responded_at IS NULL
                       AND responded_side IS NULL AND responded_by IS NULL
                       AND expires_at < now()) = 1
               AND (SELECT count(*) FROM collaboration_invitation WHERE id = :'IN1') = 0
               AND (SELECT count(*) FROM collaboration_invitation
                     WHERE id = :'IC' AND status = 'rechazada' AND responded_side = 'invitada' AND sent_at <= responded_at) = 1
    THEN 'PASA  P-04a (IA sigue vencida y sin respuesta, IN1 no nació, e IC conserva la respuesta de la invitada y su envío)'
    ELSE 'FALLA P-04a (algún intento rechazado dejó huella, o el lado que debía pasar no quedó)' END AS resultado;
  SELECT pg_temp.soy(:'ST', '');
  SELECT CASE WHEN (SELECT count(*) FROM collaboration_invitation
                     WHERE id = :'IU' AND status = 'enviada' AND responded_at IS NULL) = 1
               AND (SELECT count(*) FROM collaboration_invitation
                     WHERE id = :'IU2' AND status = 'aceptada' AND responded_side = 'quien_invita' AND responded_by = :'MARIA') = 1
               AND (SELECT count(*) FROM collaboration_invitation WHERE id = :'IN2') = 0
               AND (SELECT count(*) FROM collaboration_invitation WHERE id = :'IN3' AND status = 'rechazada') = 1
    THEN 'PASA  P-04b (la vencida que la ST se envió sigue sin respuesta, IU2 quedó aceptada por ella misma, IN2 no nació e IN3 sí)'
    ELSE 'FALLA P-04b (las invitaciones de la ST a sí misma no quedaron como debían)' END AS resultado;
COMMIT;
