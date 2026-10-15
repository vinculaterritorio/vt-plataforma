-- m04-la-empresa-lee-su-matching.sql — suite de ATAQUE de la migración 0100
-- (#353, el corte; decisión del dueño del 13-10-2026, L-214).
--
-- El matching lo gestiona la Secretaría Técnica (0095). La empresa dueña del
-- desafío ve del proceso «Lista corta e invitaciones»: no ve a los propuestos
-- ni a los descartados, y no escribe nada. La 0100 reemplaza las dos políticas
-- FOR ALL de la dueña (0014) por dos de LECTURA —la de candidatos, recortada a
-- la lista corta— y deja escribir lo suyo sólo a una dueña `kind = 'operador'`.
--
-- Se mide por los dos lados:
--   · lo que NO: la empresa no propone, no pone en lista corta, no descarta, no
--     invita, no caduca y no responde como quien invita; no ve un propuesto ni
--     un descartado, ni en la lista ni por su id; tampoco una universidad dueña;
--     y la misma PERSONA con dos membresías (empresa y Secretaría Técnica) no
--     esquiva la regla cambiando de contexto, porque la regla va por el TIPO del
--     inquilino, no por quién es;
--   · lo que DEBE PASAR: la empresa lee su lista corta y cada invitación con su
--     estado; responde COMO INVITADA la invitación que la Secretaría Técnica le
--     envió por una capacidad de la propia empresa (I-19, #352 H1); la
--     Secretaría Técnica sigue gestionando todo lo de #351; y un operador dueño
--     de un desafío propio lo gestiona.
--
-- Requisitos: VT-M04-RF-001 a RF-007, VT-M04-RF-004 (P0), VT-SEC-TEN-001,
-- VT-SEC-TEN-004.
--
-- Se ejecuta como `vt_app_runtime` (sin superusuario y sin BYPASSRLS) sobre la
-- base con el seed de desarrollo. Lo único que hace el superusuario, antes de
-- bajar de rol, es lo que la aplicación no deja hacer a una organización:
-- declarar las regiones y dar a la persona de la Secretaría Técnica una segunda
-- membresía, en la empresa. Lo demás pasa por las políticas, cada organización
-- con su inquilino; la Secretaría Técnica, con el alcance de matching, como el API.
--
-- Imprime un veredicto por caso, con identificador ÚNICO. Una sola FALLA, o un
-- ERROR suelto, bloquea; y también que falten veredictos (lo lee
-- `scripts/juzgar-suite-sql.mjs`). Al añadir casos el número SUBE.
-- juez: al menos 67 PASA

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

-- Capacidades compartidas: KU1, KU2 y KU3 de UBB; KA de la propia Agrícola;
-- KS de la Secretaría Técnica.
\set KU1 '01000000-0000-4000-8000-0000000000a1'
\set KU2 '01000000-0000-4000-8000-0000000000a2'
\set KU3 '01000000-0000-4000-8000-0000000000a3'
\set KA  '01000000-0000-4000-8000-0000000000a4'
\set KS  '01000000-0000-4000-8000-0000000000a5'
-- Desafíos publicados: DA de Agrícola, DU de UBB, DS de la propia ST.
\set DA '01000000-0000-4000-8000-0000000000d1'
\set DU '01000000-0000-4000-8000-0000000000d2'
\set DS '01000000-0000-4000-8000-0000000000d3'
-- Candidatos de DA: CL en lista corta (invitado), CP propuesto, CD descartado,
-- CA de la capacidad de la propia Agrícola (en lista corta, invitada ella).
\set CL '01000000-0000-4000-8000-0000000000c1'
\set CP '01000000-0000-4000-8000-0000000000c2'
\set CD '01000000-0000-4000-8000-0000000000c3'
\set CA '01000000-0000-4000-8000-0000000000c4'
-- CU: propuesto en el desafío de UBB. CS: del operador dueño en su desafío.
\set CU '01000000-0000-4000-8000-0000000000c5'
\set CS '01000000-0000-4000-8000-0000000000c6'
-- Invitaciones: IL a UBB por CL; IA a la propia Agrícola por CA; IS del operador dueño.
\set IL '01000000-0000-4000-8000-0000000000f1'
\set IA '01000000-0000-4000-8000-0000000000f2'
\set IS '01000000-0000-4000-8000-0000000000f3'
-- La segunda membresía de María (la persona de la ST), en Agrícola.
\set MM '01000000-0000-4000-8000-0000000000e1'
-- EMP-09 (H2): KUI, capacidad INSTITUCIONAL de UBB; DSC, desafío de la ST ya
-- cerrado; CS2, un segundo candidato del operador dueño; IS2, su invitación.
\set KUI '01000000-0000-4000-8000-0000000000a6'
\set DSC '01000000-0000-4000-8000-0000000000d4'
\set CS2 '01000000-0000-4000-8000-0000000000c7'
\set IS2 '01000000-0000-4000-8000-0000000000f4'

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

-- Fija quién pregunta: organización, alcance y persona. Vacío = sin declarar.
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

-- El ESTADO visto: PASA sólo si es el esperado, entero. Nunca se le pasa NULL
-- como esperado: un veredicto NULL no lo vería el juez. «sin fila» se escribe.
CREATE FUNCTION pg_temp.debe_quedar(p_visto text, p_esperado text, p_caso text, p_que text) RETURNS text
LANGUAGE sql AS $$
  SELECT CASE
    WHEN COALESCE(p_visto, 'sin fila') = p_esperado
      THEN 'PASA  ' || p_caso || ' (' || p_que || ')'
    ELSE 'FALLA ' || p_caso || ' (quedó [' || COALESCE(p_visto, 'sin fila') || '] y debía quedar [' || COALESCE(p_esperado, '?') || '] — ' || p_que || ')'
  END
$$;

-- Los candidatos de un desafío que ve quien pregunta, por estado.
CREATE FUNCTION pg_temp.candidatos_de(p_desafio text) RETURNS text
LANGUAGE sql AS $$
  SELECT COALESCE(string_agg(status, ',' ORDER BY status), 'ninguno')
    FROM match_candidate WHERE challenge_id = p_desafio::uuid
$$;

-- Lo que la aplicación no deja hacer a una organización, como superusuario: las
-- regiones (la ST gestiona lo de su región declarada, D-13.4) y la segunda
-- membresía de María. Una representante en una empresa es lo que la 0085 deja.
UPDATE organization SET region = 'Ñuble' WHERE id IN (:'ST', :'AGRI', :'UBB');
INSERT INTO membership (id, vt_identity_id, organization_id, role)
VALUES (:'MM', :'MARIA', :'AGRI', 'representante_empresarial');

SET ROLE vt_app_runtime;

-- ---------------------------------------------------------------------------
\echo '-- Partida: capacidades compartidas y tres desafíos publicados (de Agrícola, de UBB y de la propia ST)'
BEGIN;
  SELECT pg_temp.soy(:'UBB', '', :'CARLA');
  INSERT INTO capability (id, organization_id, subject_type, title, visibility, created_by) VALUES
    (:'KU1', :'UBB', 'organizacion', 'Laboratorio de frio (0100)',   'ecosistema', :'CARLA'),
    (:'KU2', :'UBB', 'organizacion', 'Centro de envases (0100)',     'ecosistema', :'CARLA'),
    (:'KU3', :'UBB', 'organizacion', 'Grupo de logistica (0100)',    'ecosistema', :'CARLA');
  -- Publicado y abierto a matching de una vez: el ciclo de vida lo vigila el
  -- UPDATE (0036), y quien revisa no es quien crea.
  INSERT INTO challenge (id, organization_id, created_by, title, status, visibility, reviewed_by, reviewed_at, sent_to_matching_at)
  VALUES (:'DU', :'UBB', :'CARLA', 'Desafio de UBB (0100)', 'published', 'ecosystem', :'MARIA', now(), now());

  SELECT pg_temp.soy(:'AGRI', '', :'RODRIGO');
  INSERT INTO capability (id, organization_id, subject_type, title, visibility, created_by)
  VALUES (:'KA', :'AGRI', 'organizacion', 'Planta propia de Agricola (0100)', 'ecosistema', :'RODRIGO');
  INSERT INTO challenge (id, organization_id, created_by, title, status, visibility, reviewed_by, reviewed_at, sent_to_matching_at)
  VALUES (:'DA', :'AGRI', :'RODRIGO', 'Desafio de Agricola (0100)', 'published', 'ecosystem', :'MARIA', now(), now());

  SELECT pg_temp.soy(:'ST', '', :'MARIA');
  INSERT INTO capability (id, organization_id, subject_type, title, visibility, created_by)
  VALUES (:'KS', :'ST', 'organizacion', 'Mesa tecnica (0100)', 'ecosistema', :'MARIA');
  INSERT INTO challenge (id, organization_id, created_by, title, status, visibility, reviewed_by, reviewed_at, sent_to_matching_at)
  VALUES (:'DS', :'ST', :'MARIA', 'Desafio de la Secretaria (0100)', 'published', 'ecosystem', :'CARLA', now(), now());
COMMIT;

-- ---------------------------------------------------------------------------
\echo 'EMP-01 — la Secretaría Técnica gestiona el matching de Agrícola (lo de #351 sigue)'
BEGIN;
  SELECT pg_temp.soy(:'ST', 'matching', :'MARIA');
  SELECT pg_temp.debe_entrar(pg_temp.intento_con_motivo(format(
           'INSERT INTO match_candidate (id, organization_id, challenge_id, capability_id, origin, rationale, created_by) VALUES '
           '(%L, %L, %L, %L, ''manual'', ''Tienen camara de frio experimental.'', %L), '
           '(%L, %L, %L, %L, ''manual'', ''Trabajan envases que conservan.'', %L), '
           '(%L, %L, %L, %L, ''ia'', ''Modelan rutas de despacho en frio.'', %L), '
           '(%L, %L, %L, %L, ''manual'', ''La planta propia sirve de piloto.'', %L)',
           :'CL', :'AGRI', :'DA', :'KU1', :'MARIA',
           :'CP', :'AGRI', :'DA', :'KU2', :'MARIA',
           :'CD', :'AGRI', :'DA', :'KU3', :'MARIA',
           :'CA', :'AGRI', :'DA', :'KA', :'MARIA')),
         'EMP-01a', 'la ST propone cuatro candidatos en el desafío publicado de Agrícola') AS resultado;
  SELECT pg_temp.debe_entrar(pg_temp.intento_con_motivo(format(
           'UPDATE match_candidate SET status = ''en_shortlist'', shortlisted_by = %L, shortlisted_at = now(), updated_at = now() WHERE id IN (%L, %L)',
           :'MARIA', :'CL', :'CA')),
         'EMP-01b', 'pasa dos a la lista corta') AS resultado;
  SELECT pg_temp.debe_entrar(pg_temp.intento_con_motivo(format(
           'UPDATE match_candidate SET status = ''descartado'', discarded_reason = ''No calza con el alcance.'', updated_at = now() WHERE id = %L', :'CD')),
         'EMP-01c', 'descarta uno') AS resultado;
  SELECT pg_temp.debe_entrar(pg_temp.intento_con_motivo(format(
           'INSERT INTO collaboration_invitation (id, organization_id, candidate_id, sent_by, expires_at) VALUES '
           '(%L, %L, %L, %L, now() + interval ''14 days''), (%L, %L, %L, %L, now() + interval ''14 days'')',
           :'IL', :'AGRI', :'CL', :'MARIA', :'IA', :'AGRI', :'CA', :'MARIA')),
         'EMP-01d', 'e invita a los dos de la lista corta, uno de ellos la propia Agrícola') AS resultado;
  SELECT pg_temp.debe_quedar(pg_temp.candidatos_de(:'DA'), 'descartado,en_shortlist,en_shortlist,propuesto',
         'EMP-01e', 'la ST ve los cuatro, en todos sus estados') AS resultado;
  -- Y propone en el desafío de UBB, que es una universidad: el corte vale para
  -- toda dueña que no es operador.
  SELECT pg_temp.debe_entrar(pg_temp.intento_con_motivo(format(
           'INSERT INTO match_candidate (id, organization_id, challenge_id, capability_id, origin, rationale, created_by) VALUES '
           '(%L, %L, %L, %L, ''manual'', ''Su centro de envases sirve para esto.'', %L)',
           :'CU', :'UBB', :'DU', :'KU2', :'MARIA')),
         'EMP-01f', 'y propone en el desafío publicado de UBB') AS resultado;
COMMIT;

-- ---------------------------------------------------------------------------
\echo 'EMP-02 — LO QUE LA EMPRESA LEE: la lista corta y las invitaciones con su estado, nada más'
BEGIN;
  SELECT pg_temp.soy(:'AGRI', '', :'RODRIGO');
  SELECT pg_temp.debe_quedar(pg_temp.candidatos_de(:'DA'), 'en_shortlist,en_shortlist',
         'EMP-02a', 'de sus cuatro candidatos Agrícola ve los dos de la lista corta') AS resultado;
  SELECT pg_temp.debe_quedar(
           (SELECT count(*) FROM match_candidate WHERE id = :'CP')::text || '/'
             || (SELECT count(*) FROM match_candidate WHERE id = :'CD')::text,
           '0/0', 'EMP-02b', 'ni el propuesto ni el descartado, ni por su id') AS resultado;
  SELECT pg_temp.debe_quedar(
           (SELECT string_agg(id::text || '=' || status, ',' ORDER BY id) FROM collaboration_invitation WHERE challenge_id = :'DA'),
           :'IL' || '=enviada,' || :'IA' || '=enviada',
           'EMP-02c', 'lee las dos invitaciones de su desafío, con su estado') AS resultado;
  -- El cruce con que la pantalla arma la lista: cada candidato de la lista
  -- corta con su invitación. Ninguna invitación cuelga de un candidato que no ve.
  SELECT pg_temp.debe_quedar(
           (SELECT count(*) FROM collaboration_invitation ci
              LEFT JOIN match_candidate mc ON mc.id = ci.candidate_id
             WHERE ci.challenge_id = :'DA' AND mc.id IS NULL)::text,
           '0', 'EMP-02d', 'ninguna invitación apunta a un candidato que la empresa no ve (RF-004: sólo se invita desde la lista corta)') AS resultado;
  -- Declarar otro alcance no le abre nada más.
  SELECT pg_temp.soy(:'AGRI', 'matching', :'RODRIGO');
  SELECT pg_temp.debe_quedar(pg_temp.candidatos_de(:'DA'), 'en_shortlist,en_shortlist',
         'EMP-02e', 'declarando el alcance de matching, una empresa sigue viendo sólo la lista corta: no es operador') AS resultado;
  SELECT pg_temp.soy(:'UBB', '', :'CARLA');
  SELECT pg_temp.debe_quedar(pg_temp.candidatos_de(:'DU'), 'ninguno',
         'EMP-02f', 'UBB, dueña de DU, no ve el candidato propuesto en su desafío: el corte vale también para una universidad') AS resultado;
COMMIT;

-- ---------------------------------------------------------------------------
\echo 'EMP-03 — LO QUE LA EMPRESA NO ESCRIBE: proponer, lista corta, descartar, invitar, caducar, responder como quien invita'
BEGIN;
  SELECT pg_temp.soy(:'AGRI', '', :'RODRIGO');
  SELECT pg_temp.debe_rechazarlo_por(pg_temp.intento_con_motivo(format(
           'INSERT INTO match_candidate (organization_id, challenge_id, capability_id, origin, rationale, created_by) '
           'VALUES (%L, %L, %L, ''manual'', ''Fundamento suficiente para discutirlo.'', %L)',
           :'AGRI', :'DA', :'KS', :'RODRIGO')),
         '42501 «new row violates row-level security policy for table "match_candidate"»', 'EMP-03a',
         'no propone en su propio desafío') AS resultado;
  SELECT pg_temp.debe_no_alcanzar(pg_temp.intento_con_motivo(format(
           'UPDATE match_candidate SET status = ''en_shortlist'', shortlisted_by = %L, shortlisted_at = now(), updated_at = now() WHERE id = %L',
           :'RODRIGO', :'CP')),
         'EMP-03b', 'no pasa a la lista corta el propuesto, que ni ve') AS resultado;
  SELECT pg_temp.debe_no_alcanzar(pg_temp.intento_con_motivo(format(
           'UPDATE match_candidate SET rationale = ''La empresa lo reescribe.'' WHERE id = %L', :'CL')),
         'EMP-03c', 'no reescribe el candidato de su lista corta, que sí ve') AS resultado;
  SELECT pg_temp.debe_no_alcanzar(pg_temp.intento_con_motivo(format(
           'UPDATE match_candidate SET status = ''descartado'', discarded_reason = ''Ya no nos sirve.'', shortlisted_by = NULL, shortlisted_at = NULL WHERE id = %L', :'CA')),
         'EMP-03d', 'no descarta') AS resultado;
  SELECT pg_temp.debe_rechazarlo_por(pg_temp.intento_con_motivo(format(
           'INSERT INTO collaboration_invitation (organization_id, candidate_id, sent_by, expires_at) VALUES (%L, %L, %L, now() + interval ''14 days'')',
           :'AGRI', :'CL', :'RODRIGO')),
         '42501 «new row violates row-level security policy for table "collaboration_invitation"»', 'EMP-03e',
         'no invita, ni al candidato de su lista corta') AS resultado;
  SELECT pg_temp.debe_no_alcanzar(pg_temp.intento_con_motivo(
           'UPDATE collaboration_invitation SET status = ''expirada'' WHERE status = ''enviada'''),
         'EMP-03f', 'no caduca sus invitaciones (la vigencia la sigue dando el reloj; materializarla es de quien gestiona, 0101, #368)') AS resultado;
  SELECT pg_temp.debe_no_alcanzar(pg_temp.intento_con_motivo(format(
           'UPDATE collaboration_invitation SET status = ''aceptada'', responded_at = now(), responded_side = ''quien_invita'', responded_by = %L WHERE id = %L',
           :'RODRIGO', :'IL')),
         'EMP-03g', 'no responde como quien invita la invitación que se envió a UBB') AS resultado;
  SELECT pg_temp.debe_no_alcanzar(pg_temp.intento_con_motivo(format(
           'UPDATE collaboration_invitation SET status = ''aceptada'', responded_at = now(), responded_side = ''quien_invita'', responded_by = %L WHERE id = %L',
           :'RODRIGO', :'IA')),
         'EMP-03h', 'ni como dueña, sin alcance, la invitación a sí misma') AS resultado;
  SELECT pg_temp.debe_rechazarlo_por(pg_temp.intento_con_motivo(format(
           'DELETE FROM match_candidate WHERE id = %L', :'CL')),
         '42501 «permission denied for table match_candidate»', 'EMP-03i',
         'ni borra: el rol no tiene ese privilegio (0014)') AS resultado;
  -- Tras los intentos, todo sigue como lo dejó la ST.
  SELECT pg_temp.soy(:'ST', 'matching', :'MARIA');
  SELECT pg_temp.debe_quedar(
           pg_temp.candidatos_de(:'DA') || ' / '
             || (SELECT string_agg(status, ',' ORDER BY id) FROM collaboration_invitation WHERE challenge_id = :'DA'),
           'descartado,en_shortlist,en_shortlist,propuesto / enviada,enviada',
           'EMP-03j', 'ningún intento de la empresa dejó huella') AS resultado;
COMMIT;

-- ---------------------------------------------------------------------------
\echo 'EMP-04 — DOS MEMBRESÍAS: la persona de la ST, con el contexto de la empresa, no gestiona'
BEGIN;
  -- María es gestora regional de la ST y, desde la partida, representante en
  -- Agrícola. Con el contexto de Agrícola el inquilino es Agrícola: la base
  -- mira el TIPO del inquilino, no a la persona.
  SELECT pg_temp.soy(:'AGRI', '', :'MARIA');
  SELECT pg_temp.debe_quedar(pg_temp.candidatos_de(:'DA'), 'en_shortlist,en_shortlist',
         'EMP-04a', 'con el contexto de la empresa, María ve lo que ve la empresa') AS resultado;
  SELECT pg_temp.debe_rechazarlo_por(pg_temp.intento_con_motivo(format(
           'INSERT INTO match_candidate (organization_id, challenge_id, capability_id, origin, rationale, created_by) '
           'VALUES (%L, %L, %L, ''manual'', ''Fundamento suficiente para discutirlo.'', %L)',
           :'AGRI', :'DA', :'KS', :'MARIA')),
         '42501 «new row violates row-level security policy for table "match_candidate"»', 'EMP-04b',
         'y no propone, aunque sea la misma persona que gestiona desde la ST') AS resultado;
  SELECT pg_temp.soy(:'AGRI', 'matching', :'MARIA');
  SELECT pg_temp.debe_no_alcanzar(pg_temp.intento_con_motivo(format(
           'UPDATE match_candidate SET status = ''en_shortlist'', shortlisted_by = %L, shortlisted_at = now(), updated_at = now() WHERE id = %L',
           :'MARIA', :'CP')),
         'EMP-04c', 'ni declarando el alcance de matching desde la empresa') AS resultado;
  -- Con el contexto de la ST, la misma persona sí: la regla es el tipo y la región.
  SELECT pg_temp.soy(:'ST', 'matching', :'MARIA');
  SELECT pg_temp.debe_entrar(pg_temp.intento_con_motivo(format(
           'UPDATE match_candidate SET status = ''en_shortlist'', shortlisted_by = %L, shortlisted_at = now(), updated_at = now() WHERE id = %L',
           :'MARIA', :'CP')),
         'EMP-04d', 'con el contexto de la ST, la misma persona pone en lista corta') AS resultado;
  SELECT pg_temp.soy(:'AGRI', '', :'MARIA');
  SELECT pg_temp.debe_quedar(pg_temp.candidatos_de(:'DA'), 'en_shortlist,en_shortlist,en_shortlist',
         'EMP-04e', 'y la empresa lo ve aparecer en su lista corta') AS resultado;
ROLLBACK;

-- ---------------------------------------------------------------------------
\echo 'EMP-05 — LA EMPRESA INVITADA POR SU PROPIO DESAFÍO responde COMO INVITADA (I-19, #352 H1)'
BEGIN;
  -- IA: la ST invitó, a nombre de Agrícola, una capacidad de la propia Agrícola.
  SELECT pg_temp.soy(:'AGRI', 'invitacion', :'RODRIGO');
  SELECT pg_temp.debe_quedar(
           (SELECT invited_organization_id::text FROM collaboration_invitation WHERE id = :'IA'),
           :'AGRI', 'EMP-05a', 'la invitación nombra como invitada a la propia Agrícola') AS resultado;
  SELECT pg_temp.debe_entrar(pg_temp.intento_con_motivo(format(
           'UPDATE collaboration_invitation SET status = ''aceptada'', responded_at = now(), response_note = ''Nos sumamos.'', responded_side = ''invitada'', responded_by = %L WHERE id = %L',
           :'RODRIGO', :'IA')),
         'EMP-05b', 'Agrícola la acepta como invitada, con el alcance de invitación: el corte no le quita responder lo que recibió') AS resultado;
  SELECT pg_temp.soy(:'AGRI', '', :'RODRIGO');
  SELECT pg_temp.debe_quedar(
           (SELECT status || ' ' || responded_side || ' ' || responded_by FROM collaboration_invitation WHERE id = :'IA'),
           'aceptada invitada ' || :'RODRIGO', 'EMP-05c', 'y queda escrito que respondió la invitada, y qué persona') AS resultado;
  -- La de UBB no: ahí Agrícola no es la invitada.
  SELECT pg_temp.soy(:'AGRI', 'invitacion', :'RODRIGO');
  SELECT pg_temp.debe_no_alcanzar(pg_temp.intento_con_motivo(format(
           'UPDATE collaboration_invitation SET status = ''aceptada'', responded_at = now(), responded_side = ''invitada'', responded_by = %L WHERE id = %L',
           :'RODRIGO', :'IL')),
         'EMP-05d', 'pero no responde la que recibió UBB, ni con el alcance de invitación') AS resultado;
COMMIT;

-- ---------------------------------------------------------------------------
\echo 'EMP-06 — EL OPERADOR DUEÑO gestiona el matching de su propio desafío'
BEGIN;
  SELECT pg_temp.soy(:'ST', '', :'MARIA');
  SELECT pg_temp.debe_entrar(pg_temp.intento_con_motivo(format(
           'INSERT INTO match_candidate (id, organization_id, challenge_id, capability_id, origin, rationale, created_by) '
           'VALUES (%L, %L, %L, %L, ''manual'', ''Su laboratorio de frio sirve aqui.'', %L)',
           :'CS', :'ST', :'DS', :'KU1', :'MARIA')),
         'EMP-06a', 'la ST propone en SU desafío, sin el alcance de matching: es la dueña y es operador') AS resultado;
  SELECT pg_temp.debe_entrar(pg_temp.intento_con_motivo(format(
           'UPDATE match_candidate SET status = ''en_shortlist'', shortlisted_by = %L, shortlisted_at = now(), updated_at = now() WHERE id = %L',
           :'MARIA', :'CS')),
         'EMP-06b', 'lo pasa a la lista corta') AS resultado;
  SELECT pg_temp.debe_entrar(pg_temp.intento_con_motivo(format(
           'INSERT INTO collaboration_invitation (id, organization_id, candidate_id, sent_by, expires_at) VALUES (%L, %L, %L, %L, now() + interval ''14 days'')',
           :'IS', :'ST', :'CS', :'MARIA')),
         'EMP-06c', 'e invita') AS resultado;
  -- RF-004 (P0): un candidato no nace en la lista corta. Desde H2 lo para
  -- antes la política del operador dueño (nace `propuesto`, como en la 0095);
  -- la restricción de la tabla la mide `rf004-shortlist-humano.sql`.
  SELECT pg_temp.debe_rechazarlo_por(pg_temp.intento_con_motivo(format(
           'INSERT INTO match_candidate (organization_id, challenge_id, capability_id, origin, rationale, created_by, status) '
           'VALUES (%L, %L, %L, ''manual'', ''Fundamento suficiente para discutirlo.'', %L, ''en_shortlist'')',
           :'ST', :'DS', :'KU2', :'MARIA')),
         '42501 «new row violates row-level security policy for table "match_candidate"»', 'EMP-06d',
         'el operador dueño no hace nacer un candidato en la lista corta: nace propuesto (H2, como la 0095)') AS resultado;
COMMIT;

-- ---------------------------------------------------------------------------
\echo 'EMP-07 — EL CATÁLOGO: quién escribe en las dos tablas, y nada más'
BEGIN;
  SELECT pg_temp.soy(:'ST', '', :'MARIA');
  SELECT pg_temp.debe_quedar(
           (SELECT string_agg(tablename || '.' || policyname || ':' || cmd, ',' ORDER BY tablename, policyname)
              FROM pg_policies
             WHERE tablename IN ('match_candidate', 'collaboration_invitation') AND cmd <> 'SELECT'),
           'collaboration_invitation.collaboration_invitation_la_actualiza_el_operador_dueno:UPDATE,'
           'collaboration_invitation.collaboration_invitation_la_envia_el_operador_dueno:INSERT,'
           'collaboration_invitation.collaboration_invitation_la_envia_quien_gestiona_el_matching:INSERT,'
           'collaboration_invitation.collaboration_invitation_la_responde_la_invitada:UPDATE,'
           'collaboration_invitation.collaboration_invitation_la_vence_quien_gestiona_el_matching:UPDATE,'
           'collaboration_invitation.collaboration_invitation_operacion_con_inquilino:ALL,'
           'match_candidate.match_candidate_lo_decide_el_operador_dueno:UPDATE,'
           'match_candidate.match_candidate_lo_decide_quien_gestiona_el_matching:UPDATE,'
           'match_candidate.match_candidate_lo_propone_el_operador_dueno:INSERT,'
           'match_candidate.match_candidate_lo_propone_quien_gestiona_el_matching:INSERT,'
           'match_candidate.match_candidate_operacion_con_inquilino:ALL',
           'EMP-07a', 'escriben quien gestiona (0095; y desde la 0101 vence lo vencido, #368), la invitada al responder (0089), el operador dueño (0100) y operación con inquilino; la dueña que no es operador, nada') AS resultado;
  -- Las de operación son de `vt_migrator` y de nadie más; la aplicación no lo hereda.
  SELECT pg_temp.debe_quedar(
           (SELECT string_agg(policyname || ':' || array_to_string(roles, ','), ',' ORDER BY policyname)
              FROM pg_policies WHERE policyname LIKE '%operacion\_con\_inquilino')
             || ' heredan=' || pg_has_role('vt_app_runtime', 'vt_migrator', 'MEMBER')::text,
           'collaboration_invitation_operacion_con_inquilino:vt_migrator,match_candidate_operacion_con_inquilino:vt_migrator heredan=false',
           'EMP-07f', 'la escritura con inquilino del dueño de las tablas es sólo de vt_migrator, y vt_app_runtime no es miembro') AS resultado;
  SELECT pg_temp.debe_quedar(
           (SELECT count(*) FROM pg_policies
             WHERE policyname IN ('match_candidate_tenant_isolation', 'collaboration_invitation_tenant_isolation'))::text,
           '0', 'EMP-07b', 'las dos FOR ALL de la dueña (0014) ya no están') AS resultado;
  SELECT pg_temp.debe_quedar(
           (SELECT (NOT p.prosecdef)::text FROM pg_proc p WHERE p.oid = 'public.vt_inquilino_gestiona_el_matching()'::regprocedure),
           'true', 'EMP-07c', 'la función del tipo es de invocador (ni SECURITY DEFINER ni BYPASSRLS)') AS resultado;
  SELECT pg_temp.soy('', '', '');
  SELECT pg_temp.debe_quedar(vt_inquilino_gestiona_el_matching()::text, 'false',
         'EMP-07d', 'sin inquilino no gestiona nadie') AS resultado;
  SELECT pg_temp.soy(:'AGRI', '', '');
  SELECT pg_temp.debe_quedar(vt_inquilino_gestiona_el_matching()::text, 'false',
         'EMP-07e', 'con el de una empresa, tampoco') AS resultado;
COMMIT;

-- ---------------------------------------------------------------------------
\echo 'EMP-08 — H1 del CONTRA: la empresa que responde COMO INVITADA queda bajo las reglas de la invitada'
BEGIN;
  -- IA quedó aceptada en EMP-05. Se devuelve a `enviada` como superusuario y
  -- sin inquilino: es preparación, no lo que se mide.
  RESET ROLE;
  SELECT pg_temp.soy('', '', '');
  UPDATE collaboration_invitation
     SET status = 'enviada', responded_at = NULL, response_note = NULL, responded_side = NULL, responded_by = NULL
   WHERE id = :'IA';
  SET ROLE vt_app_runtime;
  SELECT pg_temp.soy(:'AGRI', 'invitacion', :'RODRIGO');
  SELECT pg_temp.debe_rechazarlo_por(pg_temp.intento_con_motivo(format(
           'UPDATE collaboration_invitation SET status = ''aceptada'', responded_at = now(), responded_side = ''invitada'', responded_by = %L, '
           'message = ''Lo reescribe la invitada.'' WHERE id = %L', :'RODRIGO', :'IA')),
         '23514 collaboration_invitation_la_invitada_no_la_modifica', 'EMP-08a',
         'al responder su autoinvitación, la empresa no reescribe el mensaje (X-03a)') AS resultado;
  SELECT pg_temp.debe_rechazarlo_por(pg_temp.intento_con_motivo(format(
           'UPDATE collaboration_invitation SET status = ''aceptada'', responded_at = now(), responded_side = ''invitada'', responded_by = %L, '
           'sent_by = %L WHERE id = %L', :'RODRIGO', :'RODRIGO', :'IA')),
         '23514 collaboration_invitation_la_invitada_no_la_modifica', 'EMP-08b',
         'ni quién la envió (X-03a)') AS resultado;
  SELECT pg_temp.debe_rechazarlo_por(pg_temp.intento_con_motivo(format(
           'UPDATE collaboration_invitation SET status = ''aceptada'', responded_at = now(), responded_side = ''invitada'', responded_by = %L, '
           'expires_at = now() + interval ''90 days'' WHERE id = %L', :'RODRIGO', :'IA')),
         '23514 collaboration_invitation_la_invitada_no_la_modifica', 'EMP-08c',
         'ni el plazo (X-03a)') AS resultado;
  -- Agrícola cierra su desafío (como superusuario: preparación).
  RESET ROLE;
  SELECT pg_temp.soy('', '', '');
  UPDATE challenge SET status = 'closed', closed_at = now(), closed_by = :'RODRIGO', closure_reason = 'Cierre de la suite 0100.' WHERE id = :'DA';
  SET ROLE vt_app_runtime;
  SELECT pg_temp.soy(:'AGRI', 'invitacion', :'RODRIGO');
  SELECT pg_temp.debe_rechazarlo_por(pg_temp.intento_con_motivo(format(
           'UPDATE collaboration_invitation SET status = ''aceptada'', responded_at = now(), responded_side = ''invitada'', responded_by = %L WHERE id = %L',
           :'RODRIGO', :'IA')),
         '23514 collaboration_invitation_desafio_abierto', 'EMP-08d',
         'y no responde con el desafío ya cerrado (X-03e)') AS resultado;
  SELECT pg_temp.soy(:'AGRI', '', :'RODRIGO');
  SELECT pg_temp.debe_no_alcanzar(pg_temp.intento_con_motivo(format(
           'UPDATE collaboration_invitation SET status = ''aceptada'', responded_at = now(), responded_side = ''invitada'', responded_by = %L WHERE id = %L',
           :'RODRIGO', :'IA')),
         'EMP-08e', 'ni sin el alcance de invitación, como dueña: no tiene política de escritura') AS resultado;
ROLLBACK;

-- ---------------------------------------------------------------------------
\echo 'EMP-09 — H2 del CONTRA: el operador dueño escribe con las reglas de la 0095, no con más'
BEGIN;
  -- Preparación, como superusuario: una capacidad institucional de UBB (la ST
  -- no la lee) y un desafío de la ST que ya pasó por matching y está cerrado.
  RESET ROLE;
  SELECT pg_temp.soy('', '', '');
  INSERT INTO capability (id, organization_id, subject_type, title, visibility, created_by)
  VALUES (:'KUI', :'UBB', 'organizacion', 'Equipo interno de UBB (0100)', 'institucional', :'CARLA');
  INSERT INTO challenge (id, organization_id, created_by, title, status, visibility, reviewed_by, reviewed_at, sent_to_matching_at)
  VALUES (:'DSC', :'ST', :'MARIA', 'Desafio cerrado de la Secretaria (0100)', 'published', 'ecosystem', :'CARLA', now(), now());
  UPDATE challenge SET status = 'closed', closed_at = now(), closed_by = :'MARIA', closure_reason = 'Cierre de la suite 0100.' WHERE id = :'DSC';
  SET ROLE vt_app_runtime;
  SELECT pg_temp.soy(:'ST', '', :'MARIA');

  SELECT pg_temp.debe_rechazarlo_por(pg_temp.intento_con_motivo(format(
           'INSERT INTO match_candidate (id, organization_id, challenge_id, capability_id, origin, rationale, created_by) '
           'VALUES (%L, %L, %L, %L, ''manual'', ''Fundamento suficiente para discutirlo.'', %L)',
           :'CS2', :'ST', :'DS', :'KU2', :'CARLA')),
         '42501 «new row violates row-level security policy for table "match_candidate"»', 'EMP-09a',
         'no propone a nombre de otra persona (created_by ajeno)') AS resultado;
  SELECT pg_temp.debe_rechazarlo_por(pg_temp.intento_con_motivo(format(
           'INSERT INTO match_candidate (id, organization_id, challenge_id, capability_id, origin, rationale, created_by) '
           'VALUES (%L, %L, %L, %L, ''manual'', ''Fundamento suficiente para discutirlo.'', %L)',
           :'CS2', :'ST', :'DSC', :'KU2', :'MARIA')),
         '42501 «new row violates row-level security policy for table "match_candidate"»', 'EMP-09b',
         'no propone en un desafío suyo que no está publicado') AS resultado;
  SELECT pg_temp.debe_rechazarlo_por(pg_temp.intento_con_motivo(format(
           'INSERT INTO match_candidate (id, organization_id, challenge_id, capability_id, origin, rationale, created_by) '
           'VALUES (%L, %L, %L, %L, ''manual'', ''Fundamento suficiente para discutirlo.'', %L)',
           :'CS2', :'ST', :'DA', :'KU2', :'MARIA')),
         '42501 «new row violates row-level security policy for table "match_candidate"»', 'EMP-09c',
         'no cuelga un candidato propio del desafío de Agrícola (X-08; la 0099 es la segunda barrera)') AS resultado;
  SELECT pg_temp.debe_rechazarlo_por(pg_temp.intento_con_motivo(format(
           'INSERT INTO match_candidate (id, organization_id, challenge_id, capability_id, origin, rationale, created_by, created_at, updated_at) '
           'VALUES (%L, %L, %L, %L, ''manual'', ''Fundamento suficiente para discutirlo.'', %L, now() - interval ''3 days'', now() - interval ''3 days'')',
           :'CS2', :'ST', :'DS', :'KU2', :'MARIA')),
         '23514 match_candidate_con_su_hora', 'EMP-09d',
         'no antedata una propuesta') AS resultado;
  SELECT pg_temp.debe_rechazarlo_por(pg_temp.intento_con_motivo(format(
           'INSERT INTO match_candidate (id, organization_id, challenge_id, capability_id, origin, rationale, created_by) '
           'VALUES (%L, %L, %L, %L, ''manual'', ''Fundamento suficiente para discutirlo.'', %L)',
           :'CS2', :'ST', :'DS', :'KUI', :'MARIA')),
         '23514 match_candidate_capacidad_que_la_duena_no_lee', 'EMP-09e',
         'no propone una capacidad que no lee (la institucional de UBB)') AS resultado;
  SELECT pg_temp.debe_entrar(pg_temp.intento_con_motivo(format(
           'INSERT INTO match_candidate (id, organization_id, challenge_id, capability_id, origin, rationale, created_by) '
           'VALUES (%L, %L, %L, %L, ''manual'', ''Su centro de envases sirve aqui.'', %L)',
           :'CS2', :'ST', :'DS', :'KU2', :'MARIA')),
         'EMP-09f', 'y propone bien: en su desafío publicado, a su nombre, con la hora de la transacción') AS resultado;

  SELECT pg_temp.debe_rechazarlo_por(pg_temp.intento_con_motivo(format(
           'UPDATE match_candidate SET status = ''en_shortlist'', shortlisted_by = %L, shortlisted_at = now(), updated_at = now() WHERE id = %L',
           :'CARLA', :'CS2')),
         '42501 «new row violates row-level security policy for table "match_candidate"»', 'EMP-09g',
         'no sella la lista corta a nombre de otra persona') AS resultado;
  SELECT pg_temp.debe_rechazarlo_por(pg_temp.intento_con_motivo(format(
           'UPDATE match_candidate SET status = ''en_shortlist'', shortlisted_by = %L, shortlisted_at = now() - interval ''3 days'', updated_at = now() WHERE id = %L',
           :'MARIA', :'CS2')),
         '23514 match_candidate_con_su_hora', 'EMP-09h',
         'ni la antedata') AS resultado;
  SELECT pg_temp.debe_rechazarlo_por(pg_temp.intento_con_motivo(format(
           'UPDATE match_candidate SET rationale = ''Lo reescribe el operador dueno.'', updated_at = now() WHERE id = %L', :'CS')),
         '23514 match_candidate_quien_gestiona_no_lo_reescribe', 'EMP-09i',
         'no reescribe el fundamento') AS resultado;
  SELECT pg_temp.debe_rechazarlo_por(pg_temp.intento_con_motivo(format(
           'UPDATE match_candidate SET created_by = %L, updated_at = now() WHERE id = %L', :'CARLA', :'CS')),
         '23514 match_candidate_quien_gestiona_no_lo_reescribe', 'EMP-09j',
         'ni quién lo propuso') AS resultado;
  SELECT pg_temp.debe_rechazarlo_por(pg_temp.intento_con_motivo(format(
           'UPDATE match_candidate SET status = ''propuesto'', shortlisted_by = NULL, shortlisted_at = NULL, updated_at = now() WHERE id = %L', :'CS')),
         '23514 match_candidate_quien_gestiona_solo_decide', 'EMP-09k',
         'ni lo devuelve de la lista corta a propuesto') AS resultado;
  SELECT pg_temp.debe_entrar(pg_temp.intento_con_motivo(format(
           'UPDATE match_candidate SET status = ''en_shortlist'', shortlisted_by = %L, shortlisted_at = now(), updated_at = now() WHERE id = %L',
           :'MARIA', :'CS2')),
         'EMP-09l', 'y pone en lista corta bien: con su sello y su hora') AS resultado;

  SELECT pg_temp.debe_rechazarlo_por(pg_temp.intento_con_motivo(format(
           'INSERT INTO collaboration_invitation (id, organization_id, candidate_id, sent_by, expires_at) VALUES (%L, %L, %L, %L, now() + interval ''14 days'')',
           :'IS2', :'ST', :'CS2', :'CARLA')),
         '42501 «new row violates row-level security policy for table "collaboration_invitation"»', 'EMP-09m',
         'no invita a nombre de otra persona (sent_by ajeno)') AS resultado;
  SELECT pg_temp.debe_rechazarlo_por(pg_temp.intento_con_motivo(format(
           'INSERT INTO collaboration_invitation (id, organization_id, candidate_id, sent_by, sent_at, expires_at) VALUES (%L, %L, %L, %L, now() - interval ''3 days'', now() + interval ''14 days'')',
           :'IS2', :'ST', :'CS2', :'MARIA')),
         '23514 collaboration_invitation_envio_con_su_hora', 'EMP-09n',
         'ni antedata el envío') AS resultado;
  SELECT pg_temp.debe_entrar(pg_temp.intento_con_motivo(format(
           'INSERT INTO collaboration_invitation (id, organization_id, candidate_id, sent_by, expires_at) VALUES (%L, %L, %L, %L, now() + interval ''14 days'')',
           :'IS2', :'ST', :'CS2', :'MARIA')),
         'EMP-09o', 'e invita bien: a su nombre y con la hora de la transacción') AS resultado;
  SELECT pg_temp.debe_rechazarlo_por(pg_temp.intento_con_motivo(format(
           'UPDATE collaboration_invitation SET message = ''Lo reescribe el operador dueno.'' WHERE id = %L', :'IS')),
         '23514 collaboration_invitation_el_operador_dueno_no_la_reescribe', 'EMP-09p',
         'no reescribe el mensaje de una invitación enviada') AS resultado;
  SELECT pg_temp.debe_rechazarlo_por(pg_temp.intento_con_motivo(format(
           'UPDATE collaboration_invitation SET sent_by = %L WHERE id = %L', :'CARLA', :'IS')),
         '23514 collaboration_invitation_el_operador_dueno_no_la_reescribe', 'EMP-09q',
         'ni quién la envió') AS resultado;
  SELECT pg_temp.debe_rechazarlo_por(pg_temp.intento_con_motivo(format(
           'UPDATE collaboration_invitation SET expires_at = expires_at + interval ''30 days'' WHERE id = %L', :'IS')),
         '23514 collaboration_invitation_el_operador_dueno_no_la_reescribe', 'EMP-09r',
         'ni alarga el plazo') AS resultado;
  -- #368 (0101, QA-24 del CONTRA): IS sigue VIGENTE. Darla por vencida antes
  -- de su plazo dejaba invitar de nuevo y devolverla a enviada (dos vigentes).
  -- Materializar una vencida de verdad lo mide VEN-07 en
  -- m04-la-secretaria-tecnica-vence-lo-que-envia.sql.
  SELECT pg_temp.debe_rechazarlo_por(pg_temp.intento_con_motivo(format(
           'UPDATE collaboration_invitation SET status = ''expirada'' WHERE id = %L', :'IS')),
         '23514 collaboration_invitation_solo_vence_lo_vencido', 'EMP-09s',
         'no da por vencida una invitación cuyo plazo no pasó (0101)') AS resultado;

  -- Con su desafío cerrado, el operador dueño ya no decide ni propone en él.
  RESET ROLE;
  SELECT pg_temp.soy('', '', '');
  UPDATE challenge SET status = 'closed', closed_at = now(), closed_by = :'MARIA', closure_reason = 'Cierre de la suite 0100.' WHERE id = :'DS';
  SET ROLE vt_app_runtime;
  SELECT pg_temp.soy(:'ST', '', :'MARIA');
  SELECT pg_temp.debe_no_alcanzar(pg_temp.intento_con_motivo(format(
           'UPDATE match_candidate SET status = ''descartado'', discarded_reason = ''Ya no aplica.'', updated_at = now() WHERE id = %L', :'CS2')),
         'EMP-09t', 'con el desafío cerrado no decide sobre sus candidatos') AS resultado;
  SELECT pg_temp.debe_rechazarlo_por(pg_temp.intento_con_motivo(format(
           'INSERT INTO match_candidate (organization_id, challenge_id, capability_id, origin, rationale, created_by) '
           'VALUES (%L, %L, %L, ''manual'', ''Fundamento suficiente para discutirlo.'', %L)',
           :'ST', :'DS', :'KU3', :'MARIA')),
         '42501 «new row violates row-level security policy for table "match_candidate"»', 'EMP-09u',
         'ni propone') AS resultado;
ROLLBACK;
