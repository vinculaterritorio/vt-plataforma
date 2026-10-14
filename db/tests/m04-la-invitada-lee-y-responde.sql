-- m04-la-invitada-lee-y-responde.sql — suite de ATAQUE de la migración 0089 (#343),
-- de la 0094, que le exige la hora de la respuesta también a quien invita, y de
-- la 0096 (#357), que le exige también el plazo (INV-21f), y de la 0098 (#357,
-- I-19), que no la deja responder por otra organización (INV-15c, INV-18g,
-- INV-20f). El resto de las dos, en `m04-solo-en-plazo-y-despues-del-envio.sql`.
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
-- Y DESDE EL CONCILIO DEL 13-10-2026 (P8): toda respuesta dice de qué LADO vino
-- (`responded_side`: invitada o quien_invita) y qué PERSONA la registró
-- (`responded_by`), y la base lo comprueba contra quien escribe. Por eso todo
-- caso que responde lo hace como el API: fija la persona de la sesión
-- (`pg_temp.persona`) y escribe las dos columnas (`pg_temp.responde`). Los
-- ataques sobre una respuesta ya no se dan por buenos con «algún error»: cada
-- uno dice qué restricción tiene que rechazarlo (`pg_temp.debe_rechazarlo`).
--
-- Requisitos: VT-M04-RF-006, VT-M04-RF-007, VT-IAM-RF-009, VT-M03-RF-008 (P0),
-- VT-SEC-TEN-001, VT-SEC-TEN-004.
--
-- DESDE LA 0100 (#353, L-214) LA EMPRESA YA NO ESCRIBE SU MATCHING. Lo gestiona
-- la Secretaría Técnica (0095), y la dueña de un desafío que no es `operador`
-- sólo LEE su lista corta y sus invitaciones. Hasta la 0100 esta suite montaba
-- su corpus escribiendo como Agrícola —candidatos, invitaciones, y ataques de
-- «quien invita»— y como UBB, que se invitaba a sí misma. Con la 0100 esas
-- escrituras ya no entran como `vt_app_runtime`. Se resuelve así, y se dice:
--   · lo que es PARTIDA (candidatos en lista corta, invitaciones en estados que
--     hoy ningún camino de la aplicación produce —vencidas, expiradas, fechadas
--     atrás—) lo planta el superusuario, SIN RLS pero CON el inquilino de quien
--     escribía: los disparadores (el sello de la 0089, las reglas de la
--     respuesta de la 0089/0094/0096/0098) corren igual, porque miran el
--     inquilino, no el rol;
--   · los ATAQUES de quien invita (INV-01, INV-18, INV-20, INV-21) siguen
--     midiendo esos disparadores, también sin RLS: son la barrera de cualquier
--     dueña que pueda escribir, y desde la 0100 ésa es sólo un operador. Que la
--     empresa ya no llegue a ellos —RLS la deja en cero filas antes— lo dicen
--     INV-15b, INV-15c e INV-17c aquí, y entero `m04-la-empresa-lee-su-matching.sql`;
--   · lo que mide a la INVITADA sigue como `vt_app_runtime`, con su alcance:
--     nada de eso cambió.
-- Cada bloque sin RLS va entre `RESET ROLE` y `SET ROLE vt_app_runtime`.
--
-- Se ejecuta como `vt_app_runtime` (sin superusuario y sin BYPASSRLS) sobre la
-- base con el seed de desarrollo, y monta su corpus por el camino real: cada
-- organización escribe con su inquilino, el desafío recorre el grafo de la 0036
-- y el sello de la invitación lo pone el disparador. Imprime un veredicto por
-- caso: «PASA …» o «FALLA …». Una sola FALLA, o un ERROR suelto, bloquea.
--
-- Y TAMBIÉN BLOQUEA QUE FALTEN VEREDICTOS. La línea de abajo la lee el juez
-- (`scripts/juzgar-suite-sql.mjs`): con menos «PASA» de los que declara, la
-- suite está en rojo aunque no haya ninguna FALLA. Hasta el 13-10-2026 esta
-- suite, cortada a la altura de INV-08, daba verde (Q-4 de #343). Al añadir
-- casos el número SUBE; no se baja sin decir en el commit qué caso se quitó.
-- juez: al menos 128 PASA

\set ON_ERROR_STOP on
-- Los mensajes del motor, en su idioma de origen, sea cual sea el de la
-- instancia: tres casos (INV-13e, g e i) comparan el mensaje, porque lo que los
-- rechaza —un permiso que el rol no tiene, una política de RLS— no nombra
-- ninguna restricción. Lo fija el superusuario, antes de bajar de rol.
SET lc_messages = 'C';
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

-- De INVOCADOR y creada antes de bajar de rol: lo que ejecuta lo ejecuta
-- `vt_app_runtime`, con su RLS. Devuelve 'aceptado', 'cero' (RLS dejó la fila
-- fuera de alcance) o POR QUÉ se rechazó:
--     'rechazado <SQLSTATE> <restricción>'   si el error nombra una restricción
--     'rechazado <SQLSTATE> «<mensaje>»'     si no la nombra (un permiso, RLS)
--
-- Hasta el 13-10-2026 había además un `pg_temp.intento` que llamaba 'rechazado'
-- a CUALQUIER error, y con él un caso podía pasar sin medir lo que decía medir:
-- si la sentencia la tumbaba otra cosa —un dato del corpus que cambió, una
-- regla nueva, un error de sintaxis— el veredicto salía igual de verde (T-1 y
-- Q-4 de #343). Once casos lo usaban así. Se retiró: aquí todo rechazo dice su
-- motivo, y el veredicto lo compara entero.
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

-- Fija quién pregunta. `p_alcance` vacío = sin alcance declarado.
CREATE FUNCTION pg_temp.soy(p_org text, p_alcance text) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('vt.organization_id', p_org, true);
  PERFORM set_config('vt.alcance', p_alcance, true);
END
$$;

-- Fija la PERSONA de la sesión (`vt.identity_id`), que es de donde la base
-- saca quién registra una respuesta (P8). Vacío = sin identidad. Dura lo que la
-- transacción, como el inquilino.
CREATE FUNCTION pg_temp.persona(p_identidad text) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('vt.identity_id', p_identidad, true);
END
$$;

-- La cláusula SET de una respuesta BIEN FORMADA, como la escribe el API: el
-- estado, la hora de la transacción, de qué lado viene y qué persona la da.
-- Los ataques de más abajo parten de ella y cambian UNA cosa: así lo que los
-- rechaza es lo que atacan, y no que les falte quién respondió.
CREATE FUNCTION pg_temp.responde(p_estado text, p_lado text, p_persona text) RETURNS text
LANGUAGE sql AS $$
  SELECT format('status = %L, responded_at = now(), responded_side = %L, responded_by = %L',
                p_estado, p_lado, p_persona)
$$;

-- El veredicto de un ataque que el disparador debe rechazar: PASA sólo si lo
-- rechazó ESA restricción (todas las del disparador son 23514). Si entró, o si
-- lo tumbó otra cosa, FALLA y dice cuál: es la lección de T-1, aplicada a todos
-- los ataques sobre la respuesta desde que una respuesta lleva dos columnas más.
--
-- `debe_rechazarlo_por` es la forma general: se le dice el motivo ENTERO que se
-- espera —'<SQLSTATE> <restricción>' o '<SQLSTATE> «<mensaje>»'—, para lo que
-- rechaza otra barrera que un disparador de la 0089: una clave foránea (23503),
-- un permiso que el rol no tiene o una política de RLS (42501).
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

CREATE FUNCTION pg_temp.debe_rechazarlo(p_motivo text, p_restriccion text, p_caso text, p_que text) RETURNS text
LANGUAGE sql AS $$
  SELECT pg_temp.debe_rechazarlo_por(p_motivo, '23514 ' || p_restriccion, p_caso, p_que)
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

\echo '== Partida: ocho candidatos en lista corta de Agrícola (sin RLS, 0100). C12 (UBB en D1) NUNCA recibirá invitación =='
BEGIN;
  RESET ROLE;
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
  SET ROLE vt_app_runtime;
COMMIT;

-- ---------------------------------------------------------------------------
\echo 'INV-01 — EL SELLO LO PONE EL MOTOR: a quién se invitó, a qué desafío y por qué capacidad'
BEGIN;
  -- Sin RLS (0100): el sello es del disparador y vale para quien escriba.
  RESET ROLE;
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

  SELECT pg_temp.debe_rechazarlo_por(
           pg_temp.intento_con_motivo(format('UPDATE collaboration_invitation SET invited_organization_id = %L WHERE id = %L', :'ANDES', :'I1')),
           '23514 collaboration_invitation_destino_sellado', 'INV-01c',
           'quien invita no cambia después a quién invitó') AS resultado;
  SELECT pg_temp.debe_rechazarlo_por(
           pg_temp.intento_con_motivo(format('UPDATE collaboration_invitation SET challenge_id = %L WHERE id = %L', :'D3', :'I1')),
           '23514 collaboration_invitation_destino_sellado', 'INV-01d',
           'ni a qué desafío') AS resultado;
  SELECT pg_temp.debe_rechazarlo_por(
           pg_temp.intento_con_motivo(format('UPDATE collaboration_invitation SET capability_id = %L WHERE id = %L', :'K3', :'I1')),
           '23514 collaboration_invitation_destino_sellado', 'INV-01e',
           'ni por qué capacidad') AS resultado;
  SELECT pg_temp.debe_rechazarlo_por(
           pg_temp.intento_con_motivo(format('UPDATE collaboration_invitation SET candidate_id = %L WHERE id = %L', :'C31', :'I1')),
           '23514 collaboration_invitation_destino_sellado', 'INV-01f',
           'ni de qué candidato cuelga') AS resultado;
  SET ROLE vt_app_runtime;
COMMIT;

\echo 'INV-02 — no se invita por una capacidad que su dueña retiró, ni por un candidato que no se lee'
BEGIN;
  SELECT pg_temp.soy(:'UNACH', '');
  UPDATE capability SET visibility = 'institucional', updated_at = now() WHERE id = :'K3';
  SELECT pg_temp.soy(:'AGRI', '');
  SELECT pg_temp.debe_rechazarlo_por(
           pg_temp.intento_con_motivo(format(
           'INSERT INTO collaboration_invitation (organization_id, candidate_id, sent_by, expires_at) VALUES (%L, %L, %L, now() + interval ''14 days'')',
           :'AGRI', :'C13', :'RODRIGO')),
           '23514 collaboration_invitation_capacidad_visible', 'INV-02a',
           'la capacidad dejó de compartirse: la invitación no entra') AS resultado;
  -- Otra empresa intenta invitar a nombre propio sobre el candidato de Agrícola.
  SELECT pg_temp.soy(:'ANDES', '');
  SELECT pg_temp.debe_rechazarlo_por(
           pg_temp.intento_con_motivo(format(
           'INSERT INTO collaboration_invitation (organization_id, candidate_id, sent_by, expires_at) VALUES (%L, %L, %L, now() + interval ''14 days'')',
           :'ANDES', :'C11', :'MARIA')),
           '23514 collaboration_invitation_candidato_legible', 'INV-02b',
           'otra empresa no invita sobre un candidato que no es suyo') AS resultado;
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
\echo '== Partida: una invitación de Agrícola en cada estado que NO es vigente, y dos aceptadas (sin RLS, 0100) =='
BEGIN;
  RESET ROLE;
  SELECT pg_temp.soy(:'AGRI', '');
  SELECT pg_temp.persona(:'RODRIGO');
  INSERT INTO collaboration_invitation (id, organization_id, candidate_id, status, sent_by, sent_at, expires_at,
                                        responded_at, responded_side, responded_by) VALUES
    -- I5: a UnACh sobre D3, enviada y con el plazo VENCIDO, sin materializar.
    (:'I5',  :'AGRI', :'C31', 'enviada',   :'RODRIGO', now() - interval '20 days', now() - interval '6 days',
     NULL, NULL, NULL),
    -- I6: a UnACh sobre D2, ya EXPIRADA.
    (:'I6',  :'AGRI', :'C21', 'expirada',  :'RODRIGO', now() - interval '40 days', now() - interval '26 days',
     NULL, NULL, NULL),
    -- I7: a UBB sobre D2, que UBB RECHAZARÁ. Hasta la 0098 nacía rechazada,
    -- anotada por quien invita; desde la 0098 (I-19) una invitación a otra
    -- organización sólo la responde ella, y tampoco nace respondida.
    (:'I7',  :'AGRI', :'C25', 'enviada',   :'RODRIGO', now() - interval '3 days',  now() + interval '11 days',
     NULL, NULL, NULL),
    -- I8: a UnACh sobre D4, que será ACEPTADA y con su plazo ya pasado. Es la
    -- ÚNICA invitación de UnACh a D4, para que el caso mida esta fila y no otra.
    -- Hasta la 0096 nacía así, aceptada y vencida, en una sola sentencia; desde
    -- la 0096 la base no deja nacer respondida una invitación vencida, y desde
    -- la 0098 quien invita no la responde. Se monta como pasa de verdad: UnACh
    -- la acepta EN PLAZO y el plazo pasa después. Esperar dieciséis días no es
    -- un caso: el paso del tiempo lo simula la dueña moviendo el plazo de una
    -- respondida, que la base admite (límite declarado en la 0096 y la 0098).
    (:'I8',  :'AGRI', :'C16', 'enviada',   :'RODRIGO', now() - interval '30 days', now() + interval '1 day',
     NULL, NULL, NULL);
  SET ROLE vt_app_runtime;
COMMIT;
BEGIN;
  -- Las invitadas responden las suyas, con su alcance y su persona.
  SELECT pg_temp.soy(:'UBB', 'invitacion');
  SELECT pg_temp.persona(:'CARLA');
  UPDATE collaboration_invitation
     SET status = 'rechazada', responded_at = now(), responded_side = 'invitada', responded_by = :'CARLA'
   WHERE id = :'I7';
  SELECT pg_temp.soy(:'UNACH', 'invitacion');
  SELECT pg_temp.persona(:'MARIA');
  UPDATE collaboration_invitation
     SET status = 'aceptada', responded_at = now(), responded_side = 'invitada', responded_by = :'MARIA'
   WHERE id = :'I8';
COMMIT;
BEGIN;
  -- El paso del tiempo, sin RLS: desde la 0100 la empresa no mueve el plazo.
  RESET ROLE;
  SELECT pg_temp.soy(:'AGRI', '');
  UPDATE collaboration_invitation SET expires_at = now() - interval '16 days' WHERE id = :'I8';
  SET ROLE vt_app_runtime;
  -- Que las dos respuestas entraron: si no, los casos de abajo medirían otra cosa.
  SELECT CASE WHEN (SELECT count(*) FROM collaboration_invitation
                     WHERE (id = :'I7' AND status = 'rechazada' AND responded_side = 'invitada')
                        OR (id = :'I8' AND status = 'aceptada' AND responded_side = 'invitada' AND expires_at < now())) = 2
    THEN 'PASA  INV-07f (la partida: I7 la rechazó UBB, I8 la aceptó UnACh en plazo y el plazo ya pasó)'
    ELSE 'FALLA INV-07f (la partida no quedó como se monta: I7 rechazada y I8 aceptada, las dos por la invitada)' END AS resultado;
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
  SELECT pg_temp.persona(:'MARIA');
  -- Como responde el API: el estado, la hora, la nota, de qué lado y qué persona.
  WITH respuesta AS (
    UPDATE collaboration_invitation
       SET status = 'aceptada', responded_at = now(), response_note = 'Contamos con cupo este semestre.',
           responded_side = 'invitada', responded_by = :'MARIA'
     WHERE id = :'I1' RETURNING status, responded_at, responded_side, responded_by)
  SELECT CASE WHEN (SELECT count(*) FROM respuesta WHERE status = 'aceptada' AND responded_at = now()
                       AND responded_side = 'invitada' AND responded_by = :'MARIA') = 1
    THEN 'PASA  INV-09a (la invitada ACEPTA su invitación y recibe la fila, que dice que respondió ella y qué persona)'
    ELSE 'FALLA INV-09a (la invitada no pudo aceptar su invitación, o la fila no dice quién respondió)' END AS resultado;
  SELECT CASE WHEN (SELECT count(*) FROM challenge WHERE id = :'D1') = 1
    THEN 'PASA  INV-09b (y sigue leyendo el desafío que aceptó)'
    ELSE 'FALLA INV-09b (aceptar le quitó la lectura del desafío)' END AS resultado;
COMMIT;
BEGIN;
  SELECT pg_temp.soy(:'UBB', 'invitacion');
  SELECT pg_temp.persona(:'CARLA');
  WITH respuesta AS (
    UPDATE collaboration_invitation
       SET status = 'rechazada', responded_at = now(), response_note = 'No tenemos capacidad este año.',
           responded_side = 'invitada', responded_by = :'CARLA'
     WHERE id = :'I4' RETURNING status, responded_side, responded_by)
  SELECT CASE WHEN (SELECT count(*) FROM respuesta WHERE status = 'rechazada'
                       AND responded_side = 'invitada' AND responded_by = :'CARLA') = 1
    THEN 'PASA  INV-09c (la otra invitada RECHAZA la suya y recibe la fila: la rama de un instante)'
    ELSE 'FALLA INV-09c (la invitada no pudo rechazar su invitación, o la fila no dice quién respondió)' END AS resultado;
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
                     WHERE (id = :'I1' AND status = 'aceptada'  AND response_note = 'Contamos con cupo este semestre.'
                            AND responded_side = 'invitada' AND responded_by = :'MARIA')
                        OR (id = :'I4' AND status = 'rechazada' AND response_note = 'No tenemos capacidad este año.'
                            AND responded_side = 'invitada' AND responded_by = :'CARLA')) = 2
    THEN 'PASA  INV-09e (la empresa que invita lee las dos respuestas, con su nota, y que cada una la dio la invitada)'
    ELSE 'FALLA INV-09e (la empresa no ve la respuesta de la invitada, o no ve que la dio ella)' END AS resultado;
COMMIT;

-- ---------------------------------------------------------------------------
\echo '== Partida: invitaciones de Agrícola a UnACh en D3, y a UBB en D1 y D2, para los ataques de respuesta (sin RLS, 0100) =='
BEGIN;
  RESET ROLE;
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
  SET ROLE vt_app_runtime;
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
  -- Las seis son respuestas BIEN FORMADAS —con su lado y su persona, como las
  -- manda el API—: lo único que las deja en cero filas es que RLS no pone la
  -- invitación al alcance de quien escribe.
  SELECT pg_temp.persona(:'MARIA');
  SELECT pg_temp.soy(:'UNACH', '');
  SELECT CASE pg_temp.intento_con_motivo('UPDATE collaboration_invitation SET ' || pg_temp.responde('aceptada', 'invitada', :'MARIA') || format(' WHERE id = %L', :'I9'))
    WHEN 'cero' THEN 'PASA  INV-11a (sin declarar el alcance no se responde: 0 filas)'
    ELSE 'FALLA INV-11a (se respondió una invitación sin declarar el alcance, o no fue RLS quien lo impidió)' END AS resultado;
  SELECT pg_temp.soy(:'UNACH', 'admisibilidad');
  SELECT CASE pg_temp.intento_con_motivo('UPDATE collaboration_invitation SET ' || pg_temp.responde('aceptada', 'invitada', :'MARIA') || format(' WHERE id = %L', :'I9'))
    WHEN 'cero' THEN 'PASA  INV-11b (ni con el alcance de admisibilidad)'
    ELSE 'FALLA INV-11b (el alcance de admisibilidad deja responder invitaciones, o no fue RLS quien lo impidió)' END AS resultado;
  SELECT pg_temp.soy(:'UNACH', 'invitacion');
  SELECT CASE pg_temp.intento_con_motivo('UPDATE collaboration_invitation SET ' || pg_temp.responde('aceptada', 'invitada', :'MARIA') || format(' WHERE id = %L', :'I10'))
    WHEN 'cero' THEN 'PASA  INV-11c (una universidad no responde la invitación de OTRA: 0 filas)'
    ELSE 'FALLA INV-11c (una organización respondió la invitación de otra, o no fue RLS quien lo impidió)' END AS resultado;
  SELECT CASE pg_temp.intento_con_motivo('UPDATE collaboration_invitation SET ' || pg_temp.responde('aceptada', 'invitada', :'MARIA') || format(' WHERE id = %L', :'I5'))
    WHEN 'cero' THEN 'PASA  INV-11d (la vencida no se responde: 0 filas)'
    ELSE 'FALLA INV-11d (se aceptó una invitación con el plazo vencido, o no fue RLS quien lo impidió)' END AS resultado;
  SELECT CASE pg_temp.intento_con_motivo('UPDATE collaboration_invitation SET ' || pg_temp.responde('rechazada', 'invitada', :'MARIA') || format(' WHERE id = %L', :'I1'))
    WHEN 'cero' THEN 'PASA  INV-11e (la ya aceptada no se vuelve a responder: 0 filas)'
    ELSE 'FALLA INV-11e (la invitada cambió una respuesta ya dada, o no fue RLS quien lo impidió)' END AS resultado;
  SELECT pg_temp.soy(:'ANDES', 'invitacion');
  SELECT CASE pg_temp.intento_con_motivo('UPDATE collaboration_invitation SET ' || pg_temp.responde('aceptada', 'invitada', :'MARIA') || format(' WHERE id = %L', :'I9'))
    WHEN 'cero' THEN 'PASA  INV-11f (otra empresa no responde nada: 0 filas)'
    ELSE 'FALLA INV-11f (otra empresa respondió una invitación ajena, o no fue RLS quien lo impidió)' END AS resultado;
COMMIT;

\echo 'INV-12 — RESPONDER NO ES MODIFICAR, NI FIRMAR POR OTRO: la invitada sólo mueve el estado, la hora, su nota y quién respondió, y eso último es ella'
BEGIN;
  SELECT pg_temp.soy(:'UNACH', 'invitacion');
  SELECT pg_temp.persona(:'MARIA');
  -- Cada ataque es una respuesta bien formada con UNA cosa cambiada, y PASA
  -- sólo si lo rechaza la restricción que guarda esa cosa.
  SELECT pg_temp.debe_rechazarlo(
           pg_temp.intento_con_motivo(format('UPDATE collaboration_invitation SET status = ''expirada'' WHERE id = %L', :'I9')),
           'collaboration_invitation_solo_se_responde_la_pendiente', 'INV-12a',
           'no la pasa a expirada: sólo acepta o rechaza') AS resultado;
  SELECT pg_temp.debe_rechazarlo(
           pg_temp.intento_con_motivo(format('UPDATE collaboration_invitation SET message = ''Mensaje reescrito'' WHERE id = %L', :'I9')),
           'collaboration_invitation_solo_se_responde_la_pendiente', 'INV-12b',
           'no la edita sin responder') AS resultado;
  SELECT pg_temp.debe_rechazarlo(
           pg_temp.intento_con_motivo('UPDATE collaboration_invitation SET ' || pg_temp.responde('aceptada', 'invitada', :'MARIA')
                                      || format(', message = ''Mensaje reescrito'' WHERE id = %L', :'I9')),
           'collaboration_invitation_la_invitada_no_la_modifica', 'INV-12c',
           'no reescribe el mensaje de quien invitó al responder') AS resultado;
  SELECT pg_temp.debe_rechazarlo(
           pg_temp.intento_con_motivo('UPDATE collaboration_invitation SET ' || pg_temp.responde('aceptada', 'invitada', :'MARIA')
                                      || format(', expires_at = now() + interval ''10 years'' WHERE id = %L', :'I9')),
           'collaboration_invitation_la_invitada_no_la_modifica', 'INV-12d',
           'no se alarga el plazo') AS resultado;
  SELECT pg_temp.debe_rechazarlo(
           pg_temp.intento_con_motivo('UPDATE collaboration_invitation SET ' || pg_temp.responde('aceptada', 'invitada', :'MARIA')
                                      || format(', sent_by = %L WHERE id = %L', :'MARIA', :'I9')),
           'collaboration_invitation_la_invitada_no_la_modifica', 'INV-12e',
           'no cambia quién la envió') AS resultado;
  SELECT pg_temp.debe_rechazarlo(
           pg_temp.intento_con_motivo('UPDATE collaboration_invitation SET ' || pg_temp.responde('aceptada', 'invitada', :'MARIA')
                                      || format(', organization_id = %L WHERE id = %L', :'UNACH', :'I9')),
           'collaboration_invitation_destino_sellado', 'INV-12f',
           'no se queda con la invitación: sigue siendo de quien invitó') AS resultado;
  SELECT pg_temp.debe_rechazarlo(
           pg_temp.intento_con_motivo('UPDATE collaboration_invitation SET ' || pg_temp.responde('aceptada', 'invitada', :'MARIA')
                                      || format(', invited_organization_id = %L WHERE id = %L', :'UBB', :'I9')),
           'collaboration_invitation_destino_sellado', 'INV-12g',
           'no se la pasa a otra organización') AS resultado;
  SELECT pg_temp.debe_rechazarlo(
           pg_temp.intento_con_motivo(format('UPDATE collaboration_invitation SET status = ''aceptada'', responded_at = now() - interval ''1 day'', responded_side = ''invitada'', responded_by = %L WHERE id = %L', :'MARIA', :'I9')),
           'collaboration_invitation_respuesta_con_su_hora', 'INV-12h',
           'no fecha la respuesta en otro momento') AS resultado;
  SELECT pg_temp.debe_rechazarlo(
           pg_temp.intento_con_motivo(format('UPDATE collaboration_invitation SET status = ''aceptada'', responded_side = ''invitada'', responded_by = %L WHERE id = %L', :'MARIA', :'I9')),
           'collaboration_invitation_respuesta_con_su_hora', 'INV-12i',
           'no responde sin hora') AS resultado;

  -- P8. QUIÉN RESPONDE: su lado y su persona, y no los de otro.
  SELECT pg_temp.debe_rechazarlo(
           pg_temp.intento_con_motivo(format('UPDATE collaboration_invitation SET status = ''aceptada'', responded_at = now() WHERE id = %L', :'I9')),
           'collaboration_invitation_lado_de_quien_responde', 'INV-12k',
           'no responde sin decir de qué lado viene la respuesta') AS resultado;
  SELECT pg_temp.debe_rechazarlo(
           pg_temp.intento_con_motivo('UPDATE collaboration_invitation SET ' || pg_temp.responde('aceptada', 'quien_invita', :'MARIA') || format(' WHERE id = %L', :'I9')),
           'collaboration_invitation_lado_de_quien_responde', 'INV-12l',
           'la invitada no firma como la organización que invita') AS resultado;
  SELECT pg_temp.debe_rechazarlo(
           pg_temp.intento_con_motivo('UPDATE collaboration_invitation SET ' || pg_temp.responde('aceptada', 'invitada', :'RODRIGO') || format(' WHERE id = %L', :'I9')),
           'collaboration_invitation_responde_la_persona_de_la_sesion', 'INV-12m',
           'no responde a nombre de otra persona: la persona es la de la sesión') AS resultado;
  SELECT pg_temp.persona('');
  SELECT pg_temp.debe_rechazarlo(
           pg_temp.intento_con_motivo('UPDATE collaboration_invitation SET ' || pg_temp.responde('aceptada', 'invitada', :'MARIA') || format(' WHERE id = %L', :'I9')),
           'collaboration_invitation_responde_la_persona_de_la_sesion', 'INV-12n',
           'sin identidad en la sesión no se responde, aunque la sentencia traiga una') AS resultado;
  SELECT pg_temp.persona(:'MARIA');

  -- Y después de todos los ataques, la invitación sigue intacta.
  SELECT CASE WHEN (SELECT count(*) FROM collaboration_invitation
                     WHERE id = :'I9' AND status = 'enviada' AND message = 'Mensaje original'
                       AND responded_at IS NULL AND responded_side IS NULL AND responded_by IS NULL
                       AND organization_id = :'AGRI') = 1
    THEN 'PASA  INV-12j (tras los trece intentos la invitación sigue como la envió la empresa)'
    ELSE 'FALLA INV-12j (algún intento dejó huella en la invitación)' END AS resultado;
COMMIT;

-- ---------------------------------------------------------------------------
\echo 'INV-13 — NINGUNA ESCRITURA sobre lo ajeno: la invitada, con el alcance declarado y la invitación vigente'
BEGIN;
  SELECT pg_temp.soy(:'UNACH', 'invitacion');
  SELECT CASE pg_temp.intento_con_motivo(format('UPDATE challenge SET title = ''Reescrito por la invitada'' WHERE id = %L', :'D1'))
    WHEN 'cero' THEN 'PASA  INV-13a (no edita el desafío: 0 filas)'
    ELSE 'FALLA INV-13a (la invitada editó el desafío ajeno)' END AS resultado;
  SELECT CASE pg_temp.intento_con_motivo(format('UPDATE challenge SET status = ''closed'', closed_at = now(), closed_by = %L, closure_reason = ''Lo cierra la invitada.'' WHERE id = %L', :'MARIA', :'D1'))
    WHEN 'cero' THEN 'PASA  INV-13b (no lo cierra: 0 filas)'
    ELSE 'FALLA INV-13b (la invitada cerró el desafío ajeno)' END AS resultado;
  SELECT CASE pg_temp.intento_con_motivo(format('UPDATE challenge SET priority = ''alta'' WHERE id = %L', :'D1'))
    WHEN 'cero' THEN 'PASA  INV-13c (no lo prioriza: 0 filas)'
    ELSE 'FALLA INV-13c (la invitada priorizó el desafío ajeno)' END AS resultado;
  SELECT CASE pg_temp.intento_con_motivo(format('DELETE FROM challenge WHERE id = %L', :'D1'))
    WHEN 'cero' THEN 'PASA  INV-13d (no lo borra: 0 filas)'
    ELSE 'FALLA INV-13d (la invitada borró el desafío ajeno)' END AS resultado;
  SELECT pg_temp.debe_rechazarlo_por(
           pg_temp.intento_con_motivo(format('INSERT INTO challenge (organization_id, created_by, title) VALUES (%L, %L, ''A nombre de Agricola'')', :'AGRI', :'MARIA')),
           '42501 «new row violates row-level security policy for table "challenge"»', 'INV-13e',
           'no crea desafíos a nombre de la empresa') AS resultado;
  SELECT pg_temp.debe_rechazarlo_por(
           pg_temp.intento_con_motivo(format('INSERT INTO collaboration_invitation (organization_id, candidate_id, sent_by, expires_at) VALUES (%L, %L, %L, now() + interval ''14 days'')', :'AGRI', :'C11', :'MARIA')),
           '23514 collaboration_invitation_candidato_legible', 'INV-13f',
           'no se invita a sí misma a nombre de la empresa') AS resultado;
  SELECT pg_temp.debe_rechazarlo_por(
           pg_temp.intento_con_motivo(format('DELETE FROM collaboration_invitation WHERE id = %L', :'I9')),
           '42501 «permission denied for table collaboration_invitation»', 'INV-13g',
           'no borra invitaciones: el rol no tiene ese privilegio') AS resultado;
  SELECT CASE pg_temp.intento_con_motivo(format('UPDATE match_candidate SET rationale = ''Reescrito por la invitada.'' WHERE id = %L', :'C11'))
    WHEN 'cero' THEN 'PASA  INV-13h (no toca el candidato: 0 filas)'
    ELSE 'FALLA INV-13h (la invitada reescribió el fundamento del candidato)' END AS resultado;
  SELECT pg_temp.debe_rechazarlo_por(
           pg_temp.intento_con_motivo(format('INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type, subject_id, performed_by_ai, detail) VALUES (%L, %L, ''CollaborationInvitationAnswered'', ''challenge'', %L, false, ''{}''::jsonb)', :'AGRI', :'MARIA', :'D1')),
           '42501 «new row violates row-level security policy for table "audit_event"»', 'INV-13i',
           'no escribe en la bitácora de la empresa') AS resultado;
  SELECT CASE pg_temp.intento_con_motivo(format('UPDATE need SET title = ''Reescrita'' WHERE id = %L', :'N1'))
    WHEN 'cero' THEN 'PASA  INV-13j (no toca la necesidad de origen: 0 filas)'
    ELSE 'FALLA INV-13j (la invitada editó la necesidad de origen)' END AS resultado;
  SELECT pg_temp.debe_rechazarlo_por(
           pg_temp.intento_con_motivo(format('INSERT INTO challenge_taxonomy (challenge_id, taxonomy_id, organization_id, added_by) VALUES (%L, %L, %L, %L)', :'D3', :'TAX', :'UNACH', :'MARIA')),
           '23503 challenge_taxonomy_es_de_su_desafio', 'INV-13k',
           'no clasifica el desafío ajeno') AS resultado;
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
  SELECT pg_temp.persona(:'CARLA');
  SELECT pg_temp.debe_rechazarlo(
           pg_temp.intento_con_motivo('UPDATE collaboration_invitation SET ' || pg_temp.responde('aceptada', 'invitada', :'CARLA') || format(' WHERE id = %L', :'I11')),
           'collaboration_invitation_desafio_abierto', 'INV-14c',
           'y no acepta una invitación a un desafío que ya se cerró') AS resultado;
  -- D1 cerrado no cuenta, D4 lo rechazó: de Agrícola no le queda ninguno legible.
  SELECT CASE WHEN (SELECT count(*) FROM challenge WHERE organization_id = :'AGRI') = 0
    THEN 'PASA  INV-14d (de la empresa ya no lee ningún desafío)'
    ELSE 'FALLA INV-14d (tras cerrar y rechazar, la universidad sigue leyendo desafíos de la empresa)' END AS resultado;
COMMIT;

-- ---------------------------------------------------------------------------
\echo 'INV-15 — LA DUEÑA LEE LO SUYO; desde la 0100 (#353) ya no caduca ni escribe nada, y desde la 0098 (I-19) la respuesta la da la invitada'
BEGIN;
  SELECT pg_temp.soy(:'AGRI', '');
  SELECT CASE WHEN (SELECT count(*) FROM challenge WHERE organization_id = :'AGRI') = 5
               AND (SELECT count(*) FROM match_candidate) = 8
               AND (SELECT count(*) FROM collaboration_invitation) = 9
    THEN 'PASA  INV-15a (lee sus 5 desafíos, sus 8 candidatos y sus 9 invitaciones, vigentes o no)'
    ELSE 'FALLA INV-15a (la empresa dejó de leer algo suyo)' END AS resultado;
  -- Hasta la 0100 este caso afirmaba «materializa la vencida, como hace el API
  -- al abrir la pantalla». Desde la 0100 la empresa no actualiza ninguna
  -- invitación: la ruta es de quien gestiona (`match.manage`) y RLS la deja en
  -- cero filas. La vigencia sigue calculándose con el reloj (INV-08a). Quién la
  -- materializa desde la Secretaría Técnica es #368.
  SELECT CASE pg_temp.intento_con_motivo(
                'UPDATE collaboration_invitation SET status = ''expirada'' WHERE status = ''enviada'' AND expires_at < now()')
    WHEN 'cero' THEN 'PASA  INV-15b (desde la 0100 la empresa ya no materializa sus vencidas: 0 filas)'
    ELSE 'FALLA INV-15b (la empresa sigue escribiendo sus invitaciones, o no fue RLS quien lo impidió)' END AS resultado;
  -- Hasta la 0098 este caso afirmaba lo contrario: «y sigue pudiendo anotar
  -- ella la respuesta, como antes de la 0089». I-19 (#357) lo retiró del API, y
  -- la 0098 de la base (lo mide INV-20f, sin RLS). Desde la 0100, además, la
  -- empresa no llega ni al disparador: RLS la deja en cero filas.
  SELECT pg_temp.persona(:'RODRIGO');
  SELECT CASE pg_temp.intento_con_motivo('UPDATE collaboration_invitation SET ' || pg_temp.responde('rechazada', 'quien_invita', :'RODRIGO')
                                         || format(', response_note = ''Lo dijeron por telefono.'' WHERE id = %L', :'I9'))
    WHEN 'cero' THEN 'PASA  INV-15c (y ya NO anota ella la respuesta de una invitación a otra organización: desde la 0100, 0 filas; la responde la invitada)'
    ELSE 'FALLA INV-15c (la empresa anotó la respuesta de la invitada, o no fue RLS quien lo impidió)' END AS resultado;
COMMIT;
BEGIN;
  -- La partida que sigue (INV-18e) necesita I5 MATERIALIZADA: lo hace el
  -- superusuario, sin RLS, como lo hará quien gestiona (#368).
  RESET ROLE;
  SELECT pg_temp.soy(:'AGRI', '');
  WITH caducadas AS (
    UPDATE collaboration_invitation SET status = 'expirada'
     WHERE status = 'enviada' AND expires_at < now() AND organization_id = :'AGRI' RETURNING id)
  SELECT CASE WHEN (SELECT count(*) FROM caducadas WHERE id = :'I5') = 1 AND (SELECT count(*) FROM caducadas) = 1
    THEN 'PASA  INV-15e (partida: I5 queda expirada, y ninguna otra)'
    ELSE 'FALLA INV-15e (la partida no materializó I5, o materializó otras)' END AS resultado;
  SET ROLE vt_app_runtime;
COMMIT;
BEGIN;
  -- La respuesta la da UnACh, que es la invitada: I9 queda rechazada, como la
  -- dejaba este caso antes de la 0098, para lo que viene (INV-21f parte de que
  -- UnACh no lee D3).
  SELECT pg_temp.soy(:'UNACH', 'invitacion');
  SELECT pg_temp.persona(:'MARIA');
  WITH respondida AS (
    UPDATE collaboration_invitation
       SET status = 'rechazada', responded_at = now(), response_note = 'No podemos este semestre.',
           responded_side = 'invitada', responded_by = :'MARIA'
     WHERE id = :'I9' RETURNING status, responded_side, responded_by)
  SELECT CASE WHEN (SELECT count(*) FROM respondida WHERE status = 'rechazada'
                       AND responded_side = 'invitada' AND responded_by = :'MARIA') = 1
    THEN 'PASA  INV-15d (la invitada sí la responde: queda escrito que la rechazó ella, y qué persona)'
    ELSE 'FALLA INV-15d (la invitada no pudo responder su invitación, o la fila no dice que fue ella)' END AS resultado;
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
\echo 'INV-17 — una invitación a la propia organización la responde ella, como invitada (desde la 0100, no como dueña)'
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
  -- Desde la 0100 UBB, universidad, no escribe su matching: la partida la planta
  -- el superusuario. En el producto es la Secretaría Técnica la que invita en
  -- nombre de UBB una capacidad de la propia UBB (0095, #352 H1).
  RESET ROLE;
  INSERT INTO match_candidate (id, organization_id, challenge_id, capability_id, origin, rationale, status, shortlisted_by, shortlisted_at, created_by)
  VALUES (:'CU', :'UBB', :'DU', :'K2', 'manual', 'Nuestro propio centro sirve para esto.', 'en_shortlist', :'CARLA', now(), :'CARLA');
  INSERT INTO collaboration_invitation (id, organization_id, candidate_id, sent_by, expires_at)
  VALUES (:'IU', :'UBB', :'CU', :'CARLA', now() + interval '14 days');
  SET ROLE vt_app_runtime;
  SELECT pg_temp.persona(:'CARLA');
  -- #353 (0100). Como DUEÑA, sin alcance, ya no la responde: RLS no le da a una
  -- universidad dueña ninguna escritura sobre sus invitaciones.
  SELECT CASE pg_temp.intento_con_motivo('UPDATE collaboration_invitation SET ' || pg_temp.responde('aceptada', 'quien_invita', :'CARLA') || format(' WHERE id = %L', :'IU'))
    WHEN 'cero' THEN 'PASA  INV-17c (como dueña, sin alcance, ya no responde la invitación a sí misma: 0 filas, 0100)'
    ELSE 'FALLA INV-17c (una dueña que no es operador sigue escribiendo su invitación, o no fue RLS quien lo impidió)' END AS resultado;
  -- Pero la RESPONDE COMO INVITADA, con el alcance de invitación: es la regla
  -- de #343 e I-19 —responde la invitada— y el corte de #353 no la quita. Es lo
  -- que hace el API desde #353 (`responderInvitacion`, primer camino).
  SELECT pg_temp.soy(:'UBB', 'invitacion');
  WITH respuesta AS (
    UPDATE collaboration_invitation
       SET status = 'aceptada', responded_at = now(), responded_side = 'invitada', responded_by = :'CARLA'
     WHERE id = :'IU'
    RETURNING status, invited_organization_id, organization_id, responded_side)
  SELECT CASE WHEN (SELECT count(*) FROM respuesta WHERE status = 'aceptada' AND invited_organization_id = organization_id
                       AND responded_side = 'invitada') = 1
    THEN 'PASA  INV-17a (invitada y dueña son la misma: la responde como invitada, con el alcance de invitación)'
    ELSE 'FALLA INV-17a (una organización no pudo responder como invitada la invitación que recibió de su propio desafío)' END AS resultado;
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
  -- Sin RLS (0100): la regla es del disparador y vale para cualquier dueña que
  -- escriba; con RLS la empresa ni llega (INV-15c).
  RESET ROLE;
  SELECT pg_temp.soy(:'AGRI', '');
  SELECT pg_temp.persona(:'RODRIGO');
  -- Los intentos son respuestas bien formadas de quien invita —su lado, su
  -- persona—: lo que los rechaza es que la invitación ya no está enviada.
  -- I4 la RECHAZÓ la invitada con su nota (INV-09c). Quien invita «registra que aceptó».
  SELECT pg_temp.debe_rechazarlo(
           pg_temp.intento_con_motivo('UPDATE collaboration_invitation SET ' || pg_temp.responde('aceptada', 'quien_invita', :'RODRIGO')
                                      || format(', response_note = ''La empresa anota que aceptaron.'' WHERE id = %L', :'I4')),
           'collaboration_invitation_solo_se_responde_la_pendiente', 'INV-18a',
           'quien invita no convierte en aceptada la invitación que la invitada rechazó') AS resultado;
  -- I1 la ACEPTÓ la invitada con su nota (INV-09a). Quien invita la anota rechazada.
  SELECT pg_temp.debe_rechazarlo(
           pg_temp.intento_con_motivo('UPDATE collaboration_invitation SET ' || pg_temp.responde('rechazada', 'quien_invita', :'RODRIGO')
                                      || format(', response_note = ''La empresa anota que rechazaron.'' WHERE id = %L', :'I1')),
           'collaboration_invitation_solo_se_responde_la_pendiente', 'INV-18b',
           'ni en rechazada la que la invitada aceptó') AS resultado;
  -- Sin mover el estado: la nota y la hora son parte de la respuesta.
  SELECT pg_temp.debe_rechazarlo(
           pg_temp.intento_con_motivo(format('UPDATE collaboration_invitation SET response_note = ''Nota reescrita por quien invita.'' WHERE id = %L', :'I4')),
           'collaboration_invitation_solo_se_responde_la_pendiente', 'INV-18c',
           'ni le cambia la nota a una respuesta ya dada') AS resultado;
  SELECT pg_temp.debe_rechazarlo(
           pg_temp.intento_con_motivo(format('UPDATE collaboration_invitation SET responded_at = now() - interval ''30 days'' WHERE id = %L', :'I1')),
           'collaboration_invitation_solo_se_responde_la_pendiente', 'INV-18d',
           'ni la hora en que se dio') AS resultado;
  -- I5 venció y quedó expirada (INV-15b): no la respondió nadie, y ya no se responde.
  SELECT pg_temp.debe_rechazarlo(
           pg_temp.intento_con_motivo('UPDATE collaboration_invitation SET ' || pg_temp.responde('aceptada', 'quien_invita', :'RODRIGO') || format(' WHERE id = %L', :'I5')),
           'collaboration_invitation_solo_se_responde_la_pendiente', 'INV-18e',
           'una expirada no pasa a aceptada: sólo se responde la que está enviada') AS resultado;
  -- P8. QUIÉN la dio también es parte de la respuesta: quien invita no se la
  -- apunta a sí misma, ni le cambia la persona.
  SELECT pg_temp.debe_rechazarlo(
           pg_temp.intento_con_motivo(format('UPDATE collaboration_invitation SET responded_side = ''quien_invita'' WHERE id = %L', :'I4')),
           'collaboration_invitation_solo_se_responde_la_pendiente', 'INV-18i',
           'ni cambia de qué lado vino: la que respondió la invitada sigue diciendo «invitada»') AS resultado;
  SELECT pg_temp.debe_rechazarlo(
           pg_temp.intento_con_motivo(format('UPDATE collaboration_invitation SET responded_by = %L WHERE id = %L', :'RODRIGO', :'I4')),
           'collaboration_invitation_solo_se_responde_la_pendiente', 'INV-18j',
           'ni qué persona la registró') AS resultado;
  -- Y después de los siete intentos, las tres filas siguen como estaban.
  SELECT CASE WHEN (SELECT count(*) FROM collaboration_invitation
                     WHERE (id = :'I4' AND status = 'rechazada' AND response_note = 'No tenemos capacidad este año.'
                            AND responded_side = 'invitada' AND responded_by = :'CARLA')
                        OR (id = :'I1' AND status = 'aceptada'  AND response_note = 'Contamos con cupo este semestre.'
                            AND responded_at > now() - interval '1 day'
                            AND responded_side = 'invitada' AND responded_by = :'MARIA')
                        OR (id = :'I5' AND status = 'expirada'  AND responded_at IS NULL
                            AND responded_side IS NULL AND responded_by IS NULL)) = 3
    THEN 'PASA  INV-18f (las dos respuestas siguen como las dio la invitada, con su nota, su hora y quién respondió, y la expirada sigue expirada)'
    ELSE 'FALLA INV-18f (algún intento de quien invita dejó huella en una respuesta ya dada)' END AS resultado;
  SET ROLE vt_app_runtime;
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
-- EL COMENTARIO DE LA TABLA YA LO DICE. Hasta la versión de la 0089 con sello
-- cac63f31, su `COMMENT ON TABLE collaboration_invitation` afirmaba que el
-- disparador impide «que nadie —tampoco la organización que invita— reescriba
-- una respuesta ya dada», con MÁS alcance del que la base impone. La versión
-- siguiente (P8) lo corrigió: dice qué no se cambia y nombra este límite.
--
-- Y DESDE P8 EL LÍMITE QUEDA ATRIBUIDO. Reabrir obliga a borrar quién respondió
-- —el CHECK no deja una enviada con respuesta atribuida—, y la respuesta nueva
-- sólo puede decir `quien_invita` y la persona de la sesión: la dueña puede
-- reescribir la historia de esa fila, pero no firmarla como la invitada. El
-- caso lo comprueba con un paso intermedio que DEBE ser rechazado.
--
-- Este caso NO afirma que esté bien. Afirma que HOY es así, para que cambiarlo
-- sea un acto deliberado: quien lo cierre verá este veredicto en FALLA y tendrá
-- que actualizarlo junto con aquel comentario. Va en una transacción que se
-- deshace: no deja nada para los casos que siguen.
-- DESDE LA 0098 (I-19, #357) EL LÍMITE SE REDUCE: la dueña todavía REABRE una
-- respondida (paso 1; retirar es C-7, sin decidir), pero ya no la RESPONDE
-- (paso 3): una invitación a otra organización la responde la invitada.
\echo 'INV-18g — LÍMITE CONOCIDO (N-1), reducido por la 0098 y la 0100: por SQL sólo una dueña que puede escribir (desde la 0100, un operador) reabre una respondida, y ya no la responde'
BEGIN;
  -- DESDE LA 0100 la empresa ni la reabre (RLS, cero filas). El límite queda
  -- para la dueña que todavía escribe —un operador—, y se mide sin RLS.
  RESET ROLE;
  SELECT pg_temp.soy(:'AGRI', '');
  SELECT pg_temp.persona(:'RODRIGO');
  SELECT set_config('vt.inv18g_reabrir', pg_temp.intento_con_motivo(format(
           'UPDATE collaboration_invitation SET status = ''enviada'', responded_at = NULL, response_note = NULL, responded_side = NULL, responded_by = NULL WHERE id = %L', :'I4')), true)
         AS "paso 1: de rechazada a enviada";
  SELECT set_config('vt.inv18g_como_invitada', pg_temp.intento_con_motivo(
           'UPDATE collaboration_invitation SET ' || pg_temp.responde('aceptada', 'invitada', :'RODRIGO')
           || format(', response_note = ''La empresa anota que aceptaron.'' WHERE id = %L', :'I4')), true)
         AS "paso 2: responderla firmando como la invitada";
  SELECT set_config('vt.inv18g_responder', pg_temp.intento_con_motivo(
           'UPDATE collaboration_invitation SET ' || pg_temp.responde('aceptada', 'quien_invita', :'RODRIGO')
           || format(', response_note = ''La empresa anota que aceptaron.'' WHERE id = %L', :'I4')), true)
         AS "paso 3: responderla como quien invita";
  SELECT CASE WHEN current_setting('vt.inv18g_reabrir') = 'aceptado'
               AND current_setting('vt.inv18g_como_invitada') = 'rechazado 23514 collaboration_invitation_lado_de_quien_responde'
               AND current_setting('vt.inv18g_responder') = 'rechazado 23514 collaboration_invitation_solo_responde_la_invitada'
               AND (SELECT count(*) FROM collaboration_invitation
                     WHERE id = :'I4' AND status = 'enviada' AND responded_at IS NULL
                       AND responded_side IS NULL AND responded_by IS NULL) = 1
    THEN 'PASA  INV-18g (LÍMITE CONOCIDO, reducido por la 0098: por SQL quien invita reabre la invitación que la invitada rechazó —y la nota de la invitada desaparece—, pero ya no la responde: ni firmando como la invitada, ni como ella (I-19). Retirar una respondida espera la decisión C-7)'
    ELSE 'FALLA INV-18g (el límite conocido de N-1 ya no se comporta así [paso 1: ' || current_setting('vt.inv18g_reabrir') || ' · paso 2: ' || current_setting('vt.inv18g_como_invitada') || ' · paso 3: ' || current_setting('vt.inv18g_responder') || ']: alguien lo cerró o lo cambió. Actualiza este caso, y el COMMENT ON TABLE de collaboration_invitation, con lo decidido en C-7)' END AS resultado;
ROLLBACK;
BEGIN;
  -- Deshecho: la respuesta de la invitada sigue donde estaba para lo que viene.
  SELECT pg_temp.soy(:'AGRI', '');
  SELECT CASE WHEN (SELECT count(*) FROM collaboration_invitation
                     WHERE id = :'I4' AND status = 'rechazada'
                       AND response_note = 'No tenemos capacidad este año.'
                       AND responded_side = 'invitada' AND responded_by = :'CARLA') = 1
    THEN 'PASA  INV-18h (el caso anterior se deshizo: la invitación sigue rechazada, con la nota de la invitada y diciendo que respondió ella)'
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
  -- Desde la 0100 una empresa no escribe candidatos ni invitaciones: la base la
  -- para por RLS antes de llegar a la clave compuesta. Para seguir midiendo LA
  -- CLAVE, el candidato cruzado y las invitaciones sobre él se escriben sin RLS
  -- (RESET ROLE), con el inquilino de Andes.
  RESET ROLE;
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
  SET ROLE vt_app_runtime;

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
  RESET ROLE;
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
  SET ROLE vt_app_runtime;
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

-- ---------------------------------------------------------------------------
-- P8 del concilio del 13-10-2026. Dos organizaciones podían dejar una respuesta
-- en la misma fila —la invitada, que responde la suya, y la que invita, que
-- anotaba la que le dieron—, y la fila no decía cuál. Desde esta versión de la
-- 0089 lo dice (`responded_side`, `responded_by`) y la base lo COMPRUEBA contra
-- quien escribe. El lado de la invitada está atacado en INV-12k a INV-12n; aquí
-- va el de quien invita, que es quien tiene además la fila en propiedad.
--
-- DESDE LA 0098 (I-19, #357) quien invita a OTRA organización no responde por
-- ella, ni como lo que es (INV-20f). El lado `quien_invita` sólo lo escribe una
-- organización que se invitó a sí misma: es lo que queda de «el lado que debe
-- pasar» de quien invita, y sobre esa fila (IU2, de UBB a sí misma) se miden la
-- persona inexistente, la reapertura con atribución y el CHECK del dominio. D1
-- —el desafío de I10— ya está cerrado: la invitada tampoco la responde aquí.
\set IU2 '13430000-0000-4000-8000-0000000000f2'
\echo 'INV-20 — QUIÉN RESPONDIÓ QUEDA EN LA FILA (P8): quien invita no firma por la invitada, ni nadie por otra persona, ni al nacer la invitación'
BEGIN;
  -- Sin RLS (0100): son las reglas del disparador para quien invita; con RLS la
  -- empresa y la universidad dueñas ya no escriben (INV-15c, INV-17c).
  RESET ROLE;
  SELECT pg_temp.soy(:'AGRI', '');
  SELECT pg_temp.persona(:'RODRIGO');
  -- I10: de Agrícola a UBB, enviada y en plazo. Su dueña intenta anotarle una respuesta.
  SELECT pg_temp.debe_rechazarlo(
           pg_temp.intento_con_motivo('UPDATE collaboration_invitation SET ' || pg_temp.responde('aceptada', 'invitada', :'RODRIGO') || format(' WHERE id = %L', :'I10')),
           'collaboration_invitation_lado_de_quien_responde', 'INV-20a',
           'quien invita no escribe «invitada»: no anota una respuesta haciéndola pasar por la de la otra parte') AS resultado;
  SELECT pg_temp.debe_rechazarlo(
           pg_temp.intento_con_motivo(format('UPDATE collaboration_invitation SET status = ''aceptada'', responded_at = now() WHERE id = %L', :'I10')),
           'collaboration_invitation_lado_de_quien_responde', 'INV-20b',
           'ni la anota sin decir de qué lado viene: una respuesta sin atribuir no entra') AS resultado;
  SELECT pg_temp.debe_rechazarlo(
           pg_temp.intento_con_motivo('UPDATE collaboration_invitation SET ' || pg_temp.responde('aceptada', 'quien_invita', :'CARLA') || format(' WHERE id = %L', :'I10')),
           'collaboration_invitation_responde_la_persona_de_la_sesion', 'INV-20c',
           'ni a nombre de otra persona: la que la registra es la de la sesión') AS resultado;
  SELECT pg_temp.persona('');
  SELECT pg_temp.debe_rechazarlo(
           pg_temp.intento_con_motivo('UPDATE collaboration_invitation SET ' || pg_temp.responde('aceptada', 'quien_invita', :'RODRIGO') || format(' WHERE id = %L', :'I10')),
           'collaboration_invitation_responde_la_persona_de_la_sesion', 'INV-20d',
           'ni sin identidad en la sesión') AS resultado;
  SELECT pg_temp.persona(:'RODRIGO');
  -- Decir quién respondió sin responder tampoco: las dos columnas van atadas al estado.
  SELECT pg_temp.debe_rechazarlo(
           pg_temp.intento_con_motivo(format('UPDATE collaboration_invitation SET responded_side = ''quien_invita'', responded_by = %L WHERE id = %L', :'RODRIGO', :'I10')),
           'collaboration_invitation_respuesta_atribuida', 'INV-20e',
           'una invitación que sigue enviada no lleva escrito quién respondió') AS resultado;
  -- Hasta la 0098 aquí iba «EL LADO QUE DEBE PASAR: la anota como lo que es»
  -- —quien invita, con su persona—. Desde la 0098 (I-19, #357) ni así: una
  -- invitación a otra organización la responde ella.
  SELECT pg_temp.debe_rechazarlo(
           pg_temp.intento_con_motivo('UPDATE collaboration_invitation SET ' || pg_temp.responde('rechazada', 'quien_invita', :'RODRIGO')
                                      || format(', response_note = ''Lo confirmaron por correo.'' WHERE id = %L', :'I10')),
           'collaboration_invitation_solo_responde_la_invitada', 'INV-20f',
           'ni como lo que es —quien invita, con su persona—: una invitación a otra organización la responde la invitada (0098)') AS resultado;

  -- AL NACER. El INSERT admite una invitación ya respondida desde la 0014, y
  -- también queda atribuida: sólo a quien la crea.
  SELECT pg_temp.debe_rechazarlo(
           pg_temp.intento_con_motivo(format(
             'INSERT INTO collaboration_invitation (organization_id, candidate_id, status, sent_by, expires_at, responded_at, responded_side, responded_by) VALUES (%L, %L, ''aceptada'', %L, now() + interval ''14 days'', now(), ''invitada'', %L)',
             :'AGRI', :'C12', :'RODRIGO', :'RODRIGO')),
           'collaboration_invitation_lado_de_quien_responde', 'INV-20h',
           'una invitación no nace «aceptada por la invitada»: quien la crea sólo puede firmar como quien invita') AS resultado;
  SELECT pg_temp.debe_rechazarlo(
           pg_temp.intento_con_motivo(format(
             'INSERT INTO collaboration_invitation (organization_id, candidate_id, status, sent_by, expires_at, responded_at, responded_side, responded_by) VALUES (%L, %L, ''aceptada'', %L, now() + interval ''14 days'', now(), ''quien_invita'', %L)',
             :'AGRI', :'C12', :'RODRIGO', :'CARLA')),
           'collaboration_invitation_responde_la_persona_de_la_sesion', 'INV-20i',
           'ni nace respondida a nombre de otra persona') AS resultado;

  -- EL LADO QUE DEBE PASAR de quien invita, desde la 0098: la invitación que
  -- UBB se hace a sí misma (IU2, sobre su desafío DU), en plazo.
  SELECT pg_temp.soy(:'UBB', '');
  INSERT INTO collaboration_invitation (id, organization_id, candidate_id, sent_by, expires_at)
  VALUES (:'IU2', :'UBB', :'CU', :'CARLA', now() + interval '14 days');
  -- Ni con una identidad INVENTADA, aunque la sesión diga que es ésa y la
  -- sentencia coincida: la persona es una fila de `vt_identity` (clave foránea).
  SELECT pg_temp.persona('99999999-9999-4999-8999-999999999999');
  SELECT set_config('vt.inv20m', pg_temp.intento_con_motivo('UPDATE collaboration_invitation SET '
                || pg_temp.responde('aceptada', 'quien_invita', '99999999-9999-4999-8999-999999999999')
                || format(' WHERE id = %L', :'IU2')), true) AS "una identidad que no existe";
  SELECT CASE current_setting('vt.inv20m')
    WHEN 'rechazado 23503 collaboration_invitation_responded_by_fkey'
      THEN 'PASA  INV-20m (ni con una identidad que no existe: la persona que responde es una fila de vt_identity)'
    ELSE 'FALLA INV-20m (entró una respuesta a nombre de una identidad que no existe, o no la rechazó su clave foránea ['
         || current_setting('vt.inv20m') || '])' END AS resultado;
  SELECT pg_temp.persona(:'CARLA');
  WITH anotada AS (
    UPDATE collaboration_invitation
       SET status = 'rechazada', responded_at = now(), response_note = 'Lo confirmaron por correo.',
           responded_side = 'quien_invita', responded_by = :'CARLA'
     WHERE id = :'IU2' RETURNING status, responded_side, responded_by)
  SELECT CASE WHEN (SELECT count(*) FROM anotada WHERE status = 'rechazada'
                       AND responded_side = 'quien_invita' AND responded_by = :'CARLA') = 1
    THEN 'PASA  INV-20n (quien se invitó a sí misma la responde como lo que es: quien invita, con su persona)'
    ELSE 'FALLA INV-20n (una organización no pudo responder la invitación que se hizo a sí misma con su lado y su persona)' END AS resultado;

  -- Reabrirla dejando escrito quién la respondió, no: al volver a «enviada» la
  -- atribución se borra con la respuesta, o no se vuelve.
  SELECT pg_temp.debe_rechazarlo(
           pg_temp.intento_con_motivo(format('UPDATE collaboration_invitation SET status = ''enviada'', responded_at = NULL, response_note = NULL WHERE id = %L', :'IU2')),
           'collaboration_invitation_respuesta_atribuida', 'INV-20g',
           'no queda una invitación enviada con una respuesta atribuida colgando') AS resultado;

  -- Y tras los intentos: de C12 sigue UNA invitación, I10, enviada y sin
  -- respuesta (ninguno de los intentos de quien invita entró); e IU2 tiene la
  -- única respuesta que entró, con su atribución.
  SELECT pg_temp.soy(:'AGRI', '');
  SELECT set_config('vt.inv20j_c12', (SELECT count(*)::text FROM collaboration_invitation WHERE candidate_id = :'C12'), true);
  SELECT set_config('vt.inv20j_i10', (SELECT count(*)::text FROM collaboration_invitation
                                        WHERE id = :'I10' AND status = 'enviada' AND responded_at IS NULL
                                          AND responded_side IS NULL AND responded_by IS NULL), true);
  SELECT pg_temp.soy(:'UBB', '');
  SELECT CASE WHEN current_setting('vt.inv20j_c12') = '1' AND current_setting('vt.inv20j_i10') = '1'
               AND (SELECT count(*) FROM collaboration_invitation
                     WHERE id = :'IU2' AND status = 'rechazada' AND response_note = 'Lo confirmaron por correo.'
                       AND responded_side = 'quien_invita' AND responded_by = :'CARLA') = 1
    THEN 'PASA  INV-20j (de C12 queda una sola invitación, sin respuesta; y la invitación a sí misma, rechazada y atribuida a quien la respondió)'
    ELSE 'FALLA INV-20j (algún intento dejó una invitación de más, respondió I10, o cambió quién respondió IU2)' END AS resultado;
  SET ROLE vt_app_runtime;
COMMIT;

-- EL DOMINIO DEL LADO, SIN EL DISPARADOR. En operación normal a `responded_side`
-- no puede llegar un tercer valor: el disparador sólo deja pasar los dos, y por
-- eso ningún caso de arriba toca el CHECK `collaboration_invitation_responded_side_check`
-- (medido: quitarlo dejaba la suite entera en PASA). Pero un disparador no corre
-- siempre —una restauración con `--disable-triggers`, una carga que lo apague
-- para rellenar—, y entonces lo único que sigue cerrando el dominio es ese CHECK.
-- Se mide así: sin el rol de la aplicación (que no puede apagar un disparador),
-- con ÉSE apagado y en una transacción que se deshace.
\echo 'INV-20k — con el disparador de la respuesta apagado (una restauración, una carga) el lado sigue siendo uno de dos: lo guarda el CHECK'
RESET ROLE;
BEGIN;
  ALTER TABLE collaboration_invitation DISABLE TRIGGER collaboration_invitation_la_invitada_solo_responde;
  -- La premisa: el disparador NO corre. Cambiarle el lado a una respondida es
  -- lo que él rechaza (INV-18i); si aquí entra, es que de verdad está apagado.
  SELECT set_config('vt.inv20k_premisa', pg_temp.intento_con_motivo(format(
           'UPDATE collaboration_invitation SET responded_side = ''invitada'' WHERE id = %L', :'IU2')), true)
         AS "premisa: sin el disparador, cambiar a un lado válido entra";
  SELECT set_config('vt.inv20k_ataque', pg_temp.intento_con_motivo(format(
           'UPDATE collaboration_invitation SET responded_side = ''otra_parte'' WHERE id = %L', :'IU2')), true)
         AS "el ataque: un lado que no existe";
  SELECT CASE
    WHEN current_setting('vt.inv20k_premisa') <> 'aceptado'
      THEN 'FALLA INV-20k (la premisa no se cumple [' || current_setting('vt.inv20k_premisa') || ']: el disparador no quedó apagado y el caso no mide el CHECK)'
    WHEN current_setting('vt.inv20k_ataque') = 'rechazado 23514 collaboration_invitation_responded_side_check'
      THEN 'PASA  INV-20k (sin el disparador, un lado que no es ni invitada ni quien_invita lo rechaza el CHECK)'
    ELSE 'FALLA INV-20k (sin el disparador entró un lado que no existe, o lo rechazó otra cosa [' || current_setting('vt.inv20k_ataque') || '])' END AS resultado;
ROLLBACK;
BEGIN;
  -- Deshecho: el disparador vuelve a estar encendido y la fila como quedó en INV-20j.
  -- Sigue sin RLS: desde la 0100 UBB, dueña, ni llega al disparador.
  SELECT pg_temp.soy(:'UBB', '');
  SELECT pg_temp.debe_rechazarlo(
           pg_temp.intento_con_motivo(format('UPDATE collaboration_invitation SET responded_side = ''invitada'' WHERE id = %L', :'IU2')),
           'collaboration_invitation_solo_se_responde_la_pendiente', 'INV-20l',
           'el caso anterior se deshizo: el disparador vuelve a rechazar que se cambie el lado de una respondida') AS resultado;
COMMIT;
SET ROLE vt_app_runtime;

-- ---------------------------------------------------------------------------
-- Q-5 del CONTRA (#343, 13-10-2026). La hora de la respuesta sólo se le exigía a
-- la invitada. Por SQL, la organización que invita anotaba una respuesta fechada
-- treinta días atrás —antes de haber enviado la invitación— o en el futuro, y
-- entraba (medido por el CONTRA sobre la 0089: «aceptado» las dos). La 0089 ya
-- estaba integrada, así que lo corrige una migración nueva, la 0094: redefine
-- la función del disparador, y `responded_at` pasa a ser el `now()` de la
-- transacción para las DOS partes, también en una invitación que nace
-- respondida. Sobre la 0089 sola estos casos dan 4 FALLA (INV-21a, b, c y d), y
-- los cuatro que fijan la igualdad exacta (INV-21h a k), otras 4.
\echo 'INV-21 — LA HORA DE LA RESPUESTA ES LA DE LA TRANSACCIÓN, TAMBIÉN PARA QUIEN INVITA (Q-5): ni atrás, ni adelante, ni sin hora, ni al nacer, ni por un microsegundo'
BEGIN;
  -- Sin RLS (0100): la hora es regla del disparador para cualquier dueña que escriba.
  RESET ROLE;
  SELECT pg_temp.soy(:'AGRI', '');
  SELECT pg_temp.persona(:'RODRIGO');
  -- I11: de Agrícola a UBB, enviada y en plazo. Todo lo demás va en regla: su
  -- lado y su persona. Lo único que cambia es la hora. Cada intento se DESHACE
  -- después de su veredicto: si uno entrara, no le taparía el sitio al siguiente.
  SAVEPOINT ataque;
  SELECT pg_temp.debe_rechazarlo(
           pg_temp.intento_con_motivo(format('UPDATE collaboration_invitation SET status = ''aceptada'', responded_at = now() - interval ''30 days'', responded_side = ''quien_invita'', responded_by = %L WHERE id = %L', :'RODRIGO', :'I11')),
           'collaboration_invitation_respuesta_con_su_hora', 'INV-21a',
           'quien invita no fecha la respuesta treinta días atrás') AS resultado;
  ROLLBACK TO ataque;
  SAVEPOINT ataque;
  SELECT pg_temp.debe_rechazarlo(
           pg_temp.intento_con_motivo(format('UPDATE collaboration_invitation SET status = ''aceptada'', responded_at = now() + interval ''30 days'', responded_side = ''quien_invita'', responded_by = %L WHERE id = %L', :'RODRIGO', :'I11')),
           'collaboration_invitation_respuesta_con_su_hora', 'INV-21b',
           'ni en el futuro') AS resultado;
  ROLLBACK TO ataque;
  SAVEPOINT ataque;
  SELECT pg_temp.debe_rechazarlo(
           pg_temp.intento_con_motivo(format('UPDATE collaboration_invitation SET status = ''rechazada'', responded_side = ''quien_invita'', responded_by = %L WHERE id = %L', :'RODRIGO', :'I11')),
           'collaboration_invitation_respuesta_con_su_hora', 'INV-21c',
           'ni la anota sin hora: lo rechaza el disparador, antes que el CHECK de la 0014') AS resultado;
  ROLLBACK TO ataque;
  -- Y al NACER: si no, bastaría insertarla ya respondida para fecharla cuando se quisiera.
  SAVEPOINT ataque;
  SELECT pg_temp.debe_rechazarlo(
           pg_temp.intento_con_motivo(format(
             'INSERT INTO collaboration_invitation (organization_id, candidate_id, status, sent_by, expires_at, responded_at, responded_side, responded_by) VALUES (%L, %L, ''aceptada'', %L, now() + interval ''14 days'', now() - interval ''30 days'', ''quien_invita'', %L)',
             :'AGRI', :'C12', :'RODRIGO', :'RODRIGO')),
           'collaboration_invitation_respuesta_con_su_hora', 'INV-21d',
           'ni nace respondida con otra hora que la de su transacción') AS resultado;
  ROLLBACK TO ataque;

  -- LA REGLA ES LA IGUALDAD, SIN TOLERANCIA (segundo CONTRA, H-2, 13-10-2026).
  -- Los cuatro casos de arriba atacan con treinta días, o sin hora: los pasa
  -- igual una función que admita «más o menos una hora», «al nacer, más o menos
  -- un día» o «cualquier hora entre now() y el reloj» (medido: con las tres, 119
  -- de 119). Estos cuatro la fijan, para quien invita, al responder y al nacer:
  --   · `clock_timestamp()`, el reloj de pared: es «ahora» para cualquiera, y
  --     cae después del inicio de la transacción. Es lo que escribiría un API
  --     que fechara por su cuenta;
  --   · `now() - interval '1 microsecond'`: lo más cerca de `now()` que cabe en
  --     un timestamptz sin serlo.
  -- La pausa separa el reloj del inicio de la transacción aunque la máquina
  -- vaya muy rápida: sin ella, `clock_timestamp()` podría, en teoría, valer lo
  -- mismo que `now()`, y el ataque sería una respuesta legítima.
  SELECT pg_sleep(0.05);
  SAVEPOINT ataque;
  SELECT pg_temp.debe_rechazarlo(
           pg_temp.intento_con_motivo(format('UPDATE collaboration_invitation SET status = ''aceptada'', responded_at = clock_timestamp(), responded_side = ''quien_invita'', responded_by = %L WHERE id = %L', :'RODRIGO', :'I11')),
           'collaboration_invitation_respuesta_con_su_hora', 'INV-21h',
           'ni con el reloj de pared, clock_timestamp(): la hora es la de la transacción, no «más o menos ahora»') AS resultado;
  ROLLBACK TO ataque;
  SAVEPOINT ataque;
  SELECT pg_temp.debe_rechazarlo(
           pg_temp.intento_con_motivo(format('UPDATE collaboration_invitation SET status = ''aceptada'', responded_at = now() - interval ''1 microsecond'', responded_side = ''quien_invita'', responded_by = %L WHERE id = %L', :'RODRIGO', :'I11')),
           'collaboration_invitation_respuesta_con_su_hora', 'INV-21i',
           'ni un microsegundo antes: la regla es la igualdad, sin tolerancia') AS resultado;
  ROLLBACK TO ataque;
  SAVEPOINT ataque;
  SELECT pg_temp.debe_rechazarlo(
           pg_temp.intento_con_motivo(format(
             'INSERT INTO collaboration_invitation (organization_id, candidate_id, status, sent_by, expires_at, responded_at, responded_side, responded_by) VALUES (%L, %L, ''aceptada'', %L, now() + interval ''14 days'', clock_timestamp(), ''quien_invita'', %L)',
             :'AGRI', :'C12', :'RODRIGO', :'RODRIGO')),
           'collaboration_invitation_respuesta_con_su_hora', 'INV-21j',
           'ni nace respondida con el reloj de pared') AS resultado;
  ROLLBACK TO ataque;
  SAVEPOINT ataque;
  SELECT pg_temp.debe_rechazarlo(
           pg_temp.intento_con_motivo(format(
             'INSERT INTO collaboration_invitation (organization_id, candidate_id, status, sent_by, expires_at, responded_at, responded_side, responded_by) VALUES (%L, %L, ''aceptada'', %L, now() + interval ''14 days'', now() - interval ''1 microsecond'', ''quien_invita'', %L)',
             :'AGRI', :'C12', :'RODRIGO', :'RODRIGO')),
           'collaboration_invitation_respuesta_con_su_hora', 'INV-21k',
           'ni nace respondida un microsegundo antes') AS resultado;
  ROLLBACK TO ataque;

  -- Tras los ocho intentos, I11 sigue enviada y C12 con su única invitación.
  SELECT CASE WHEN (SELECT count(*) FROM collaboration_invitation
                     WHERE id = :'I11' AND status = 'enviada' AND responded_at IS NULL
                       AND responded_side IS NULL AND responded_by IS NULL) = 1
               AND (SELECT count(*) FROM collaboration_invitation WHERE candidate_id = :'C12') = 1
    THEN 'PASA  INV-21e (tras los ocho intentos la invitación sigue enviada, y no nació ninguna de más)'
    ELSE 'FALLA INV-21e (algún intento de fechar la respuesta dejó huella)' END AS resultado;
  SET ROLE vt_app_runtime;
COMMIT;

-- EL PLAZO, TAMBIÉN PARA QUIEN INVITA (I-19, 0096, #357). Hasta la 0096 éste
-- era un LÍMITE DECLARADO de la 0094: a la organización que invita la base no
-- le pedía el plazo, y por SQL anotaba «aceptada» una invitación enviada que ya
-- había vencido; con eso la invitada pasaba a leer el desafío. El caso lo
-- fijaba como «así está» para que cambiarlo fuera un acto deliberado: lo cambió
-- la 0096. Ahora la base lo rechaza por la misma restricción que a la invitada,
-- y la invitada sigue sin leer el desafío. Los ataques de alrededor —alargar o
-- acortar el plazo en la misma sentencia, nacer respondida y vencida— están en
-- `m04-solo-en-plazo-y-despues-del-envio.sql`. Va en una transacción que se
-- deshace.
\echo 'INV-21f — EL PLAZO TAMBIÉN PARA QUIEN INVITA (I-19, 0096): por SQL no anota «aceptada» una vencida, y la invitada no pasa a leer el desafío'
\set IV '13430000-0000-4000-8000-0000000000e1'
BEGIN;
  SELECT pg_temp.soy(:'UNACH', 'invitacion');
  SELECT set_config('vt.inv21e_antes', (SELECT count(*)::text FROM challenge WHERE id = :'D3'), true) AS "antes: ¿UnACh lee D3?";
  -- Sin RLS (0100): como en INV-21a; la invitada lee después con su rol.
  RESET ROLE;
  SELECT pg_temp.soy(:'AGRI', '');
  SELECT pg_temp.persona(:'RODRIGO');
  -- Una invitación a UnACh sobre D3, enviada hace veinte días y vencida hace seis.
  INSERT INTO collaboration_invitation (id, organization_id, candidate_id, status, sent_by, sent_at, expires_at)
  VALUES (:'IV', :'AGRI', :'C31', 'enviada', :'RODRIGO', now() - interval '20 days', now() - interval '6 days');
  SELECT set_config('vt.inv21e', pg_temp.intento_con_motivo(
           'UPDATE collaboration_invitation SET ' || pg_temp.responde('aceptada', 'quien_invita', :'RODRIGO') || format(' WHERE id = %L', :'IV')), true)
         AS "quien invita anota aceptada la vencida";
  SET ROLE vt_app_runtime;
  SELECT pg_temp.soy(:'UNACH', 'invitacion');
  SELECT CASE WHEN current_setting('vt.inv21e_antes') = '0'
               AND current_setting('vt.inv21e') = 'rechazado 23514 collaboration_invitation_no_se_responde_vencida'
               AND (SELECT count(*) FROM challenge WHERE id = :'D3') = 0
    THEN 'PASA  INV-21f (por SQL quien invita ya no anota «aceptada» una invitación vencida: la rechaza collaboration_invitation_no_se_responde_vencida, y la invitada sigue sin leer el desafío)'
    ELSE 'FALLA INV-21f (quien invita respondió una vencida, o la rechazó otra cosa, o la invitada pasó a leer el desafío [antes leía: ' || current_setting('vt.inv21e_antes') || ' · anotar la vencida: ' || current_setting('vt.inv21e') || '])' END AS resultado;
ROLLBACK;

-- LA HORA, SIN EL DISPARADOR. En operación normal una respuesta sin hora la
-- rechaza el disparador (INV-21c). Si no corre —una restauración, una carga—,
-- lo que sigue impidiéndola es el CHECK de la 0014,
-- `collaboration_invitation_respuesta_coherente`. Como en INV-20k: sin el rol
-- de la aplicación, con ÉSE apagado y en una transacción que se deshace.
\echo 'INV-21g — con el disparador de la respuesta apagado, una respuesta sin hora la sigue rechazando el CHECK de la 0014'
RESET ROLE;
BEGIN;
  ALTER TABLE collaboration_invitation DISABLE TRIGGER collaboration_invitation_la_invitada_solo_responde;
  -- La premisa: el disparador NO corre. Una respuesta fechada treinta días
  -- ADELANTE es lo que él rechaza (INV-21b); si aquí entra, es que está apagado.
  -- Hasta la 0096 la premisa usaba treinta días ATRÁS; desde la 0096 ésa la
  -- rechaza además el CHECK `collaboration_invitation_respondida_despues_de_enviada`
  -- (es anterior al envío), y la premisa dejaría de medir el disparador.
  SELECT set_config('vt.inv21f_premisa', pg_temp.intento_con_motivo(format(
           'UPDATE collaboration_invitation SET status = ''aceptada'', responded_at = now() + interval ''30 days'', responded_side = ''quien_invita'', responded_by = %L WHERE id = %L', :'RODRIGO', :'I11')), true)
         AS "premisa: sin el disparador, la fechada adelante entra";
  SELECT set_config('vt.inv21f_ataque', pg_temp.intento_con_motivo(format(
           'UPDATE collaboration_invitation SET status = ''rechazada'', responded_at = NULL WHERE id = %L', :'I11')), true)
         AS "el ataque: respondida y sin hora";
  SELECT CASE
    WHEN current_setting('vt.inv21f_premisa') <> 'aceptado'
      THEN 'FALLA INV-21g (la premisa no se cumple [' || current_setting('vt.inv21f_premisa') || ']: el disparador no quedó apagado y el caso no mide el CHECK)'
    WHEN current_setting('vt.inv21f_ataque') = 'rechazado 23514 collaboration_invitation_respuesta_coherente'
      THEN 'PASA  INV-21g (sin el disparador, una invitación respondida sin hora la rechaza el CHECK de la 0014)'
    ELSE 'FALLA INV-21g (sin el disparador entró una respuesta sin hora, o la rechazó otra cosa [' || current_setting('vt.inv21f_ataque') || '])' END AS resultado;
ROLLBACK;
SET ROLE vt_app_runtime;
