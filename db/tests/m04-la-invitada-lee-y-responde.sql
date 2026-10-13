-- m04-la-invitada-lee-y-responde.sql — suite de ATAQUE de la migración 0089 (#343).
--
-- El defecto, visto en el navegador el 07-10-2026: una empresa invita a una
-- universidad a colaborar en su desafío y la universidad no se entera nunca.
-- `challenge` sólo lo leían su dueña y quien revisa la admisibilidad;
-- `collaboration_invitation` sólo la organización que invita.
--
-- La 0089 sella en cada invitación a QUIÉN se invitó, a qué desafío y por qué
-- capacidad, y con ese hecho abre, sólo si el API declara
-- `vt.alcance = 'invitacion'`:
--   · a la invitada, la LECTURA de su invitación vigente y del desafío
--     publicado, y
--   · la RESPUESTA a su invitación: aceptarla o rechazarla, y nada más.
--
-- DECISIONES INTERINAS (#343, 08-10-2026, a ratificar por el dueño; I-10):
--   A. vigente = aceptada, o enviada con el plazo en el futuro;
--   B. el desafío se lee mientras está publicado;
--   C. no se abren la necesidad, los documentos, la clasificación, la bitácora
--      ni los candidatos;
--   D. la invitada lee su invitación, no las de otras organizaciones;
--   E. la invitada responde: es la única escritura sobre una fila ajena.
--
-- Requisitos: VT-M04-RF-006, VT-M04-RF-007, VT-IAM-RF-009, VT-M03-RF-008 (P0),
-- VT-SEC-TEN-001, VT-SEC-TEN-004.
--
-- Se ejecuta como `vt_app_runtime` (sin superusuario y sin BYPASSRLS) sobre la
-- base con el seed de desarrollo, y monta su corpus por el camino real: cada
-- organización escribe con su inquilino, el desafío recorre el grafo de la 0036
-- y el sello de la invitación lo pone el disparador. Imprime un veredicto por
-- caso: «PASA …» o «FALLA …». Una sola FALLA, o un ERROR suelto, bloquea.

\set ON_ERROR_STOP on
\set UNACH   '00000000-0000-4000-8000-000000000001'
\set ST      '00000000-0000-4000-8000-000000000002'
\set ANDES   '00000000-0000-4000-8000-000000000003'
\set AGRI    '00000000-0000-4000-8000-000000000004'
\set UBB     '00000000-0000-4000-8000-000000000005'
\set MARIA   '00000000-0000-4000-8000-000000000031'
\set RODRIGO '00000000-0000-4000-8000-000000000032'
\set CARLA   '00000000-0000-4000-8000-000000000033'

-- Capacidades: K1, K3 y K6 de UnACh; K2 y K5 de UBB.
\set K1 'e3430000-0000-4000-8000-000000000001'
\set K2 'e3430000-0000-4000-8000-000000000002'
\set K3 'e3430000-0000-4000-8000-000000000003'
\set K5 'e3430000-0000-4000-8000-000000000005'
\set K6 'e3430000-0000-4000-8000-000000000006'
-- Desafíos de Agrícola. D1: publicado, con invitaciones. D2: publicado, se
-- cierra a mitad. D3: publicado y sin invitar a nadie. D4: publicado, invita
-- sólo a UBB. D5: borrador. DU: de la propia UBB (se invita a sí misma).
\set D1 'd3430000-0000-4000-8000-000000000001'
\set D2 'd3430000-0000-4000-8000-000000000002'
\set D3 'd3430000-0000-4000-8000-000000000003'
\set D4 'd3430000-0000-4000-8000-000000000004'
\set D5 'd3430000-0000-4000-8000-000000000005'
\set DU 'd3430000-0000-4000-8000-00000000000f'
\set N1 'a3430000-0000-4000-8000-000000000001'
-- Candidatos (todos en lista corta).
\set C11 'c3430000-0000-4000-8000-000000000011'
\set C12 'c3430000-0000-4000-8000-000000000012'
\set C13 'c3430000-0000-4000-8000-000000000013'
\set C16 'c3430000-0000-4000-8000-000000000016'
\set C21 'c3430000-0000-4000-8000-000000000021'
\set C25 'c3430000-0000-4000-8000-000000000025'
\set C31 'c3430000-0000-4000-8000-000000000031'
\set C42 'c3430000-0000-4000-8000-000000000042'
\set CU  'c3430000-0000-4000-8000-0000000000ff'
-- Invitaciones.
\set I1  '13430000-0000-4000-8000-000000000001'
\set I2  '13430000-0000-4000-8000-000000000002'
\set I3  '13430000-0000-4000-8000-000000000003'
\set I4  '13430000-0000-4000-8000-000000000004'
\set I5  '13430000-0000-4000-8000-000000000005'
\set I6  '13430000-0000-4000-8000-000000000006'
\set I7  '13430000-0000-4000-8000-000000000007'
\set I8  '13430000-0000-4000-8000-000000000008'
\set I9  '13430000-0000-4000-8000-000000000009'
\set I10 '13430000-0000-4000-8000-000000000010'
\set I11 '13430000-0000-4000-8000-000000000011'
\set IU  '13430000-0000-4000-8000-0000000000ff'
-- El candidato CRUZADO (INV-19): K9 es una capacidad de Andes; CX y CY, dos
-- candidatos de Andes colgados del desafío D3 de Agrícola; IX e IY, las
-- invitaciones que Andes intenta enviar sobre ellos.
\set K9 'e3430000-0000-4000-8000-000000000009'
\set CX 'c3430000-0000-4000-8000-0000000000c1'
\set CY 'c3430000-0000-4000-8000-0000000000c2'
\set IX '13430000-0000-4000-8000-0000000000c1'
\set IY '13430000-0000-4000-8000-0000000000c2'

-- De INVOCADOR y creadas antes de bajar de rol: lo que ejecutan lo ejecuta
-- `vt_app_runtime`, con su RLS. 'rechazado' (ERROR), 'cero' (RLS dejó la fila
-- fuera de alcance) o 'aceptado'.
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

-- Lo mismo, pero dice POR QUÉ se rechazó: 'rechazado <SQLSTATE> <restricción>'.
-- `intento` llama 'rechazado' a CUALQUIER error, y con eso un caso puede pasar
-- sin medir lo que dice medir: si la sentencia la tumba otra cosa —un dato del
-- corpus que cambió, una regla nueva, un error de sintaxis— el veredicto sale
-- igual de verde (T-1 de #343, 13-10-2026). Donde importa QUÉ barrera rechaza,
-- se compara el motivo entero.
CREATE FUNCTION pg_temp.intento_con_motivo(p_sql text) RETURNS text
LANGUAGE plpgsql AS $$
DECLARE
  n             bigint;
  v_estado      text;
  v_restriccion text;
BEGIN
  BEGIN
    EXECUTE p_sql;
    GET DIAGNOSTICS n = ROW_COUNT;
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_estado = RETURNED_SQLSTATE, v_restriccion = CONSTRAINT_NAME;
    RETURN 'rechazado ' || v_estado || ' ' || COALESCE(NULLIF(v_restriccion, ''), '(sin restricción)');
  END;
  IF n = 0 THEN RETURN 'cero'; END IF;
  RETURN 'aceptado';
END
$$;

-- Fija quién pregunta. `p_alcance` vacío = sin alcance declarado.
CREATE FUNCTION pg_temp.soy(p_org text, p_alcance text) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('vt.organization_id', p_org, true);
  PERFORM set_config('vt.alcance', p_alcance, true);
END
$$;

-- Un nodo de la taxonomía común, para clasificar un desafío. Se crea ANTES de
-- bajar de rol: desde la 0079 el catálogo lo escribe sólo la plataforma.
\set TAX 'f3430000-0000-4000-8000-000000000001'
INSERT INTO capability_taxonomy (id, code, label) VALUES (:'TAX', 'INV-343', 'Poscosecha');

SET ROLE vt_app_runtime;

-- ---------------------------------------------------------------------------
\echo '== Partida: las universidades declaran sus capacidades y las comparten =='
BEGIN;
  SELECT pg_temp.soy(:'UNACH', '');
  INSERT INTO capability (id, organization_id, subject_type, title, visibility, created_by) VALUES
    (:'K1', :'UNACH', 'organizacion', 'Laboratorio de poscosecha', 'ecosistema', :'MARIA'),
    (:'K3', :'UNACH', 'organizacion', 'Grupo de agroindustria',    'ecosistema', :'MARIA'),
    (:'K6', :'UNACH', 'organizacion', 'Planta de procesos',        'ecosistema', :'MARIA');
  SELECT pg_temp.soy(:'UBB', '');
  INSERT INTO capability (id, organization_id, subject_type, title, visibility, created_by) VALUES
    (:'K2', :'UBB', 'organizacion', 'Centro de biomateriales',  'ecosistema', :'CARLA'),
    (:'K5', :'UBB', 'organizacion', 'Laboratorio de logística', 'ecosistema', :'CARLA');
COMMIT;

\echo '== Agrícola registra una necesidad con documento y cinco desafíos; envía cuatro a revisión =='
BEGIN;
  SELECT pg_temp.soy(:'AGRI', '');
  INSERT INTO need (id, organization_id, created_by, title) VALUES (:'N1', :'AGRI', :'RODRIGO', 'Se pierde fruta en el packing');
  INSERT INTO file_asset (organization_id, need_id, uploaded_by, file_name, mime_type, size_bytes, content)
  VALUES (:'AGRI', :'N1', :'RODRIGO', 'antecedentes.txt', 'text/plain', 3, 'abc');
  INSERT INTO challenge (id, organization_id, need_id, created_by, title, objective, scope) VALUES
    (:'D1', :'AGRI', :'N1', :'RODRIGO', 'Frio en poscosecha',    'Reducir la perdida',  'Packing de Chillan'),
    (:'D2', :'AGRI', NULL,  :'RODRIGO', 'Logistica de despacho', 'Ordenar el despacho', 'Bodega de San Carlos'),
    (:'D3', :'AGRI', NULL,  :'RODRIGO', 'Riego tecnificado',     'Bajar el consumo',    'Predio de Coihueco'),
    (:'D4', :'AGRI', NULL,  :'RODRIGO', 'Envases compostables',  'Cambiar el envase',   'Linea de berries'),
    (:'D5', :'AGRI', NULL,  :'RODRIGO', 'Borrador sin enviar',   'Objetivo escrito',    'Alcance escrito');
  INSERT INTO file_asset (organization_id, uploaded_by, file_name, mime_type, size_bytes, content, subject_type, subject_id)
  VALUES (:'AGRI', :'RODRIGO', 'bases.txt', 'text/plain', 3, 'abc', 'challenge', :'D1');
  UPDATE challenge SET status = 'submitted', updated_at = now() WHERE id IN (:'D1', :'D2', :'D3', :'D4');
COMMIT;

\echo '== La Secretaría Técnica los declara admisibles, y Agrícola los envía a matching =='
BEGIN;
  SELECT pg_temp.soy(:'ST', 'admisibilidad');
  SELECT set_config('vt.identity_id', :'MARIA', true);
  UPDATE challenge SET status = 'admissible', reviewed_by = :'MARIA', reviewed_at = now(), updated_at = now()
   WHERE id IN (:'D1', :'D2', :'D3', :'D4');
COMMIT;
BEGIN;
  SELECT pg_temp.soy(:'AGRI', '');
  UPDATE challenge SET status = 'published', visibility = 'ecosystem', sent_to_matching_at = now(), updated_at = now()
   WHERE id IN (:'D1', :'D2', :'D3', :'D4');
COMMIT;

\echo '== Agrícola pone ocho candidatos en lista corta. C12 (UBB en D1) NUNCA recibirá invitación =='
BEGIN;
  SELECT pg_temp.soy(:'AGRI', '');
  INSERT INTO match_candidate (id, organization_id, challenge_id, capability_id, origin, rationale, status, shortlisted_by, shortlisted_at, created_by) VALUES
    (:'C11', :'AGRI', :'D1', :'K1', 'manual', 'Tienen camara de frio experimental.',   'en_shortlist', :'RODRIGO', now(), :'RODRIGO'),
    (:'C12', :'AGRI', :'D1', :'K2', 'manual', 'Trabajan embalajes que conservan.',    'en_shortlist', :'RODRIGO', now(), :'RODRIGO'),
    (:'C13', :'AGRI', :'D1', :'K3', 'ia',     'Linea de agroindustria afin al caso.', 'en_shortlist', :'RODRIGO', now(), :'RODRIGO'),
    (:'C16', :'AGRI', :'D4', :'K6', 'manual', 'Su planta de procesos sirve de piloto.', 'en_shortlist', :'RODRIGO', now(), :'RODRIGO'),
    (:'C21', :'AGRI', :'D2', :'K1', 'manual', 'Tambien saben de cadena de frio.',     'en_shortlist', :'RODRIGO', now(), :'RODRIGO'),
    (:'C25', :'AGRI', :'D2', :'K5', 'manual', 'Modelan rutas de despacho en frio.',   'en_shortlist', :'RODRIGO', now(), :'RODRIGO'),
    (:'C31', :'AGRI', :'D3', :'K1', 'manual', 'Podrian medir humedad en el predio.',  'en_shortlist', :'RODRIGO', now(), :'RODRIGO'),
    (:'C42', :'AGRI', :'D4', :'K2', 'manual', 'Desarrollan envases compostables.',    'en_shortlist', :'RODRIGO', now(), :'RODRIGO');
COMMIT;

-- ---------------------------------------------------------------------------
\echo 'INV-01 — EL SELLO LO PONE EL MOTOR: a quién se invitó, a qué desafío y por qué capacidad'
BEGIN;
  SELECT pg_temp.soy(:'AGRI', '');
  -- Como invita el API: sin nombrar las tres columnas.
  INSERT INTO collaboration_invitation (id, organization_id, candidate_id, message, sent_by, expires_at)
  VALUES (:'I1', :'AGRI', :'C11', 'Nos interesa su camara de frio.', :'RODRIGO', now() + interval '14 days');
  SELECT CASE WHEN (SELECT count(*) FROM collaboration_invitation
                     WHERE id = :'I1' AND invited_organization_id = :'UNACH'
                       AND challenge_id = :'D1' AND capability_id = :'K1') = 1
    THEN 'PASA  INV-01a (la invitación nace sellada: UnACh, el desafío y la capacidad del candidato)'
    ELSE 'FALLA INV-01a (la invitación no lleva el sello de a quién se invitó)' END AS resultado;

  -- Una sentencia que MANDA un sello falso: se ignora, queda el verdadero.
  INSERT INTO collaboration_invitation (id, organization_id, candidate_id, sent_by, expires_at,
                                        invited_organization_id, challenge_id, capability_id)
  VALUES (:'I4', :'AGRI', :'C42', :'RODRIGO', now() + interval '14 days', :'ANDES', :'D5', :'K1');
  SELECT CASE WHEN (SELECT count(*) FROM collaboration_invitation
                     WHERE id = :'I4' AND invited_organization_id = :'UBB'
                       AND challenge_id = :'D4' AND capability_id = :'K2') = 1
    THEN 'PASA  INV-01b (un sello escrito a mano al invitar se ignora: manda el candidato)'
    ELSE 'FALLA INV-01b (se pudo invitar declarando a otra organización como invitada)' END AS resultado;

  SELECT CASE pg_temp.intento(format('UPDATE collaboration_invitation SET invited_organization_id = %L WHERE id = %L', :'ANDES', :'I1'))
    WHEN 'rechazado' THEN 'PASA  INV-01c (quien invita no cambia después a quién invitó)'
    ELSE 'FALLA INV-01c (se cambió la organización invitada de una invitación ya enviada)' END AS resultado;
  SELECT CASE pg_temp.intento(format('UPDATE collaboration_invitation SET challenge_id = %L WHERE id = %L', :'D3', :'I1'))
    WHEN 'rechazado' THEN 'PASA  INV-01d (ni a qué desafío)'
    ELSE 'FALLA INV-01d (se cambió el desafío de una invitación ya enviada)' END AS resultado;
  SELECT CASE pg_temp.intento(format('UPDATE collaboration_invitation SET capability_id = %L WHERE id = %L', :'K3', :'I1'))
    WHEN 'rechazado' THEN 'PASA  INV-01e (ni por qué capacidad)'
    ELSE 'FALLA INV-01e (se cambió la capacidad de una invitación ya enviada)' END AS resultado;
  SELECT CASE pg_temp.intento(format('UPDATE collaboration_invitation SET candidate_id = %L WHERE id = %L', :'C31', :'I1'))
    WHEN 'rechazado' THEN 'PASA  INV-01f (ni de qué candidato cuelga)'
    ELSE 'FALLA INV-01f (se colgó la invitación de otro candidato sin mover su sello)' END AS resultado;
COMMIT;

\echo 'INV-02 — no se invita por una capacidad que su dueña retiró, ni por un candidato que no se lee'
BEGIN;
  SELECT pg_temp.soy(:'UNACH', '');
  UPDATE capability SET visibility = 'institucional', updated_at = now() WHERE id = :'K3';
  SELECT pg_temp.soy(:'AGRI', '');
  SELECT CASE pg_temp.intento(format(
           'INSERT INTO collaboration_invitation (organization_id, candidate_id, sent_by, expires_at) VALUES (%L, %L, %L, now() + interval ''14 days'')',
           :'AGRI', :'C13', :'RODRIGO'))
    WHEN 'rechazado' THEN 'PASA  INV-02a (la capacidad dejó de compartirse: la invitación no entra)'
    ELSE 'FALLA INV-02a (se invitó por una capacidad que su dueña ya no comparte)' END AS resultado;
  -- Otra empresa intenta invitar a nombre propio sobre el candidato de Agrícola.
  SELECT pg_temp.soy(:'ANDES', '');
  SELECT CASE pg_temp.intento(format(
           'INSERT INTO collaboration_invitation (organization_id, candidate_id, sent_by, expires_at) VALUES (%L, %L, %L, now() + interval ''14 days'')',
           :'ANDES', :'C11', :'MARIA'))
    WHEN 'rechazado' THEN 'PASA  INV-02b (otra empresa no invita sobre un candidato que no es suyo)'
    ELSE 'FALLA INV-02b (otra empresa colgó una invitación del candidato de Agrícola)' END AS resultado;
  SELECT pg_temp.soy(:'UNACH', '');
  UPDATE capability SET visibility = 'ecosistema', updated_at = now() WHERE id = :'K3';
COMMIT;

-- ---------------------------------------------------------------------------
\echo 'INV-03 — SIN ALCANCE DECLARADO nada cambia para nadie (fallo seguro)'
BEGIN;
  SELECT pg_temp.soy(:'UNACH', '');
  SELECT CASE WHEN (SELECT count(*) FROM challenge WHERE organization_id = :'AGRI') = 0
               AND (SELECT count(*) FROM collaboration_invitation) = 0
    THEN 'PASA  INV-03a (la invitada, sin alcance: 0 desafíos ajenos y 0 invitaciones)'
    ELSE 'FALLA INV-03a (sin declarar el alcance la invitada lee lo ajeno: lo traería todo listado)' END AS resultado;
  SELECT pg_temp.soy(:'UNACH', 'admisibilidad');
  SELECT CASE WHEN (SELECT count(*) FROM challenge WHERE organization_id = :'AGRI') = 0
               AND (SELECT count(*) FROM collaboration_invitation) = 0
    THEN 'PASA  INV-03b (con el alcance de ADMISIBILIDAD tampoco: son dos alcances distintos)'
    ELSE 'FALLA INV-03b (el alcance de admisibilidad abre lo invitado: siete rutas cambiarían de alcance)' END AS resultado;
  SELECT pg_temp.soy(:'UNACH', 'plataforma');
  SELECT CASE WHEN (SELECT count(*) FROM challenge WHERE organization_id = :'AGRI') = 0
               AND (SELECT count(*) FROM collaboration_invitation) = 0
    THEN 'PASA  INV-03c (ni con el de plataforma)'
    ELSE 'FALLA INV-03c (el alcance de plataforma abre lo invitado)' END AS resultado;
  SELECT pg_temp.soy('', 'invitacion');
  SELECT CASE WHEN (SELECT count(*) FROM challenge) = 0 AND (SELECT count(*) FROM collaboration_invitation) = 0
    THEN 'PASA  INV-03d (alcance declarado y SIN inquilino: 0 filas)'
    ELSE 'FALLA INV-03d (sin inquilino se leen desafíos o invitaciones)' END AS resultado;
COMMIT;

\echo 'INV-04 — la 0089 no le quita nada a quien revisa la admisibilidad (0081, 0082)'
BEGIN;
  SELECT pg_temp.soy(:'ST', 'admisibilidad');
  SELECT set_config('vt.identity_id', :'MARIA', true);
  SELECT CASE WHEN (SELECT count(*) FROM challenge WHERE id IN (:'D1', :'D2', :'D3', :'D4')) = 4
               AND (SELECT count(*) FROM challenge WHERE id = :'D5') = 0
               AND (SELECT count(*) FROM need WHERE id = :'N1') = 1
    THEN 'PASA  INV-04a (la Secretaría Técnica sigue leyendo los cuatro enviados y su necesidad; el borrador no)'
    ELSE 'FALLA INV-04a (la lectura de quien revisa la admisibilidad cambió)' END AS resultado;
  SELECT CASE WHEN (SELECT count(*) FROM collaboration_invitation) = 0 AND (SELECT count(*) FROM match_candidate) = 0
    THEN 'PASA  INV-04b (y sigue sin leer invitaciones ni candidatos)'
    ELSE 'FALLA INV-04b (quien revisa la admisibilidad lee invitaciones o candidatos)' END AS resultado;
COMMIT;

-- ---------------------------------------------------------------------------
\echo 'INV-05 — EL LADO QUE DEBE PASAR: la invitada lee su invitación y el desafío al que la invitaron'
BEGIN;
  SELECT pg_temp.soy(:'UNACH', 'invitacion');
  SELECT CASE WHEN (SELECT count(*) FROM challenge
                     WHERE id = :'D1' AND status = 'published' AND title = 'Frio en poscosecha'
                       AND objective = 'Reducir la perdida') = 1
    THEN 'PASA  INV-05a (lee el desafío: título, objetivo y estado)'
    ELSE 'FALLA INV-05a (la invitada no lee el desafío al que fue invitada)' END AS resultado;
  SELECT CASE WHEN (SELECT count(*) FROM collaboration_invitation
                     WHERE id = :'I1' AND status = 'enviada' AND message = 'Nos interesa su camara de frio.'
                       AND capability_id = :'K1') = 1
    THEN 'PASA  INV-05b (lee su invitación, con el mensaje y la capacidad que la motivó)'
    ELSE 'FALLA INV-05b (la invitada no lee su invitación)' END AS resultado;
  SELECT CASE WHEN (SELECT count(*) FROM challenge WHERE organization_id = :'AGRI') = 1
    THEN 'PASA  INV-05c (y de Agrícola lee ESE desafío y ninguno más)'
    ELSE 'FALLA INV-05c (la invitada lee desafíos a los que no la invitaron)' END AS resultado;
COMMIT;

\echo 'INV-06 — …Y NADA MÁS (decisión C): ni candidatos, ni necesidad, ni documentos, ni clasificación, ni bitácora'
BEGIN;
  SELECT pg_temp.soy(:'AGRI', '');
  INSERT INTO challenge_taxonomy (challenge_id, taxonomy_id, organization_id, added_by)
  VALUES (:'D1', :'TAX', :'AGRI', :'RODRIGO');
  INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type, subject_id, performed_by_ai, detail)
  VALUES (:'AGRI', :'RODRIGO', 'CollaborationInvitationSent', 'challenge', :'D1', false, '{}'::jsonb);
  SELECT pg_temp.soy(:'UNACH', 'invitacion');
  SELECT CASE WHEN (SELECT count(*) FROM match_candidate) = 0
    THEN 'PASA  INV-06a (0 candidatos: ni el suyo, con su fundamento y su puntaje, ni los de otros)'
    ELSE 'FALLA INV-06a (la invitada lee candidatos: qué alternativas evaluó la empresa es de la empresa)' END AS resultado;
  SELECT CASE WHEN (SELECT count(*) FROM need WHERE organization_id = :'AGRI') = 0
    THEN 'PASA  INV-06b (0 necesidades: la de origen no se abre por la invitación)'
    ELSE 'FALLA INV-06b (la invitación abre la necesidad de origen)' END AS resultado;
  SELECT CASE WHEN (SELECT count(*) FROM file_asset WHERE organization_id = :'AGRI') = 0
    THEN 'PASA  INV-06c (0 documentos: ni los de la necesidad ni los del desafío)'
    ELSE 'FALLA INV-06c (la invitación abre documentos de la empresa)' END AS resultado;
  SELECT CASE WHEN (SELECT count(*) FROM challenge_taxonomy) = 0
    THEN 'PASA  INV-06d (0 clasificaciones del desafío)'
    ELSE 'FALLA INV-06d (la invitada lee la clasificación del desafío ajeno)' END AS resultado;
  SELECT CASE WHEN (SELECT count(*) FROM audit_event WHERE organization_id = :'AGRI') = 0
    THEN 'PASA  INV-06e (0 eventos de la bitácora de la empresa)'
    ELSE 'FALLA INV-06e (la invitada lee la bitácora de la empresa)' END AS resultado;
  SELECT CASE WHEN (SELECT count(*) FROM challenge WHERE id IN (:'D3', :'D5')) = 0
    THEN 'PASA  INV-06f (ni otro desafío publicado donde su capacidad es candidata SIN invitación, ni el borrador)'
    ELSE 'FALLA INV-06f (ser candidata sin invitación abre el desafío: contra I-10)' END AS resultado;
COMMIT;

-- ---------------------------------------------------------------------------
\echo 'INV-07 — LA NO INVITADA, LA OTRA EMPRESA y quien revisa: cero'
BEGIN;
  -- UBB tiene una capacidad candidata en D1 (C12), en lista corta, y NO fue invitada a D1.
  SELECT pg_temp.soy(:'UBB', 'invitacion');
  SELECT CASE WHEN (SELECT count(*) FROM challenge WHERE id = :'D1') = 0
    THEN 'PASA  INV-07a (candidata en lista corta y sin invitación: no lee el desafío)'
    ELSE 'FALLA INV-07a (una universidad lee el desafío sólo por ser candidata, sin que la invitaran)' END AS resultado;
  SELECT CASE WHEN (SELECT count(*) FROM collaboration_invitation WHERE id = :'I1') = 0
    THEN 'PASA  INV-07b (ni la invitación que recibió OTRA universidad al mismo desafío)'
    ELSE 'FALLA INV-07b (una universidad lee la invitación de otra: a quién más se invitó es de la empresa)' END AS resultado;
  SELECT CASE WHEN (SELECT count(*) FROM challenge WHERE organization_id = :'AGRI') = 1
               AND (SELECT count(*) FROM challenge WHERE id = :'D4') = 1
               AND (SELECT count(*) FROM collaboration_invitation) = 1
    THEN 'PASA  INV-07c (lee SÓLO el desafío al que sí la invitaron, y su invitación)'
    ELSE 'FALLA INV-07c (la lectura de la otra universidad no es exactamente lo que le toca)' END AS resultado;

  SELECT pg_temp.soy(:'ANDES', 'invitacion');
  SELECT CASE WHEN (SELECT count(*) FROM challenge) = 0
               AND (SELECT count(*) FROM collaboration_invitation) = 0
               AND (SELECT count(*) FROM match_candidate) = 0
    THEN 'PASA  INV-07d (otra empresa, declarando el alcance: 0 desafíos, 0 invitaciones, 0 candidatos)'
    ELSE 'FALLA INV-07d (otra empresa lee el proceso de matching de Agrícola)' END AS resultado;

  SELECT pg_temp.soy(:'ST', 'invitacion');
  SELECT CASE WHEN (SELECT count(*) FROM challenge) = 0 AND (SELECT count(*) FROM collaboration_invitation) = 0
    THEN 'PASA  INV-07e (la Secretaría Técnica, con ESTE alcance: 0; lo suyo es el de admisibilidad)'
    ELSE 'FALLA INV-07e (el alcance de invitación le abre algo a quien no fue invitada)' END AS resultado;
COMMIT;

-- ---------------------------------------------------------------------------
\echo '== Agrícola deja una invitación en cada estado que NO es vigente, y dos aceptadas =='
BEGIN;
  SELECT pg_temp.soy(:'AGRI', '');
  INSERT INTO collaboration_invitation (id, organization_id, candidate_id, status, sent_by, sent_at, expires_at, responded_at) VALUES
    -- I5: a UnACh sobre D3, enviada y con el plazo VENCIDO, sin materializar.
    (:'I5',  :'AGRI', :'C31', 'enviada',   :'RODRIGO', now() - interval '20 days', now() - interval '6 days',  NULL),
    -- I6: a UnACh sobre D2, ya EXPIRADA.
    (:'I6',  :'AGRI', :'C21', 'expirada',  :'RODRIGO', now() - interval '40 days', now() - interval '26 days', NULL),
    -- I7: a UBB sobre D2, RECHAZADA (lo anotó quien invita).
    (:'I7',  :'AGRI', :'C25', 'rechazada', :'RODRIGO', now() - interval '3 days',  now() + interval '11 days', now() - interval '1 day'),
    -- I8: a UnACh sobre D4, ACEPTADA hace tiempo: su plazo ya pasó. Es la ÚNICA
    -- invitación de UnACh a D4, para que el caso mida esta fila y no otra.
    (:'I8',  :'AGRI', :'C16', 'aceptada',  :'RODRIGO', now() - interval '30 days', now() - interval '16 days', now() - interval '20 days');
COMMIT;

\echo 'INV-08 — QUÉ CIERRA LA LECTURA (decisión A): vencida, expirada y rechazada no leen; aceptada sí, aunque su plazo pasara'
BEGIN;
  SELECT pg_temp.soy(:'UNACH', 'invitacion');
  SELECT CASE WHEN (SELECT count(*) FROM challenge WHERE id = :'D3') = 0
               AND (SELECT count(*) FROM collaboration_invitation WHERE id = :'I5') = 0
    THEN 'PASA  INV-08a (enviada con el plazo VENCIDO y sin materializar: ni el desafío ni la invitación)'
    ELSE 'FALLA INV-08a (una invitación vencida sigue abriendo el desafío: la vigencia miraba el estado y no el reloj)' END AS resultado;
  SELECT CASE WHEN (SELECT count(*) FROM challenge WHERE id = :'D2') = 0
               AND (SELECT count(*) FROM collaboration_invitation WHERE id = :'I6') = 0
    THEN 'PASA  INV-08b (EXPIRADA: ni el desafío ni la invitación)'
    ELSE 'FALLA INV-08b (una invitación expirada sigue abriendo el desafío)' END AS resultado;
  SELECT CASE WHEN (SELECT count(*) FROM collaboration_invitation WHERE id = :'I8' AND expires_at < now()) = 1
               AND (SELECT count(*) FROM challenge WHERE id = :'D4') = 1
    THEN 'PASA  INV-08c (ACEPTADA con el plazo ya pasado: se sigue leyendo; el plazo era para responder)'
    ELSE 'FALLA INV-08c (una invitación aceptada deja de leer al pasar su plazo)' END AS resultado;
  SELECT pg_temp.soy(:'UBB', 'invitacion');
  SELECT CASE WHEN (SELECT count(*) FROM challenge WHERE id = :'D2') = 0
               AND (SELECT count(*) FROM collaboration_invitation WHERE id = :'I7') = 0
    THEN 'PASA  INV-08d (RECHAZADA: ni el desafío ni la invitación)'
    ELSE 'FALLA INV-08d (una invitación rechazada sigue abriendo el desafío)' END AS resultado;
COMMIT;

-- ---------------------------------------------------------------------------
\echo 'INV-09 — RESPONDER, EL LADO QUE DEBE PASAR: la invitada acepta, y la otra rechaza'
BEGIN;
  SELECT pg_temp.soy(:'UNACH', 'invitacion');
  WITH respuesta AS (
    UPDATE collaboration_invitation
       SET status = 'aceptada', responded_at = now(), response_note = 'Contamos con cupo este semestre.'
     WHERE id = :'I1' RETURNING status, responded_at)
  SELECT CASE WHEN (SELECT count(*) FROM respuesta WHERE status = 'aceptada' AND responded_at = now()) = 1
    THEN 'PASA  INV-09a (la invitada ACEPTA su invitación y recibe la fila)'
    ELSE 'FALLA INV-09a (la invitada no pudo aceptar su invitación)' END AS resultado;
  SELECT CASE WHEN (SELECT count(*) FROM challenge WHERE id = :'D1') = 1
    THEN 'PASA  INV-09b (y sigue leyendo el desafío que aceptó)'
    ELSE 'FALLA INV-09b (aceptar le quitó la lectura del desafío)' END AS resultado;
COMMIT;
BEGIN;
  SELECT pg_temp.soy(:'UBB', 'invitacion');
  WITH respuesta AS (
    UPDATE collaboration_invitation
       SET status = 'rechazada', responded_at = now(), response_note = 'No tenemos capacidad este año.'
     WHERE id = :'I4' RETURNING status)
  SELECT CASE WHEN (SELECT count(*) FROM respuesta WHERE status = 'rechazada') = 1
    THEN 'PASA  INV-09c (la otra invitada RECHAZA la suya y recibe la fila: la rama de un instante)'
    ELSE 'FALLA INV-09c (la invitada no pudo rechazar su invitación)' END AS resultado;
COMMIT;
BEGIN;
  -- Ya confirmada: lo rechazado deja de leerse.
  SELECT pg_temp.soy(:'UBB', 'invitacion');
  SELECT CASE WHEN (SELECT count(*) FROM challenge WHERE id = :'D4') = 0
               AND (SELECT count(*) FROM collaboration_invitation WHERE id = :'I4') = 0
    THEN 'PASA  INV-09d (tras rechazar deja de leer el desafío y la invitación)'
    ELSE 'FALLA INV-09d (la invitada sigue leyendo el desafío que rechazó)' END AS resultado;
  -- Y la empresa ve las dos respuestas, con su nota y su hora.
  SELECT pg_temp.soy(:'AGRI', '');
  SELECT CASE WHEN (SELECT count(*) FROM collaboration_invitation
                     WHERE (id = :'I1' AND status = 'aceptada'  AND response_note = 'Contamos con cupo este semestre.')
                        OR (id = :'I4' AND status = 'rechazada' AND response_note = 'No tenemos capacidad este año.')) = 2
    THEN 'PASA  INV-09e (la empresa que invita lee las dos respuestas, con su nota)'
    ELSE 'FALLA INV-09e (la empresa no ve la respuesta de la invitada)' END AS resultado;
COMMIT;

-- ---------------------------------------------------------------------------
\echo '== Agrícola invita a UnACh a D3 y a D4, y a UBB a D1, para los ataques de respuesta =='
BEGIN;
  SELECT pg_temp.soy(:'AGRI', '');
  -- I9: a UnACh sobre D3 (la vencida I5 no bloquea reinvitar: RF-010).
  INSERT INTO collaboration_invitation (id, organization_id, candidate_id, message, sent_by, expires_at)
  VALUES (:'I9', :'AGRI', :'C31', 'Mensaje original', :'RODRIGO', now() + interval '14 days');
  -- I10: a UBB sobre D1, por fin.
  INSERT INTO collaboration_invitation (id, organization_id, candidate_id, sent_by, expires_at)
  VALUES (:'I10', :'AGRI', :'C12', :'RODRIGO', now() + interval '14 days');
  -- I11: a UBB sobre D2, que se va a cerrar.
  INSERT INTO collaboration_invitation (id, organization_id, candidate_id, sent_by, expires_at)
  VALUES (:'I11', :'AGRI', :'C25', :'RODRIGO', now() + interval '14 days');
COMMIT;

\echo 'INV-10 — reinvitar tras una vencida vuelve a abrir la lectura (RF-010)'
BEGIN;
  SELECT pg_temp.soy(:'UNACH', 'invitacion');
  SELECT CASE WHEN (SELECT count(*) FROM challenge WHERE id = :'D3') = 1
               AND (SELECT count(*) FROM collaboration_invitation WHERE challenge_id = :'D3') = 1
    THEN 'PASA  INV-10a (con la invitación nueva lee el desafío; de las dos, sólo ve la vigente)'
    ELSE 'FALLA INV-10a (reinvitar no vuelve a abrir la lectura, o se lee también la vencida)' END AS resultado;
COMMIT;

\echo 'INV-11 — RESPONDER, LO QUE NO SE PUEDE: sin alcance, la de otra, la vencida, y dos veces'
BEGIN;
  SELECT pg_temp.soy(:'UNACH', '');
  SELECT CASE pg_temp.intento(format('UPDATE collaboration_invitation SET status = ''aceptada'', responded_at = now() WHERE id = %L', :'I9'))
    WHEN 'cero' THEN 'PASA  INV-11a (sin declarar el alcance no se responde: 0 filas)'
    ELSE 'FALLA INV-11a (se respondió una invitación sin declarar el alcance)' END AS resultado;
  SELECT pg_temp.soy(:'UNACH', 'admisibilidad');
  SELECT CASE pg_temp.intento(format('UPDATE collaboration_invitation SET status = ''aceptada'', responded_at = now() WHERE id = %L', :'I9'))
    WHEN 'cero' THEN 'PASA  INV-11b (ni con el alcance de admisibilidad)'
    ELSE 'FALLA INV-11b (el alcance de admisibilidad deja responder invitaciones)' END AS resultado;
  SELECT pg_temp.soy(:'UNACH', 'invitacion');
  SELECT CASE pg_temp.intento(format('UPDATE collaboration_invitation SET status = ''aceptada'', responded_at = now() WHERE id = %L', :'I10'))
    WHEN 'cero' THEN 'PASA  INV-11c (una universidad no responde la invitación de OTRA: 0 filas)'
    ELSE 'FALLA INV-11c (una organización respondió la invitación de otra)' END AS resultado;
  SELECT CASE pg_temp.intento(format('UPDATE collaboration_invitation SET status = ''aceptada'', responded_at = now() WHERE id = %L', :'I5'))
    WHEN 'cero' THEN 'PASA  INV-11d (la vencida no se responde: 0 filas)'
    ELSE 'FALLA INV-11d (se aceptó una invitación con el plazo vencido)' END AS resultado;
  SELECT CASE pg_temp.intento(format('UPDATE collaboration_invitation SET status = ''rechazada'', responded_at = now() WHERE id = %L', :'I1'))
    WHEN 'cero' THEN 'PASA  INV-11e (la ya aceptada no se vuelve a responder: 0 filas)'
    ELSE 'FALLA INV-11e (la invitada cambió una respuesta ya dada)' END AS resultado;
  SELECT pg_temp.soy(:'ANDES', 'invitacion');
  SELECT CASE pg_temp.intento(format('UPDATE collaboration_invitation SET status = ''aceptada'', responded_at = now() WHERE id = %L', :'I9'))
    WHEN 'cero' THEN 'PASA  INV-11f (otra empresa no responde nada: 0 filas)'
    ELSE 'FALLA INV-11f (otra empresa respondió una invitación ajena)' END AS resultado;
COMMIT;

\echo 'INV-12 — RESPONDER NO ES MODIFICAR: la invitada sólo mueve el estado, la hora y su nota'
BEGIN;
  SELECT pg_temp.soy(:'UNACH', 'invitacion');
  SELECT CASE pg_temp.intento(format('UPDATE collaboration_invitation SET status = ''expirada'' WHERE id = %L', :'I9'))
    WHEN 'rechazado' THEN 'PASA  INV-12a (no la pasa a expirada: sólo acepta o rechaza)'
    ELSE 'FALLA INV-12a (la invitada marcó su invitación como expirada)' END AS resultado;
  SELECT CASE pg_temp.intento(format('UPDATE collaboration_invitation SET message = ''Mensaje reescrito'' WHERE id = %L', :'I9'))
    WHEN 'rechazado' THEN 'PASA  INV-12b (no la edita sin responder)'
    ELSE 'FALLA INV-12b (la invitada editó una invitación que sigue pendiente)' END AS resultado;
  SELECT CASE pg_temp.intento(format('UPDATE collaboration_invitation SET status = ''aceptada'', responded_at = now(), message = ''Mensaje reescrito'' WHERE id = %L', :'I9'))
    WHEN 'rechazado' THEN 'PASA  INV-12c (no reescribe el mensaje de quien invitó al responder)'
    ELSE 'FALLA INV-12c (la invitada reescribió el mensaje de la invitación)' END AS resultado;
  SELECT CASE pg_temp.intento(format('UPDATE collaboration_invitation SET status = ''aceptada'', responded_at = now(), expires_at = now() + interval ''10 years'' WHERE id = %L', :'I9'))
    WHEN 'rechazado' THEN 'PASA  INV-12d (no se alarga el plazo)'
    ELSE 'FALLA INV-12d (la invitada alargó el plazo de su invitación)' END AS resultado;
  SELECT CASE pg_temp.intento(format('UPDATE collaboration_invitation SET status = ''aceptada'', responded_at = now(), sent_by = %L WHERE id = %L', :'MARIA', :'I9'))
    WHEN 'rechazado' THEN 'PASA  INV-12e (no cambia quién la envió)'
    ELSE 'FALLA INV-12e (la invitada cambió el remitente de la invitación)' END AS resultado;
  SELECT CASE pg_temp.intento(format('UPDATE collaboration_invitation SET status = ''aceptada'', responded_at = now(), organization_id = %L WHERE id = %L', :'UNACH', :'I9'))
    WHEN 'rechazado' THEN 'PASA  INV-12f (no se queda con la invitación: sigue siendo de quien invitó)'
    ELSE 'FALLA INV-12f (la invitada movió la invitación a su propia organización)' END AS resultado;
  SELECT CASE pg_temp.intento(format('UPDATE collaboration_invitation SET status = ''aceptada'', responded_at = now(), invited_organization_id = %L WHERE id = %L', :'UBB', :'I9'))
    WHEN 'rechazado' THEN 'PASA  INV-12g (no se la pasa a otra organización)'
    ELSE 'FALLA INV-12g (la invitada cambió a quién se invitó)' END AS resultado;
  SELECT CASE pg_temp.intento(format('UPDATE collaboration_invitation SET status = ''aceptada'', responded_at = now() - interval ''1 day'' WHERE id = %L', :'I9'))
    WHEN 'rechazado' THEN 'PASA  INV-12h (no fecha la respuesta en otro momento)'
    ELSE 'FALLA INV-12h (la invitada fechó su respuesta en el pasado)' END AS resultado;
  SELECT CASE pg_temp.intento(format('UPDATE collaboration_invitation SET status = ''aceptada'' WHERE id = %L', :'I9'))
    WHEN 'rechazado' THEN 'PASA  INV-12i (no responde sin hora)'
    ELSE 'FALLA INV-12i (la invitada respondió sin dejar la hora)' END AS resultado;
  -- Y después de todos los ataques, la invitación sigue intacta.
  SELECT CASE WHEN (SELECT count(*) FROM collaboration_invitation
                     WHERE id = :'I9' AND status = 'enviada' AND message = 'Mensaje original'
                       AND responded_at IS NULL AND organization_id = :'AGRI') = 1
    THEN 'PASA  INV-12j (tras los nueve intentos la invitación sigue como la envió la empresa)'
    ELSE 'FALLA INV-12j (algún intento dejó huella en la invitación)' END AS resultado;
COMMIT;

-- ---------------------------------------------------------------------------
\echo 'INV-13 — NINGUNA ESCRITURA sobre lo ajeno: la invitada, con el alcance declarado y la invitación vigente'
BEGIN;
  SELECT pg_temp.soy(:'UNACH', 'invitacion');
  SELECT CASE pg_temp.intento(format('UPDATE challenge SET title = ''Reescrito por la invitada'' WHERE id = %L', :'D1'))
    WHEN 'cero' THEN 'PASA  INV-13a (no edita el desafío: 0 filas)'
    ELSE 'FALLA INV-13a (la invitada editó el desafío ajeno)' END AS resultado;
  SELECT CASE pg_temp.intento(format('UPDATE challenge SET status = ''closed'', closed_at = now(), closed_by = %L, closure_reason = ''Lo cierra la invitada.'' WHERE id = %L', :'MARIA', :'D1'))
    WHEN 'cero' THEN 'PASA  INV-13b (no lo cierra: 0 filas)'
    ELSE 'FALLA INV-13b (la invitada cerró el desafío ajeno)' END AS resultado;
  SELECT CASE pg_temp.intento(format('UPDATE challenge SET priority = ''alta'' WHERE id = %L', :'D1'))
    WHEN 'cero' THEN 'PASA  INV-13c (no lo prioriza: 0 filas)'
    ELSE 'FALLA INV-13c (la invitada priorizó el desafío ajeno)' END AS resultado;
  SELECT CASE pg_temp.intento(format('DELETE FROM challenge WHERE id = %L', :'D1'))
    WHEN 'cero' THEN 'PASA  INV-13d (no lo borra: 0 filas)'
    ELSE 'FALLA INV-13d (la invitada borró el desafío ajeno)' END AS resultado;
  SELECT CASE pg_temp.intento(format('INSERT INTO challenge (organization_id, created_by, title) VALUES (%L, %L, ''A nombre de Agricola'')', :'AGRI', :'MARIA'))
    WHEN 'rechazado' THEN 'PASA  INV-13e (no crea desafíos a nombre de la empresa)'
    ELSE 'FALLA INV-13e (la invitada creó un desafío a nombre de la empresa)' END AS resultado;
  SELECT CASE pg_temp.intento(format('INSERT INTO collaboration_invitation (organization_id, candidate_id, sent_by, expires_at) VALUES (%L, %L, %L, now() + interval ''14 days'')', :'AGRI', :'C11', :'MARIA'))
    WHEN 'rechazado' THEN 'PASA  INV-13f (no se invita a sí misma a nombre de la empresa)'
    ELSE 'FALLA INV-13f (la invitada creó una invitación a nombre de la empresa)' END AS resultado;
  SELECT CASE pg_temp.intento(format('DELETE FROM collaboration_invitation WHERE id = %L', :'I9'))
    WHEN 'rechazado' THEN 'PASA  INV-13g (no borra invitaciones: el rol no tiene ese privilegio)'
    ELSE 'FALLA INV-13g (la invitada borró una invitación)' END AS resultado;
  SELECT CASE pg_temp.intento(format('UPDATE match_candidate SET rationale = ''Reescrito por la invitada.'' WHERE id = %L', :'C11'))
    WHEN 'cero' THEN 'PASA  INV-13h (no toca el candidato: 0 filas)'
    ELSE 'FALLA INV-13h (la invitada reescribió el fundamento del candidato)' END AS resultado;
  SELECT CASE pg_temp.intento(format('INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type, subject_id, performed_by_ai, detail) VALUES (%L, %L, ''CollaborationInvitationAnswered'', ''challenge'', %L, false, ''{}''::jsonb)', :'AGRI', :'MARIA', :'D1'))
    WHEN 'rechazado' THEN 'PASA  INV-13i (no escribe en la bitácora de la empresa)'
    ELSE 'FALLA INV-13i (la invitada escribió un evento en la bitácora de la empresa)' END AS resultado;
  SELECT CASE pg_temp.intento(format('UPDATE need SET title = ''Reescrita'' WHERE id = %L', :'N1'))
    WHEN 'cero' THEN 'PASA  INV-13j (no toca la necesidad de origen: 0 filas)'
    ELSE 'FALLA INV-13j (la invitada editó la necesidad de origen)' END AS resultado;
  SELECT CASE pg_temp.intento(format('INSERT INTO challenge_taxonomy (challenge_id, taxonomy_id, organization_id, added_by) VALUES (%L, %L, %L, %L)', :'D3', :'TAX', :'UNACH', :'MARIA'))
    WHEN 'rechazado' THEN 'PASA  INV-13k (no clasifica el desafío ajeno)'
    ELSE 'FALLA INV-13k (la invitada clasificó el desafío ajeno)' END AS resultado;
COMMIT;
BEGIN;
  SELECT pg_temp.soy(:'AGRI', '');
  SELECT CASE WHEN (SELECT count(*) FROM challenge WHERE id = :'D1' AND title = 'Frio en poscosecha'
                       AND status = 'published' AND priority IS NULL) = 1
               AND (SELECT count(*) FROM match_candidate WHERE id = :'C11' AND rationale = 'Tienen camara de frio experimental.') = 1
               AND (SELECT count(*) FROM audit_event WHERE subject_id = :'D1') = 1
    THEN 'PASA  INV-13l (y la empresa encuentra su desafío, su candidato y su bitácora como los dejó)'
    ELSE 'FALLA INV-13l (algún intento de la invitada dejó huella en lo de la empresa)' END AS resultado;
COMMIT;

-- ---------------------------------------------------------------------------
\echo '== Agrícola CIERRA D2, que tenía una invitación pendiente a UBB (I11) =='
BEGIN;
  SELECT pg_temp.soy(:'AGRI', '');
  UPDATE challenge SET status = 'closed', closed_at = now(), closed_by = :'RODRIGO',
         closure_reason = 'Resuelto con un proveedor local.', updated_at = now()
   WHERE id = :'D2';
  -- Y cierra también D1, donde UnACh ya aceptó.
  UPDATE challenge SET status = 'closed', closed_at = now(), closed_by = :'RODRIGO',
         closure_reason = 'Ya encontramos con quien trabajar.', updated_at = now()
   WHERE id = :'D1';
COMMIT;

\echo 'INV-14 — EL DESAFÍO CERRADO (decisión B): cerrar corta la lectura, también a quien aceptó'
BEGIN;
  SELECT pg_temp.soy(:'UNACH', 'invitacion');
  SELECT CASE WHEN (SELECT count(*) FROM challenge WHERE id = :'D1') = 0
    THEN 'PASA  INV-14a (quien aceptó deja de leer el desafío cuando su dueña lo cierra)'
    ELSE 'FALLA INV-14a (la invitada sigue leyendo un desafío cerrado, con su motivo de cierre)' END AS resultado;
  SELECT pg_temp.soy(:'UBB', 'invitacion');
  SELECT CASE WHEN (SELECT count(*) FROM challenge WHERE id = :'D2') = 0
    THEN 'PASA  INV-14b (la invitada con respuesta pendiente tampoco lo lee)'
    ELSE 'FALLA INV-14b (una invitación pendiente abre un desafío cerrado)' END AS resultado;
  SELECT CASE pg_temp.intento(format('UPDATE collaboration_invitation SET status = ''aceptada'', responded_at = now() WHERE id = %L', :'I11'))
    WHEN 'rechazado' THEN 'PASA  INV-14c (y no acepta una invitación a un desafío que ya se cerró)'
    ELSE 'FALLA INV-14c (se aceptó una invitación a un desafío cerrado)' END AS resultado;
  -- D1 cerrado no cuenta, D4 lo rechazó: de Agrícola no le queda ninguno legible.
  SELECT CASE WHEN (SELECT count(*) FROM challenge WHERE organization_id = :'AGRI') = 0
    THEN 'PASA  INV-14d (de la empresa ya no lee ningún desafío)'
    ELSE 'FALLA INV-14d (tras cerrar y rechazar, la universidad sigue leyendo desafíos de la empresa)' END AS resultado;
COMMIT;

-- ---------------------------------------------------------------------------
\echo 'INV-15 — LA DUEÑA NO PIERDE NADA, y sus dos caminos de siempre siguen: caducar y anotar la respuesta'
BEGIN;
  SELECT pg_temp.soy(:'AGRI', '');
  SELECT CASE WHEN (SELECT count(*) FROM challenge WHERE organization_id = :'AGRI') = 5
               AND (SELECT count(*) FROM match_candidate) = 8
               AND (SELECT count(*) FROM collaboration_invitation) = 9
    THEN 'PASA  INV-15a (lee sus 5 desafíos, sus 8 candidatos y sus 9 invitaciones, vigentes o no)'
    ELSE 'FALLA INV-15a (la empresa dejó de leer algo suyo)' END AS resultado;
  WITH caducadas AS (
    UPDATE collaboration_invitation SET status = 'expirada'
     WHERE status = 'enviada' AND expires_at < now() RETURNING id)
  SELECT CASE WHEN (SELECT count(*) FROM caducadas WHERE id = :'I5') = 1 AND (SELECT count(*) FROM caducadas) = 1
    THEN 'PASA  INV-15b (materializa la vencida, como hace el API al abrir la pantalla)'
    ELSE 'FALLA INV-15b (la empresa no pudo caducar su invitación vencida, o caducó otras)' END AS resultado;
  WITH anotada AS (
    UPDATE collaboration_invitation SET status = 'rechazada', responded_at = now(), response_note = 'Lo dijeron por telefono.'
     WHERE id = :'I9' RETURNING status)
  SELECT CASE WHEN (SELECT count(*) FROM anotada WHERE status = 'rechazada') = 1
    THEN 'PASA  INV-15c (y sigue pudiendo anotar ella la respuesta, como antes de la 0089)'
    ELSE 'FALLA INV-15c (la empresa ya no puede anotar la respuesta de una invitación suya)' END AS resultado;
COMMIT;

-- ---------------------------------------------------------------------------
\echo 'INV-16 — el alcance y el inquilino se leen EN CADA SENTENCIA: STABLE no se queda con el valor anterior'
BEGIN;
  SELECT pg_temp.soy(:'UNACH', 'invitacion');
  SELECT set_config('vt.inv16a', (SELECT count(*)::text FROM collaboration_invitation), true);
  SELECT pg_temp.soy(:'UNACH', '');
  SELECT set_config('vt.inv16b', (SELECT count(*)::text FROM collaboration_invitation), true);
  SELECT pg_temp.soy(:'UBB', 'invitacion');
  SELECT set_config('vt.inv16c', (SELECT coalesce(string_agg(id::text, ',' ORDER BY id), 'ninguna') FROM collaboration_invitation), true);
  SELECT pg_temp.soy(:'UNACH', 'invitacion');
  SELECT set_config('vt.inv16d', (SELECT coalesce(string_agg(id::text, ',' ORDER BY id), 'ninguna') FROM collaboration_invitation), true);
  SELECT CASE WHEN current_setting('vt.inv16a')::int >= 1
               AND current_setting('vt.inv16b')::int = 0
               AND current_setting('vt.inv16c') IS DISTINCT FROM current_setting('vt.inv16d')
               AND current_setting('vt.inv16c') NOT LIKE '%' || :'I1' || '%'
               AND current_setting('vt.inv16d') LIKE '%' || :'I1' || '%'
    THEN 'PASA  INV-16a (en UNA transacción: con alcance lee, sin él no, y cada inquilino lee lo suyo)'
    ELSE 'FALLA INV-16a (la respuesta no sigue al alcance o al inquilino dentro de la transacción)' END AS resultado;
COMMIT;

-- ---------------------------------------------------------------------------
\echo 'INV-17 — una organización que se invita a sí misma sigue por el camino de siempre'
BEGIN;
  SELECT pg_temp.soy(:'UBB', '');
  INSERT INTO challenge (id, organization_id, created_by, title, objective, scope)
  VALUES (:'DU', :'UBB', :'CARLA', 'Desafio de la propia universidad', 'Objetivo escrito', 'Alcance escrito');
  UPDATE challenge SET status = 'submitted', updated_at = now() WHERE id = :'DU';
COMMIT;
BEGIN;
  SELECT pg_temp.soy(:'ST', 'admisibilidad');
  SELECT set_config('vt.identity_id', :'MARIA', true);
  UPDATE challenge SET status = 'admissible', reviewed_by = :'MARIA', reviewed_at = now(), updated_at = now() WHERE id = :'DU';
COMMIT;
BEGIN;
  SELECT pg_temp.soy(:'UBB', '');
  UPDATE challenge SET status = 'published', visibility = 'ecosystem', sent_to_matching_at = now(), updated_at = now() WHERE id = :'DU';
  INSERT INTO match_candidate (id, organization_id, challenge_id, capability_id, origin, rationale, status, shortlisted_by, shortlisted_at, created_by)
  VALUES (:'CU', :'UBB', :'DU', :'K2', 'manual', 'Nuestro propio centro sirve para esto.', 'en_shortlist', :'CARLA', now(), :'CARLA');
  INSERT INTO collaboration_invitation (id, organization_id, candidate_id, sent_by, expires_at)
  VALUES (:'IU', :'UBB', :'CU', :'CARLA', now() + interval '14 days');
  WITH respuesta AS (
    UPDATE collaboration_invitation SET status = 'aceptada', responded_at = now() WHERE id = :'IU'
    RETURNING status, invited_organization_id, organization_id)
  SELECT CASE WHEN (SELECT count(*) FROM respuesta WHERE status = 'aceptada' AND invited_organization_id = organization_id) = 1
    THEN 'PASA  INV-17a (invitada y dueña son la misma: responde sin declarar ningún alcance)'
    ELSE 'FALLA INV-17a (una organización no pudo responder la invitación que se hizo a sí misma)' END AS resultado;
  -- Y eso no le abre nada a nadie más.
  SELECT pg_temp.soy(:'UNACH', 'invitacion');
  SELECT CASE WHEN (SELECT count(*) FROM challenge WHERE id = :'DU') = 0
    THEN 'PASA  INV-17b (y a otra universidad no le abre el desafío)'
    ELSE 'FALLA INV-17b (la invitación propia de UBB le abrió el desafío a UnACh)' END AS resultado;
COMMIT;

-- ---------------------------------------------------------------------------
-- C-2 del CONTRA (#343, 13-10-2026). Hasta entonces el disparador de la 0089
-- dejaba pasar TODO lo que escribiera la organización que invita, y el API
-- actualizaba la invitación filtrando sólo por su id: entre que quien invita
-- leía «enviada» y escribía, la invitada podía haber respondido, y su respuesta
-- —el estado, la hora y la nota— quedaba pisada. Aquí se ataca la base, que es
-- la barrera que sigue en pie si el servicio se equivoca.
\echo 'INV-18 — UNA RESPUESTA YA DADA NO SE REESCRIBE (C-2): tampoco quien invita, ni de expirada a aceptada'
BEGIN;
  SELECT pg_temp.soy(:'AGRI', '');
  -- I4 la RECHAZÓ la invitada con su nota (INV-09c). Quien invita «registra que aceptó».
  SELECT CASE pg_temp.intento(format('UPDATE collaboration_invitation SET status = ''aceptada'', responded_at = now(), response_note = ''La empresa anota que aceptaron.'' WHERE id = %L', :'I4'))
    WHEN 'rechazado' THEN 'PASA  INV-18a (quien invita no convierte en aceptada la invitación que la invitada rechazó)'
    ELSE 'FALLA INV-18a (quien invita reescribió como aceptada una invitación que la invitada había rechazado)' END AS resultado;
  -- I1 la ACEPTÓ la invitada con su nota (INV-09a). Quien invita la anota rechazada.
  SELECT CASE pg_temp.intento(format('UPDATE collaboration_invitation SET status = ''rechazada'', responded_at = now(), response_note = ''La empresa anota que rechazaron.'' WHERE id = %L', :'I1'))
    WHEN 'rechazado' THEN 'PASA  INV-18b (ni en rechazada la que la invitada aceptó)'
    ELSE 'FALLA INV-18b (quien invita reescribió como rechazada una invitación que la invitada había aceptado)' END AS resultado;
  -- Sin mover el estado: la nota y la hora son parte de la respuesta.
  SELECT CASE pg_temp.intento(format('UPDATE collaboration_invitation SET response_note = ''Nota reescrita por quien invita.'' WHERE id = %L', :'I4'))
    WHEN 'rechazado' THEN 'PASA  INV-18c (ni le cambia la nota a una respuesta ya dada)'
    ELSE 'FALLA INV-18c (quien invita reescribió la nota con que la invitada respondió)' END AS resultado;
  SELECT CASE pg_temp.intento(format('UPDATE collaboration_invitation SET responded_at = now() - interval ''30 days'' WHERE id = %L', :'I1'))
    WHEN 'rechazado' THEN 'PASA  INV-18d (ni la hora en que se dio)'
    ELSE 'FALLA INV-18d (quien invita cambió la hora de una respuesta ya dada)' END AS resultado;
  -- I5 venció y quedó expirada (INV-15b): no la respondió nadie, y ya no se responde.
  SELECT CASE pg_temp.intento(format('UPDATE collaboration_invitation SET status = ''aceptada'', responded_at = now() WHERE id = %L', :'I5'))
    WHEN 'rechazado' THEN 'PASA  INV-18e (una expirada no pasa a aceptada: sólo se responde la que está enviada)'
    ELSE 'FALLA INV-18e (quien invita anotó como aceptada una invitación ya expirada)' END AS resultado;
  -- Y después de los cinco intentos, las tres filas siguen como estaban.
  SELECT CASE WHEN (SELECT count(*) FROM collaboration_invitation
                     WHERE (id = :'I4' AND status = 'rechazada' AND response_note = 'No tenemos capacidad este año.')
                        OR (id = :'I1' AND status = 'aceptada'  AND response_note = 'Contamos con cupo este semestre.'
                            AND responded_at > now() - interval '1 day')
                        OR (id = :'I5' AND status = 'expirada'  AND responded_at IS NULL)) = 3
    THEN 'PASA  INV-18f (las dos respuestas siguen como las dio la invitada, con su nota y su hora, y la expirada sigue expirada)'
    ELSE 'FALLA INV-18f (algún intento de quien invita dejó huella en una respuesta ya dada)' END AS resultado;
COMMIT;

-- ---------------------------------------------------------------------------
-- N-1 (#343, 13-10-2026). LÍMITE CONOCIDO DE LA REGLA DE ARRIBA: SE FIJA, NO SE
-- DECIDE. La regla de C-2 dice «una invitación sólo queda aceptada o rechazada
-- si estaba enviada». No dice nada de SALIR de una respuesta: por SQL, la
-- organización dueña de la invitación la devuelve de `rechazada` a `enviada` y
-- luego la anota `aceptada`. Son dos sentencias, y cada una cumple la regla.
--
--   · Por el API no se alcanza: ninguna ruta devuelve una invitación a
--     `enviada`, y la de anotar exige que SIGA enviada en la misma sentencia.
--   · Cerrarlo es prohibir que una invitación respondida cambie de estado, y
--     eso decide por el dueño si una invitación ACEPTADA se puede retirar
--     (C-7). Espera esa decisión.
--   · Dos fixtures de `apps/api/src/matching-http.test.ts` usan hoy esa salida
--     para simular un vencimiento.
--
-- OJO CON EL COMENTARIO DE LA TABLA. El `COMMENT ON TABLE
-- collaboration_invitation` de la 0089 dice que el disparador impide «que nadie
-- —tampoco la organización que invita— reescriba una respuesta ya dada». Con
-- este límite eso tiene MÁS alcance del que la base impone: lo exacto es lo que
-- dice el comentario de la FUNCIÓN del disparador y la cabecera de la migración
-- («lo que esa regla no impide»). No se corrige aquí porque vive en la 0089
-- sellada (sello cac63f31): va en la migración que traiga la decisión de C-7.
--
-- Este caso NO afirma que esté bien. Afirma que HOY es así, para que cambiarlo
-- sea un acto deliberado: quien lo cierre verá este veredicto en FALLA y tendrá
-- que actualizarlo junto con aquel comentario. Va en una transacción que se
-- deshace: no deja nada para los casos que siguen.
\echo 'INV-18g — LÍMITE CONOCIDO (N-1), espera la decisión de C-7: por SQL la dueña reabre una respondida y la responde otra vez'
BEGIN;
  SELECT pg_temp.soy(:'AGRI', '');
  SELECT set_config('vt.inv18g_reabrir', pg_temp.intento_con_motivo(format(
           'UPDATE collaboration_invitation SET status = ''enviada'', responded_at = NULL, response_note = NULL WHERE id = %L', :'I4')), true)
         AS "paso 1: de rechazada a enviada";
  SELECT set_config('vt.inv18g_responder', pg_temp.intento_con_motivo(format(
           'UPDATE collaboration_invitation SET status = ''aceptada'', responded_at = now(), response_note = ''La empresa anota que aceptaron.'' WHERE id = %L', :'I4')), true)
         AS "paso 2: de enviada a aceptada";
  SELECT CASE WHEN current_setting('vt.inv18g_reabrir') = 'aceptado'
               AND current_setting('vt.inv18g_responder') = 'aceptado'
               AND (SELECT count(*) FROM collaboration_invitation
                     WHERE id = :'I4' AND status = 'aceptada'
                       AND response_note = 'La empresa anota que aceptaron.') = 1
    THEN 'PASA  INV-18g (LÍMITE CONOCIDO, no una regla: en dos sentencias, por SQL, quien invita deja en aceptada la invitación que la invitada rechazó, y su nota desaparece. Por el API no se alcanza. Espera la decisión sobre retirar una invitación aceptada, C-7)'
    ELSE 'FALLA INV-18g (el límite conocido de N-1 ya no se comporta así [paso 1: ' || current_setting('vt.inv18g_reabrir') || ' · paso 2: ' || current_setting('vt.inv18g_responder') || ']: alguien lo cerró o lo cambió. Actualiza este caso, y el COMMENT ON TABLE de collaboration_invitation, con lo decidido en C-7)' END AS resultado;
ROLLBACK;
BEGIN;
  -- Deshecho: la respuesta de la invitada sigue donde estaba para lo que viene.
  SELECT pg_temp.soy(:'AGRI', '');
  SELECT CASE WHEN (SELECT count(*) FROM collaboration_invitation
                     WHERE id = :'I4' AND status = 'rechazada'
                       AND response_note = 'No tenemos capacidad este año.') = 1
    THEN 'PASA  INV-18h (el caso anterior se deshizo: la invitación sigue rechazada, con la nota de la invitada)'
    ELSE 'FALLA INV-18h (el caso que documenta el límite dejó la invitación cambiada para los casos siguientes)' END AS resultado;
COMMIT;

-- ---------------------------------------------------------------------------
-- C-4 del CONTRA (#343, 13-10-2026). `match_candidate.challenge_id` es una clave
-- foránea LLANA a `challenge (id)` (0014) y la integridad referencial no pasa
-- por RLS: una organización puede colgar un candidato SUYO del desafío publicado
-- de otra sin poder leerlo. Hasta la 0089 eso no abría nada. Con ella, la
-- invitación copia el desafío de su candidato y la política de `challenge` lo
-- abre a quien esa invitación nombre: sin más control, una tercera organización
-- le abriría el desafío de Agrícola a quien quisiera.
\echo 'INV-19 — EL CANDIDATO CRUZADO (C-4): otra empresa no abre el desafío de Agrícola a un tercero, ni a sí misma'
BEGIN;
  -- Partida: D3 sigue publicado, K5 (de UBB) no es candidata ahí, Agrícola nunca
  -- invitó a UBB a D3 y UBB no lo lee. Se mira D3 y sólo D3: el caso no depende
  -- de cómo hayan quedado las demás invitaciones de la suite.
  SELECT pg_temp.soy(:'UBB', 'invitacion');
  SELECT CASE WHEN (SELECT count(*) FROM challenge WHERE id = :'D3') = 0
               AND (SELECT count(*) FROM collaboration_invitation WHERE challenge_id = :'D3') = 0
    THEN 'PASA  INV-19a (partida: UBB, con el alcance declarado, no lee D3 ni tiene invitación a él)'
    ELSE 'FALLA INV-19a (la partida del caso no es la que se describe: UBB ya lee D3)' END AS resultado;

  -- Andes cuelga un candidato suyo, en lista corta, del desafío D3 de Agrícola
  -- con la capacidad compartida de UBB, e intenta invitar sobre él.
  SELECT pg_temp.soy(:'ANDES', '');
  SELECT set_config('vt.inv19_cx', pg_temp.intento_con_motivo(format(
           'INSERT INTO match_candidate (id, organization_id, challenge_id, capability_id, origin, rationale, status, shortlisted_by, shortlisted_at, created_by) VALUES (%L, %L, %L, %L, ''manual'', ''Candidato de Andes sobre un desafío ajeno.'', ''en_shortlist'', %L, now(), %L)',
           :'CX', :'ANDES', :'D3', :'K5', :'MARIA', :'MARIA')), true) AS "el candidato cruzado";
  -- T-1 (13-10-2026). LA PREMISA, CON VEREDICTO. Hasta ese día el resultado de
  -- la sentencia de arriba «no era veredicto», y `intento` llamaba 'rechazado'
  -- a cualquier error de la de abajo: si el candidato no entraba —por lo que
  -- fuese—, la invitación «no entraba» tampoco, porque no había candidato que
  -- leer, y INV-19b a INV-19d salían en verde SIN que la clave compuesta de la
  -- invitación hubiera rechazado nada. Medido: con esa clave vuelta a llana y
  -- el candidato cruzado impedido por otra vía, la suite daba 89 PASA.
  SELECT CASE WHEN (SELECT count(*) FROM match_candidate
                     WHERE id = :'CX' AND organization_id = :'ANDES' AND challenge_id = :'D3'
                       AND capability_id = :'K5' AND invitable) = 1
    THEN 'PASA  INV-19h (premisa: el candidato cruzado EXISTE — de Andes, en lista corta, sobre el desafío de Agrícola y con la capacidad de UBB)'
    ELSE 'FALLA INV-19h (el candidato cruzado no entró [' || current_setting('vt.inv19_cx') || ']: lo que sigue ya no mediría la clave compuesta de la invitación. Si la base impide ahora el candidato cruzado, este caso hay que reescribirlo)' END AS resultado;
  SELECT set_config('vt.inv19_ix', pg_temp.intento_con_motivo(format(
           'INSERT INTO collaboration_invitation (id, organization_id, candidate_id, sent_by, expires_at) VALUES (%L, %L, %L, %L, now() + interval ''14 days'')',
           :'IX', :'ANDES', :'CX', :'MARIA')), true) AS "la invitación cruzada";
  -- Y el rechazo tiene que ser POR la clave compuesta: SQLSTATE 23503 (clave
  -- foránea) y su nombre. Otro error —un candidato que no se lee es 23514— no
  -- acredita nada.
  SELECT CASE current_setting('vt.inv19_ix')
    WHEN 'rechazado 23503 collaboration_invitation_desafio_fkey'
      THEN 'PASA  INV-19b (Andes no invita sobre el desafío de Agrícola: la invitación la rechaza la clave compuesta, 23503)'
    WHEN 'aceptado'
      THEN 'FALLA INV-19b (Andes envió una invitación a UBB sobre el desafío de Agrícola)'
    ELSE 'FALLA INV-19b (la invitación cruzada no entró, pero NO por la clave compuesta [' || current_setting('vt.inv19_ix') || ']: el caso no mide lo que dice)' END AS resultado;

  -- Lo que importa: qué lee UBB después.
  SELECT pg_temp.soy(:'UBB', 'invitacion');
  SELECT CASE WHEN (SELECT count(*) FROM challenge WHERE id = :'D3') = 0
    THEN 'PASA  INV-19c (UBB sigue sin leer el desafío de Agrícola: sólo lo abre una invitación de su dueña)'
    ELSE 'FALLA INV-19c (la invitación de Andes le abrió a UBB el desafío de Agrícola, que nunca la invitó)' END AS resultado;
  SELECT CASE WHEN (SELECT count(*) FROM collaboration_invitation WHERE challenge_id = :'D3') = 0
    THEN 'PASA  INV-19d (y no tiene ninguna invitación a ese desafío)'
    ELSE 'FALLA INV-19d (UBB lee una invitación a un desafío de Agrícola que Agrícola no envió)' END AS resultado;

  -- Lo mismo sin cómplice: Andes se «invita» a sí misma con una capacidad propia.
  SELECT pg_temp.soy(:'ANDES', '');
  INSERT INTO capability (id, organization_id, subject_type, title, visibility, created_by)
  VALUES (:'K9', :'ANDES', 'organizacion', 'Consultoria de procesos', 'institucional', :'MARIA');
  SELECT set_config('vt.inv19_cy', pg_temp.intento_con_motivo(format(
           'INSERT INTO match_candidate (id, organization_id, challenge_id, capability_id, origin, rationale, status, shortlisted_by, shortlisted_at, created_by) VALUES (%L, %L, %L, %L, ''manual'', ''Candidato de Andes con capacidad propia.'', ''en_shortlist'', %L, now(), %L)',
           :'CY', :'ANDES', :'D3', :'K9', :'MARIA', :'MARIA')), true) AS "el candidato cruzado con capacidad propia";
  SELECT CASE WHEN (SELECT count(*) FROM match_candidate
                     WHERE id = :'CY' AND organization_id = :'ANDES' AND challenge_id = :'D3'
                       AND capability_id = :'K9' AND invitable) = 1
    THEN 'PASA  INV-19i (premisa: el segundo candidato cruzado EXISTE — de Andes, con una capacidad de la propia Andes, sobre el desafío de Agrícola)'
    ELSE 'FALLA INV-19i (el candidato cruzado con capacidad propia no entró [' || current_setting('vt.inv19_cy') || ']: lo que sigue ya no mediría la clave compuesta)' END AS resultado;
  SELECT set_config('vt.inv19_iy', pg_temp.intento_con_motivo(format(
           'INSERT INTO collaboration_invitation (id, organization_id, candidate_id, sent_by, expires_at) VALUES (%L, %L, %L, %L, now() + interval ''14 days'')',
           :'IY', :'ANDES', :'CY', :'MARIA')), true) AS "la invitación a sí misma";
  SELECT CASE current_setting('vt.inv19_iy')
    WHEN 'rechazado 23503 collaboration_invitation_desafio_fkey'
      THEN 'PASA  INV-19e (ni se invita a sí misma sobre el desafío de Agrícola: la rechaza la misma clave compuesta, 23503)'
    WHEN 'aceptado'
      THEN 'FALLA INV-19e (Andes se envió a sí misma una invitación sobre el desafío de Agrícola)'
    ELSE 'FALLA INV-19e (la invitación a sí misma no entró, pero NO por la clave compuesta [' || current_setting('vt.inv19_iy') || ']: el caso no mide lo que dice)' END AS resultado;
  SELECT pg_temp.soy(:'ANDES', 'invitacion');
  SELECT CASE WHEN (SELECT count(*) FROM challenge WHERE id = :'D3') = 0
    THEN 'PASA  INV-19f (y con el alcance declarado sigue sin leerlo)'
    ELSE 'FALLA INV-19f (Andes se abrió a sí misma el desafío de Agrícola)' END AS resultado;

  -- La dueña conserva lo suyo, y no encuentra invitaciones que no envió.
  SELECT pg_temp.soy(:'AGRI', '');
  SELECT CASE WHEN (SELECT count(*) FROM challenge WHERE id = :'D3' AND status = 'published') = 1
               AND (SELECT count(*) FROM collaboration_invitation WHERE organization_id <> :'AGRI') = 0
    THEN 'PASA  INV-19g (Agrícola conserva su desafío y no ve invitaciones de nadie más)'
    ELSE 'FALLA INV-19g (el intento de Andes dejó huella en lo de Agrícola)' END AS resultado;
COMMIT;
