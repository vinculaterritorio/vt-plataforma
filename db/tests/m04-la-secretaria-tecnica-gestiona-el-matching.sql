-- m04-la-secretaria-tecnica-gestiona-el-matching.sql — suite de ATAQUE de la
-- migración 0095 (#351): la Secretaría Técnica gestiona el matching de los
-- desafíos PUBLICADOS de su región. Acceso aditivo: no se le quita nada a la
-- empresa dueña.
--
-- Decisión del dueño (13-10-2026, L-214): el matching de un desafío admisible
-- y enviado a matching por su empresa lo inicia y lo gestiona la Secretaría
-- Técnica (`organization.kind = 'operador'`). La 0095 se lo abre sólo si el API
-- declara `vt.alcance = 'matching'`, sólo sobre lo publicado, y sólo de las
-- organizaciones de su región (misma región si las dos la declaran: la regla
-- territorial de la 0081).
--
-- Se mide por los dos lados:
--   · lo que DEBE PASAR: el operador del alcance lee el desafío publicado y sus
--     candidatos, propone, pasa a lista corta, descarta e invita, y la
--     universidad invitada lee y responde esa invitación;
--   · lo que NO: sin alcance, con otro alcance, sin inquilino, un operador de
--     OTRA región, una universidad y una empresa ajena dan cero filas y sus
--     escrituras se rechazan; un borrador, uno en revisión, uno admisible sin
--     abrir y uno cerrado no se alcanzan; el operador no reescribe un candidato
--     ni firma por otra persona; RF-004 (P0) sigue en pie.
--   · y que la empresa dueña conservaba todo lo que podía (punto 5 de #351).
--     DESDE LA 0100 (#353, el corte) YA NO: la empresa sólo LEE su lista corta
--     y sus invitaciones, y no escribe nada. MAT-03d, MAT-09, MAT-16d, MAT-17h
--     y MAT-14d/e se reescribieron A PROPÓSITO para decir eso; lo demás de esta
--     suite —lo que hace la Secretaría Técnica— no cambió. Los dos candidatos
--     que «propuso Agrícola» en la partida (CE, CC) los planta el superusuario:
--     son historia anterior a la 0100, que la base conserva.
--   · H1 del concilio del 14-10-2026 (MAT-19, MAT-20): la invitación que envía
--     la Secretaría Técnica queda a nombre de la empresa, y aun así SÓLO
--     RESPONDE LA INVITADA (I-19, que la 0098 exige en la base): ni la empresa
--     ni la Secretaría Técnica responden por UBB. Si la invitada es la propia
--     empresa, la responde ella.
--   · y que la 0095 no reescribe nada compartido (MAT-14f a MAT-14h): con ella
--     RETENIDA, en producción llega después de la 0096 y la 0098, y un
--     comentario de tabla suyo pisaría el de ellas.
--
-- Requisitos: VT-M04-RF-001 a RF-007, VT-M04-RF-004 (P0), VT-M03-RF-008 (P0),
-- VT-SEC-TEN-001, VT-SEC-TEN-004.
--
-- Se ejecuta como `vt_app_runtime` (sin superusuario y sin BYPASSRLS) sobre la
-- base con el seed de desarrollo. Lo único que hace el superusuario, antes de
-- bajar de rol, es lo que la aplicación no deja hacer a una organización: crear
-- un operador de otra región, declarar las regiones y un nodo de la taxonomía
-- común. Lo demás pasa por las políticas, cada organización con su inquilino.
--
-- Imprime un veredicto por caso, como fila de resultado, con un identificador
-- ÚNICO por caso. Una sola FALLA, o un ERROR suelto, bloquea. La línea de abajo
-- la lee el juez (`scripts/juzgar-suite-sql.mjs`): con menos casos de los que
-- declara, la suite está en rojo aunque no haya ninguna FALLA. Al añadir casos
-- el número SUBE; no se baja sin decir en el commit qué caso se quitó.

-- juez: al menos 122 PASA

\set ON_ERROR_STOP on
-- Los mensajes del motor en su idioma de origen: los rechazos de RLS no nombran
-- ninguna restricción y se comparan por el mensaje.
SET lc_messages = 'C';

\set UNACH   '00000000-0000-4000-8000-000000000001'
\set ST      '00000000-0000-4000-8000-000000000002'
\set ANDES   '00000000-0000-4000-8000-000000000003'
\set AGRI    '00000000-0000-4000-8000-000000000004'
\set UBB     '00000000-0000-4000-8000-000000000005'
\set MARIA   '00000000-0000-4000-8000-000000000031'
\set RODRIGO '00000000-0000-4000-8000-000000000032'
\set CARLA   '00000000-0000-4000-8000-000000000033'
-- Un operador de OTRA región, que sólo existe en esta suite.
\set OP2     '09510000-0000-4000-8000-0000000000b2'
-- Una universidad, una empresa y un organismo del Estado de la MISMA región
-- que la ST y Agrícola (MAT-21). Las del seed no declaran región, y entonces
-- la regla territorial las deja fuera aunque la de tipo faltara: medido el
-- 14-10-2026, quitar `kind = 'operador'` de la 0095 dejaba la suite en verde.
\set UNI2    '09510000-0000-4000-8000-0000000000b3'
\set EMP2    '09510000-0000-4000-8000-0000000000b4'
\set EST2    '09510000-0000-4000-8000-0000000000b5'

-- Capacidades: K1 y K3 de UnACh, K2 de UBB (todas compartidas con el ecosistema).
\set K1 '09510000-0000-4000-8000-0000000000a1'
\set K2 '09510000-0000-4000-8000-0000000000a2'
\set K3 '09510000-0000-4000-8000-0000000000a3'
-- K4: de UBB, compartida. KI: de UnACh, INSTITUCIONAL (no compartida).
-- KS y KSE: de la propia Secretaría Técnica, institucional y compartida.
\set K4  '09510000-0000-4000-8000-0000000000a4'
\set KI  '09510000-0000-4000-8000-0000000000a5'
\set KS  '09510000-0000-4000-8000-0000000000a6'
\set KSE '09510000-0000-4000-8000-0000000000a7'
-- CS: candidato de la ST con su capacidad compartida. CA: de Agrícola, con hora propia.
\set CS '09510000-0000-4000-8000-000000000c05'
\set CA '09510000-0000-4000-8000-000000000c06'
\set IS '09510000-0000-4000-8000-000000000f05'
-- Un desafío publicado de ANDES, que NO declara región, y un operador SIN región.
\set PA  '09510000-0000-4000-8000-000000000d1a'
\set OP0 '09510000-0000-4000-8000-0000000000b0'
-- Desafíos de Agrícola. P1 y P2: publicados. PC: publicado y luego cerrado.
-- B: borrador. R: enviado a revisión. A: admisible, que Agrícola no abrió.
\set N1 '09510000-0000-4000-8000-0000000000e1'
\set P1 '09510000-0000-4000-8000-000000000d01'
\set P2 '09510000-0000-4000-8000-000000000d02'
\set PC '09510000-0000-4000-8000-000000000d0c'
\set B  '09510000-0000-4000-8000-000000000d0b'
\set R  '09510000-0000-4000-8000-000000000d0e'
\set A  '09510000-0000-4000-8000-000000000d0a'
-- Candidatos. CE: lo propone Agrícola en P1. CC: de Agrícola en PC. CO: lo
-- propone la Secretaría Técnica en P1. CP: también, y nunca va a lista corta
-- por su mano. CQ: de la Secretaría Técnica en P2, que después se cierra.
\set CE '09510000-0000-4000-8000-000000000c0e'
\set CC '09510000-0000-4000-8000-000000000c0c'
\set CO '09510000-0000-4000-8000-000000000c01'
\set CP '09510000-0000-4000-8000-000000000c02'
\set CQ '09510000-0000-4000-8000-000000000c03'
-- Invitaciones.
\set IO '09510000-0000-4000-8000-000000000f01'
\set IP '09510000-0000-4000-8000-000000000f02'
\set IQ '09510000-0000-4000-8000-000000000f03'
\set TAX '09510000-0000-4000-8000-0000000000aa'
-- KA: de la propia Agrícola, compartida. CK: la propone la ST en P1, e IK es
-- la invitación que la ST envía por ella: Agrícola es ahí la invitada (MAT-20).
\set KA '09510000-0000-4000-8000-0000000000a8'
\set CK '09510000-0000-4000-8000-000000000c07'
\set IK '09510000-0000-4000-8000-000000000f07'

-- De INVOCADOR y creadas antes de bajar de rol: lo que ejecutan lo ejecuta
-- `vt_app_runtime`, con su RLS. `intento_con_motivo` devuelve 'aceptado',
-- 'cero' (la sentencia no tocó ninguna fila: RLS la dejó fuera de alcance) o
-- POR QUÉ se rechazó:
--     'rechazado <SQLSTATE> <restricción>'   si el error nombra una restricción
--     'rechazado <SQLSTATE> «<mensaje>»'     si no la nombra (un permiso, RLS)
-- Son los ayudantes de `m04-la-invitada-lee-y-responde.sql`: cada suite entra
-- por la entrada estándar y no puede incluir a otra.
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

-- Fija quién pregunta: organización, alcance y persona de la sesión. Vacío =
-- sin declarar. Dura lo que la transacción, como en el API.
CREATE FUNCTION pg_temp.soy(p_org text, p_alcance text, p_persona text) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('vt.organization_id', p_org, true);
  PERFORM set_config('vt.alcance', p_alcance, true);
  PERFORM set_config('vt.identity_id', p_persona, true);
END
$$;

-- El veredicto de un ATAQUE: PASA sólo si lo rechazó ESO. Si entró, o si lo
-- tumbó otra cosa, FALLA y dice cuál.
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

-- Lo que debe ENTRAR: PASA sólo con 'aceptado'. 'cero' es una FALLA.
CREATE FUNCTION pg_temp.debe_entrar(p_motivo text, p_caso text, p_que text) RETURNS text
LANGUAGE sql AS $$
  SELECT CASE
    WHEN p_motivo = 'aceptado' THEN 'PASA  ' || p_caso || ' (' || p_que || ')'
    ELSE 'FALLA ' || p_caso || ' (debía entrar y quedó [' || p_motivo || '] — ' || p_que || ')'
  END
$$;

-- Lo que debe quedar FUERA DE ALCANCE en silencio: PASA sólo con 'cero'. Un
-- error aquí sería otra cosa que RLS, y 'aceptado' sería el defecto.
CREATE FUNCTION pg_temp.debe_no_alcanzar(p_motivo text, p_caso text, p_que text) RETURNS text
LANGUAGE sql AS $$
  SELECT CASE
    WHEN p_motivo = 'cero' THEN 'PASA  ' || p_caso || ' (' || p_que || ')'
    ELSE 'FALLA ' || p_caso || ' (debía quedar fuera de alcance [cero] y quedó [' || p_motivo || '] — ' || p_que || ')'
  END
$$;

-- El ESTADO en que quedó algo: PASA sólo si lo visto es lo esperado, entero.
CREATE FUNCTION pg_temp.debe_quedar(p_visto text, p_esperado text, p_caso text, p_que text) RETURNS text
LANGUAGE sql AS $$
  SELECT CASE
    WHEN p_visto IS NOT DISTINCT FROM p_esperado
      THEN 'PASA  ' || p_caso || ' (' || p_que || ')'
    ELSE 'FALLA ' || p_caso || ' (quedó [' || COALESCE(p_visto, 'sin fila') || '] y debía quedar [' || p_esperado || '] — ' || p_que || ')'
  END
$$;

-- Lo que una organización alcanza de Agrícola, en una línea comparable:
-- desafíos, candidatos e invitaciones.
CREATE FUNCTION pg_temp.alcance_sobre_agricola() RETURNS text
LANGUAGE sql AS $$
  SELECT 'desafios=' || (SELECT count(*) FROM challenge WHERE organization_id = '00000000-0000-4000-8000-000000000004')
      || ' candidatos=' || (SELECT count(*) FROM match_candidate WHERE organization_id = '00000000-0000-4000-8000-000000000004')
      || ' invitaciones=' || (SELECT count(*) FROM collaboration_invitation WHERE organization_id = '00000000-0000-4000-8000-000000000004')
$$;

-- Un candidato y una invitación, para compararlos enteros.
CREATE FUNCTION pg_temp.candidato(p_id text) RETURNS text
LANGUAGE sql AS $$
  SELECT 'org=' || organization_id || ' desafio=' || challenge_id || ' status=' || status
      || ' propuso=' || COALESCE(created_by::text, 'nadie')
      || ' lista_corta=' || COALESCE(shortlisted_by::text, 'nadie')
    FROM match_candidate WHERE id = p_id::uuid
$$;

CREATE FUNCTION pg_temp.invitacion(p_id text) RETURNS text
LANGUAGE sql AS $$
  SELECT 'org=' || organization_id || ' invitada=' || invited_organization_id || ' desafio=' || challenge_id
      || ' status=' || status || ' envio=' || COALESCE(sent_by::text, 'nadie')
    FROM collaboration_invitation WHERE id = p_id::uuid
$$;

-- Un INSERT de candidato como lo escribe el API, con una cosa cambiable.
CREATE FUNCTION pg_temp.proponer(p_id text, p_org text, p_desafio text, p_capacidad text,
                                 p_estado text, p_autor text) RETURNS text
LANGUAGE sql AS $$
  SELECT format(
    'INSERT INTO match_candidate (id, organization_id, challenge_id, capability_id, origin, rationale, status, shortlisted_by, shortlisted_at, created_by) '
    'VALUES (%L, %L, %L, %L, ''manual'', ''Fundamento suficiente para discutirlo.'', %L, %s, %s, %L)',
    p_id, p_org, p_desafio, p_capacidad, p_estado,
    CASE WHEN p_estado = 'en_shortlist' THEN quote_literal(p_autor) ELSE 'NULL' END,
    CASE WHEN p_estado = 'en_shortlist' THEN 'now()' ELSE 'NULL' END,
    p_autor)
$$;

-- Lo que la aplicación no deja hacer a una organización, como superusuario.
INSERT INTO organization (id, legal_name, kind, region) VALUES
  (:'OP2', 'Secretaría Técnica de prueba (0095)', 'operador', 'Biobío'),
  (:'OP0', 'Secretaría Técnica sin región (0095)', 'operador', NULL),
  (:'UNI2', 'Universidad de Ñuble de prueba (0095)', 'universidad', 'Ñuble'),
  (:'EMP2', 'Empresa de Ñuble de prueba (0095)', 'empresa', 'Ñuble'),
  (:'EST2', 'Organismo del Estado de Ñuble de prueba (0095)', 'estado', 'Ñuble');
-- La ST y Agrícola declaran la misma región. Andes NO declara ninguna: por
-- D-13.4 (0093) nadie gestiona su matching.
UPDATE organization SET region = 'Ñuble' WHERE id IN (:'ST', :'AGRI');
UPDATE organization SET region = NULL WHERE id = :'ANDES';
-- Capacidades que una organización no registraría por las rutas (la ST no es
-- universidad): se plantan como superusuario.
INSERT INTO capability (id, organization_id, subject_type, title, visibility, created_by) VALUES
  (:'K4',  :'UBB',   'organizacion', 'Laboratorio de logistica (0095)',   'ecosistema',    :'CARLA'),
  (:'KI',  :'UNACH', 'organizacion', 'Grupo interno de UnACh (0095)',     'institucional', :'MARIA'),
  (:'KS',  :'ST',    'organizacion', 'Mesa tecnica interna (0095)',       'institucional', :'MARIA'),
  (:'KSE', :'ST',    'organizacion', 'Mesa tecnica regional (0095)',      'ecosistema',    :'MARIA'),
  (:'KA',  :'AGRI',  'organizacion', 'Planta piloto de Agricola (0095)',  'ecosistema',    :'RODRIGO');
INSERT INTO capability_taxonomy (id, code, label) VALUES (:'TAX', 'MAT-351', 'Poscosecha (0095)');

SET ROLE vt_app_runtime;

-- ---------------------------------------------------------------------------
\echo '-- Partida: capacidades compartidas y seis desafíos de Agrícola en cinco estados'
BEGIN;
  SELECT pg_temp.soy(:'UNACH', '', '');
  INSERT INTO capability (id, organization_id, subject_type, title, visibility, created_by) VALUES
    (:'K1', :'UNACH', 'organizacion', 'Laboratorio de poscosecha (0095)', 'ecosistema', :'MARIA'),
    (:'K3', :'UNACH', 'organizacion', 'Grupo de agroindustria (0095)',    'ecosistema', :'MARIA');
  SELECT pg_temp.soy(:'UBB', '', '');
  INSERT INTO capability (id, organization_id, subject_type, title, visibility, created_by)
  VALUES (:'K2', :'UBB', 'organizacion', 'Centro de biomateriales (0095)', 'ecosistema', :'CARLA');

  SELECT pg_temp.soy(:'AGRI', '', '');
  INSERT INTO need (id, organization_id, created_by, title) VALUES (:'N1', :'AGRI', :'RODRIGO', 'Se pierde fruta (0095)');
  INSERT INTO challenge (id, organization_id, need_id, created_by, title, objective, scope) VALUES
    (:'P1', :'AGRI', :'N1', :'RODRIGO', 'Frio en poscosecha',    'Reducir la perdida',  'Packing'),
    (:'P2', :'AGRI', NULL,  :'RODRIGO', 'Logistica de despacho', 'Ordenar el despacho', 'Bodega'),
    (:'PC', :'AGRI', NULL,  :'RODRIGO', 'Riego tecnificado',     'Bajar el consumo',    'Predio'),
    (:'B',  :'AGRI', NULL,  :'RODRIGO', 'Borrador sin enviar',   'Objetivo escrito',    'Alcance'),
    (:'R',  :'AGRI', NULL,  :'RODRIGO', 'En revision',           'Objetivo escrito',    'Alcance'),
    (:'A',  :'AGRI', NULL,  :'RODRIGO', 'Admisible sin abrir',   'Objetivo escrito',    'Alcance');
  UPDATE challenge SET status = 'submitted', updated_at = now() WHERE id IN (:'P1', :'P2', :'PC', :'R', :'A');
COMMIT;
BEGIN;
  SELECT pg_temp.soy(:'ST', 'admisibilidad', :'MARIA');
  UPDATE challenge SET status = 'admissible', reviewed_by = :'MARIA', reviewed_at = now(), updated_at = now()
   WHERE id IN (:'P1', :'P2', :'PC', :'A');
COMMIT;
BEGIN;
  SELECT pg_temp.soy(:'AGRI', '', '');
  UPDATE challenge SET status = 'published', visibility = 'ecosystem', sent_to_matching_at = now(), updated_at = now()
   WHERE id IN (:'P1', :'P2', :'PC');
  INSERT INTO challenge_taxonomy (challenge_id, taxonomy_id, organization_id, added_by)
  VALUES (:'P1', :'TAX', :'AGRI', :'RODRIGO');
  -- Dos candidatos que propuso Agrícola ANTES de la 0100: CE en P1 y CC en PC;
  -- luego Agrícola cierra PC. Desde la 0100 la empresa ya no propone (MAT-09f):
  -- se plantan sin RLS, con su inquilino.
  RESET ROLE;
  INSERT INTO match_candidate (id, organization_id, challenge_id, capability_id, origin, rationale, created_by) VALUES
    (:'CE', :'AGRI', :'P1', :'K1', 'manual', 'Tienen camara de frio experimental.', :'RODRIGO'),
    (:'CC', :'AGRI', :'PC', :'K2', 'manual', 'Podrian medir humedad en el predio.', :'RODRIGO');
  SET ROLE vt_app_runtime;
  UPDATE challenge SET status = 'closed', closed_at = now(), closed_by = :'RODRIGO',
         closure_reason = 'Resuelto con un proveedor local.', updated_at = now()
   WHERE id = :'PC';
COMMIT;

BEGIN;
  -- Andes, sin región, también publica uno. La admisibilidad (0081) no exige
  -- región; el matching sí (D-13.4).
  SELECT pg_temp.soy(:'ANDES', '', '');
  INSERT INTO challenge (id, organization_id, created_by, title, objective, scope)
  VALUES (:'PA', :'ANDES', :'RODRIGO', 'Desafio de Andes', 'Objetivo escrito', 'Alcance');
  UPDATE challenge SET status = 'submitted', updated_at = now() WHERE id = :'PA';
COMMIT;
BEGIN;
  SELECT pg_temp.soy(:'ST', 'admisibilidad', :'MARIA');
  UPDATE challenge SET status = 'admissible', reviewed_by = :'MARIA', reviewed_at = now(), updated_at = now()
   WHERE id = :'PA';
COMMIT;
BEGIN;
  SELECT pg_temp.soy(:'ANDES', '', '');
  UPDATE challenge SET status = 'published', visibility = 'ecosystem', sent_to_matching_at = now(), updated_at = now()
   WHERE id = :'PA';
COMMIT;

-- ---------------------------------------------------------------------------
\echo 'MAT-01 — sin el alcance de matching, nada cambia para nadie (fallo seguro)'
BEGIN;
  SELECT pg_temp.soy(:'ST', '', :'MARIA');
  SELECT pg_temp.debe_quedar(pg_temp.alcance_sobre_agricola(), 'desafios=0 candidatos=0 invitaciones=0',
         'MAT-01a', 'la Secretaría Técnica sin alcance: nada de Agrícola') AS resultado;
  SELECT pg_temp.soy(:'ST', 'admisibilidad', :'MARIA');
  SELECT pg_temp.debe_quedar(
           (SELECT count(*) FROM match_candidate)::text || '/' || (SELECT count(*) FROM collaboration_invitation)::text,
           '0/0', 'MAT-01b', 'con el alcance de ADMISIBILIDAD sigue sin candidatos ni invitaciones: son dos alcances') AS resultado;
  SELECT pg_temp.soy(:'ST', 'invitacion', :'MARIA');
  SELECT pg_temp.debe_quedar(pg_temp.alcance_sobre_agricola(), 'desafios=0 candidatos=0 invitaciones=0',
         'MAT-01c', 'con el alcance de INVITACIÓN tampoco') AS resultado;
  SELECT pg_temp.soy(:'ST', 'plataforma', :'MARIA');
  SELECT pg_temp.debe_quedar(pg_temp.alcance_sobre_agricola(), 'desafios=0 candidatos=0 invitaciones=0',
         'MAT-01d', 'ni con el de plataforma') AS resultado;
  SELECT pg_temp.soy('', 'matching', :'MARIA');
  SELECT pg_temp.debe_quedar(pg_temp.alcance_sobre_agricola(), 'desafios=0 candidatos=0 invitaciones=0',
         'MAT-01e', 'alcance de matching SIN inquilino: cero') AS resultado;
  SELECT pg_temp.soy(:'ST', '', :'MARIA');
  SELECT pg_temp.debe_rechazarlo_por(
           pg_temp.intento_con_motivo(pg_temp.proponer(:'CO', :'AGRI', :'P1', :'K2', 'propuesto', :'MARIA')),
           '42501 «new row violates row-level security policy for table "match_candidate"»', 'MAT-01f',
           'sin alcance la Secretaría Técnica no propone en el desafío de Agrícola') AS resultado;
COMMIT;

-- ---------------------------------------------------------------------------
\echo 'MAT-02 — con el alcance, la Secretaría Técnica lee lo PUBLICADO y nada más'
BEGIN;
  SELECT pg_temp.soy(:'ST', 'matching', :'MARIA');
  SELECT pg_temp.debe_quedar(
           (SELECT string_agg(title, ',' ORDER BY title) FROM challenge WHERE organization_id = :'AGRI'),
           'Frio en poscosecha,Logistica de despacho', 'MAT-02a',
           'lee los dos publicados; ni el borrador, ni el enviado, ni el admisible sin abrir, ni el cerrado') AS resultado;
  SELECT pg_temp.debe_quedar(
           (SELECT string_agg(id::text, ',') FROM match_candidate WHERE organization_id = :'AGRI'),
           :'CE', 'MAT-02b', 'lee el candidato del publicado, no el del cerrado') AS resultado;
  SELECT pg_temp.debe_quedar(
           (SELECT count(*) FROM challenge_taxonomy WHERE challenge_id = :'P1')::text, '1', 'MAT-02c',
           'lee la clasificación del publicado: con ella se puntúan las compatibles') AS resultado;
  SELECT pg_temp.debe_quedar(
           (SELECT count(*) FROM need WHERE organization_id = :'AGRI')::text || '/'
             || (SELECT count(*) FROM audit_event WHERE organization_id = :'AGRI')::text,
           '0/0', 'MAT-02d', 'el alcance de matching no abre la necesidad ni la bitácora de Agrícola') AS resultado;
  SELECT pg_temp.soy(:'ST', '', :'MARIA');
  SELECT pg_temp.debe_quedar(
           (SELECT count(*) FROM challenge_taxonomy WHERE challenge_id = :'P1')::text, '0', 'MAT-02e',
           'sin alcance, la clasificación vuelve a ser sólo de Agrícola') AS resultado;
COMMIT;

-- ---------------------------------------------------------------------------
\echo 'MAT-03 — la Secretaría Técnica PROPONE: nace propuesto, de Agrícola y a nombre de quien actúa'
BEGIN;
  SELECT pg_temp.soy(:'ST', 'matching', :'MARIA');
  SELECT pg_temp.debe_entrar(
           pg_temp.intento_con_motivo(pg_temp.proponer(:'CO', :'AGRI', :'P1', :'K2', 'propuesto', :'MARIA')),
           'MAT-03a', 'propone la capacidad de UBB en el desafío publicado de Agrícola') AS resultado;
  SELECT pg_temp.debe_entrar(
           pg_temp.intento_con_motivo(pg_temp.proponer(:'CP', :'AGRI', :'P1', :'K3', 'propuesto', :'MARIA')),
           'MAT-03b', 'y otra, que no pasará por su lista corta') AS resultado;
  SELECT pg_temp.debe_entrar(
           pg_temp.intento_con_motivo(pg_temp.proponer(:'CQ', :'AGRI', :'P2', :'K2', 'propuesto', :'MARIA')),
           'MAT-03c', 'y una en el otro publicado') AS resultado;
COMMIT;
BEGIN;
  SELECT pg_temp.soy(:'AGRI', '', '');
  -- #353 (0100). Hasta la 0100: «Agrícola lo ve sin alcance: es SUYO». Desde
  -- el corte la empresa no ve un PROPUESTO (L-214: «Lista corta e
  -- invitaciones»); lo ve cuando pasa a la lista corta (MAT-05h).
  -- `sin fila` escrito, no NULL: con NULL esperado el veredicto de FALLA sería
  -- NULL entero y el juez no lo vería (medido al escribirlo).
  SELECT pg_temp.debe_quedar(COALESCE(pg_temp.candidato(:'CO'), 'sin fila'), 'sin fila',
           'MAT-03d', 'Agrícola NO ve el candidato mientras está propuesto, ni por su id (0100)') AS resultado;
COMMIT;

\echo 'MAT-04 — lo que la Secretaría Técnica NO propone'
BEGIN;
  SELECT pg_temp.soy(:'ST', 'matching', :'MARIA');
  SELECT pg_temp.debe_rechazarlo_por(
           pg_temp.intento_con_motivo(pg_temp.proponer(gen_random_uuid()::text, :'AGRI', :'B', :'K2', 'propuesto', :'MARIA')),
           '42501 «new row violates row-level security policy for table "match_candidate"»', 'MAT-04a',
           'en un borrador') AS resultado;
  SELECT pg_temp.debe_rechazarlo_por(
           pg_temp.intento_con_motivo(pg_temp.proponer(gen_random_uuid()::text, :'AGRI', :'R', :'K2', 'propuesto', :'MARIA')),
           '42501 «new row violates row-level security policy for table "match_candidate"»', 'MAT-04b',
           'en uno enviado a revisión') AS resultado;
  SELECT pg_temp.debe_rechazarlo_por(
           pg_temp.intento_con_motivo(pg_temp.proponer(gen_random_uuid()::text, :'AGRI', :'A', :'K2', 'propuesto', :'MARIA')),
           '42501 «new row violates row-level security policy for table "match_candidate"»', 'MAT-04c',
           'en uno admisible que la empresa todavía no abrió a matching (RF-008)') AS resultado;
  SELECT pg_temp.debe_rechazarlo_por(
           pg_temp.intento_con_motivo(pg_temp.proponer(gen_random_uuid()::text, :'AGRI', :'PC', :'K1', 'propuesto', :'MARIA')),
           '42501 «new row violates row-level security policy for table "match_candidate"»', 'MAT-04d',
           'en uno cerrado') AS resultado;
  SELECT pg_temp.debe_rechazarlo_por(
           pg_temp.intento_con_motivo(pg_temp.proponer(gen_random_uuid()::text, :'AGRI', :'P2', :'K1', 'en_shortlist', :'MARIA')),
           '42501 «new row violates row-level security policy for table "match_candidate"»', 'MAT-04e',
           'un candidato no nace en lista corta: ponerlo ahí es otro acto (RF-004)') AS resultado;
  SELECT pg_temp.debe_rechazarlo_por(
           pg_temp.intento_con_motivo(pg_temp.proponer(gen_random_uuid()::text, :'AGRI', :'P2', :'K1', 'propuesto', :'RODRIGO')),
           '42501 «new row violates row-level security policy for table "match_candidate"»', 'MAT-04f',
           'no propone a nombre de otra persona') AS resultado;
  -- El par desafío-organización: P1 es de Agrícola, no de Andes.
  SELECT pg_temp.debe_rechazarlo_por(
           pg_temp.intento_con_motivo(pg_temp.proponer(gen_random_uuid()::text, :'ANDES', :'P1', :'K1', 'propuesto', :'MARIA')),
           '42501 «new row violates row-level security policy for table "match_candidate"»', 'MAT-04g',
           'no cuelga un candidato de Andes del desafío de Agrícola (candidato cruzado)') AS resultado;
  SELECT pg_temp.soy(:'ST', 'matching', '');
  SELECT pg_temp.debe_rechazarlo_por(
           pg_temp.intento_con_motivo(pg_temp.proponer(gen_random_uuid()::text, :'AGRI', :'P2', :'K1', 'propuesto', :'MARIA')),
           '42501 «new row violates row-level security policy for table "match_candidate"»', 'MAT-04h',
           'sin persona en la sesión no propone') AS resultado;
COMMIT;

-- ---------------------------------------------------------------------------
\echo 'MAT-05 — la Secretaría Técnica pasa a LISTA CORTA con su sello, y no reescribe'
BEGIN;
  SELECT pg_temp.soy(:'ST', 'matching', :'MARIA');
  SELECT pg_temp.debe_entrar(
           pg_temp.intento_con_motivo(format(
             'UPDATE match_candidate SET status = ''en_shortlist'', shortlisted_by = %L, shortlisted_at = now(), updated_at = now() WHERE id = %L',
             :'MARIA', :'CO')),
           'MAT-05a', 'pone en lista corta el candidato que propuso') AS resultado;
  SELECT pg_temp.debe_entrar(
           pg_temp.intento_con_motivo(format(
             'UPDATE match_candidate SET status = ''en_shortlist'', shortlisted_by = %L, shortlisted_at = now(), updated_at = now() WHERE id = %L',
             :'MARIA', :'CQ')),
           'MAT-05b', 'y el del otro publicado') AS resultado;
  SELECT pg_temp.debe_quedar(pg_temp.candidato(:'CO'),
           'org=' || :'AGRI' || ' desafio=' || :'P1' || ' status=en_shortlist propuso=' || :'MARIA' || ' lista_corta=' || :'MARIA',
           'MAT-05c', 'el sello de la lista corta es la persona que actuó') AS resultado;
  SELECT pg_temp.debe_rechazarlo_por(
           pg_temp.intento_con_motivo(format(
             'UPDATE match_candidate SET status = ''en_shortlist'', shortlisted_by = %L, shortlisted_at = now(), updated_at = now() WHERE id = %L',
             :'RODRIGO', :'CE')),
           '42501 «new row violates row-level security policy for table "match_candidate"»', 'MAT-05d',
           'no estampa la lista corta a nombre de otra persona') AS resultado;
  SELECT pg_temp.debe_rechazarlo_por(
           pg_temp.intento_con_motivo(format(
             'UPDATE match_candidate SET rationale = ''Otro fundamento escrito por la ST.'' WHERE id = %L', :'CE')),
           '23514 match_candidate_quien_gestiona_no_lo_reescribe', 'MAT-05e',
           'no reescribe el fundamento que puso la empresa') AS resultado;
  SELECT pg_temp.debe_rechazarlo_por(
           pg_temp.intento_con_motivo(format(
             'UPDATE match_candidate SET capability_id = %L WHERE id = %L', :'K2', :'CE')),
           '23514 match_candidate_quien_gestiona_no_lo_reescribe', 'MAT-05f',
           'ni cambia la capacidad') AS resultado;
  SELECT pg_temp.debe_rechazarlo_por(
           pg_temp.intento_con_motivo(format(
             'UPDATE match_candidate SET organization_id = %L WHERE id = %L', :'ANDES', :'CE')),
           '23514 match_candidate_quien_gestiona_no_lo_reescribe', 'MAT-05g',
           'ni lo cambia de organización') AS resultado;
COMMIT;
BEGIN;
  SELECT pg_temp.soy(:'AGRI', '', '');
  SELECT pg_temp.debe_quedar(pg_temp.candidato(:'CO'),
           'org=' || :'AGRI' || ' desafio=' || :'P1' || ' status=en_shortlist propuso=' || :'MARIA' || ' lista_corta=' || :'MARIA',
           'MAT-05h', 'en la lista corta Agrícola ya lo ve sin alcance: es SUYO, y dice quién lo propuso y quién lo pasó (0100)') AS resultado;
COMMIT;

\echo 'MAT-06 — la Secretaría Técnica DESCARTA, y un descarte no se rehabilita'
BEGIN;
  SELECT pg_temp.soy(:'ST', 'matching', :'MARIA');
  SELECT pg_temp.debe_entrar(
           pg_temp.intento_con_motivo(format(
             'UPDATE match_candidate SET status = ''descartado'', discarded_reason = ''No calza con el alcance.'', updated_at = now() WHERE id = %L',
             :'CE')),
           'MAT-06a', 'descarta el candidato que propuso la empresa') AS resultado;
  SELECT pg_temp.debe_rechazarlo_por(
           pg_temp.intento_con_motivo(format(
             'UPDATE match_candidate SET status = ''en_shortlist'', discarded_reason = NULL, shortlisted_by = %L, shortlisted_at = now() WHERE id = %L',
             :'MARIA', :'CE')),
           '23514 match_candidate_quien_gestiona_solo_decide', 'MAT-06b',
           'un descartado no vuelve a la lista corta: se propone de nuevo') AS resultado;
  SELECT pg_temp.debe_rechazarlo_por(
           pg_temp.intento_con_motivo(format(
             'UPDATE match_candidate SET status = ''propuesto'', discarded_reason = NULL WHERE id = %L', :'CE')),
           '23514 match_candidate_quien_gestiona_solo_decide', 'MAT-06c',
           'ni vuelve a propuesto') AS resultado;
COMMIT;

-- ---------------------------------------------------------------------------
\echo 'MAT-07 — la Secretaría Técnica INVITA en nombre de Agrícola; RF-004 sigue en pie'
BEGIN;
  SELECT pg_temp.soy(:'ST', 'matching', :'MARIA');
  SELECT pg_temp.debe_entrar(
           pg_temp.intento_con_motivo(format(
             'INSERT INTO collaboration_invitation (id, organization_id, candidate_id, message, sent_by, expires_at) '
             'VALUES (%L, %L, %L, ''Nos interesa su centro.'', %L, now() + interval ''14 days'')',
             :'IO', :'AGRI', :'CO', :'MARIA')),
           'MAT-07a', 'invita al candidato que está en lista corta') AS resultado;
  SELECT pg_temp.debe_quedar(pg_temp.invitacion(:'IO'),
           'org=' || :'AGRI' || ' invitada=' || :'UBB' || ' desafio=' || :'P1' || ' status=enviada envio=' || :'MARIA',
           'MAT-07b', 'la invitación es de Agrícola, la sella el motor a UBB y la envía la persona que actuó') AS resultado;
  SELECT pg_temp.debe_entrar(
           pg_temp.intento_con_motivo(format(
             'INSERT INTO collaboration_invitation (id, organization_id, candidate_id, sent_by, expires_at) '
             'VALUES (%L, %L, %L, %L, now() + interval ''14 days'')',
             :'IQ', :'AGRI', :'CQ', :'MARIA')),
           'MAT-07c', 'e invita en el otro publicado') AS resultado;
  SELECT pg_temp.debe_rechazarlo_por(
           pg_temp.intento_con_motivo(format(
             'INSERT INTO collaboration_invitation (organization_id, candidate_id, sent_by, expires_at) '
             'VALUES (%L, %L, %L, now() + interval ''14 days'')',
             :'AGRI', :'CP', :'MARIA')),
           '23503 collaboration_invitation_candidato_en_shortlist', 'MAT-07d',
           'RF-004 (P0): no invita a un candidato que no está en lista corta') AS resultado;
  SELECT pg_temp.debe_rechazarlo_por(
           pg_temp.intento_con_motivo(format(
             'INSERT INTO collaboration_invitation (organization_id, candidate_id, sent_by, expires_at) '
             'VALUES (%L, %L, %L, now() + interval ''14 days'')',
             :'AGRI', :'CO', :'RODRIGO')),
           '42501 «new row violates row-level security policy for table "collaboration_invitation"»', 'MAT-07e',
           'no invita a nombre de otra persona') AS resultado;
  SELECT pg_temp.debe_rechazarlo_por(
           pg_temp.intento_con_motivo(format(
             'INSERT INTO collaboration_invitation (organization_id, candidate_id, sent_by, expires_at, status, responded_at, responded_side, responded_by) '
             'VALUES (%L, %L, %L, now() + interval ''14 days'', ''aceptada'', now(), ''quien_invita'', %L)',
             :'AGRI', :'CO', :'MARIA', :'MARIA')),
           '23514 collaboration_invitation_lado_de_quien_responde', 'MAT-07f',
           'no crea una invitación ya respondida en nombre de Agrícola') AS resultado;
  SELECT pg_temp.debe_no_alcanzar(
           pg_temp.intento_con_motivo(format(
             'UPDATE collaboration_invitation SET status = ''expirada'' WHERE id = %L', :'IO')),
           'MAT-07g', 'no actualiza una invitación: ni la caduca') AS resultado;
  SELECT pg_temp.debe_no_alcanzar(
           pg_temp.intento_con_motivo(format(
             'UPDATE collaboration_invitation SET status = ''aceptada'', responded_at = now(), responded_side = ''quien_invita'', responded_by = %L WHERE id = %L',
             :'MARIA', :'IO')),
           'MAT-07h', 'ni anota una respuesta en nombre de Agrícola (I-19: sólo responde la invitada)') AS resultado;
COMMIT;

-- ---------------------------------------------------------------------------
\echo 'MAT-19 — H1 del concilio: lo que la ST envía a nombre de Agrícola sólo lo responde la invitada (0098)'
BEGIN;
  -- Agrícola es, para la base, quien invita en IO (organization_id), aunque la
  -- envió la Secretaría Técnica. Hasta la 0096 eso le bastaba para anotar la
  -- respuesta de UBB. Cada intento va bien formado —su lado, su persona, la
  -- hora de la transacción, en plazo— y sólo lo rechaza la regla de la 0098.
  --
  -- #353 (0100). Desde el corte Agrícola, que no es operador, no tiene
  -- política de escritura sobre sus invitaciones: por la aplicación estos
  -- intentos ya no llegan al disparador (cero filas; MAT-19g). Para que
  -- MAT-19a/b/c sigan midiendo la regla de la 0098 —que es de la TABLA y vale
  -- para quien escriba— se intentan como superusuario con el inquilino de
  -- Agrícola: sin RLS, y con los mismos disparadores.
  RESET ROLE;
  SELECT pg_temp.soy(:'AGRI', '', :'RODRIGO');
  SELECT pg_temp.debe_rechazarlo_por(
           pg_temp.intento_con_motivo(format(
             'UPDATE collaboration_invitation SET status = ''aceptada'', responded_at = now(), responded_side = ''quien_invita'', responded_by = %L WHERE id = %L',
             :'RODRIGO', :'IO')),
           '23514 collaboration_invitation_solo_responde_la_invitada', 'MAT-19a',
           'Agrícola, a cuyo nombre la ST envió la invitación, no registra que UBB la aceptó') AS resultado;
  SELECT pg_temp.debe_rechazarlo_por(
           pg_temp.intento_con_motivo(format(
             'UPDATE collaboration_invitation SET status = ''rechazada'', responded_at = now(), responded_side = ''quien_invita'', responded_by = %L WHERE id = %L',
             :'RODRIGO', :'IO')),
           '23514 collaboration_invitation_solo_responde_la_invitada', 'MAT-19b',
           'ni que la rechazó') AS resultado;
  SELECT pg_temp.debe_rechazarlo_por(
           pg_temp.intento_con_motivo(format(
             'INSERT INTO collaboration_invitation (organization_id, candidate_id, sent_by, expires_at, status, responded_at, responded_side, responded_by) '
             'VALUES (%L, %L, %L, now() + interval ''14 days'', ''aceptada'', now(), ''quien_invita'', %L)',
             :'AGRI', :'CQ', :'RODRIGO', :'RODRIGO')),
           '23514 collaboration_invitation_solo_responde_la_invitada', 'MAT-19c',
           'ni inserta, para el candidato que puso la ST en lista corta, una invitación a UBB que nazca aceptada') AS resultado;
  SET ROLE vt_app_runtime;
  -- Y por la aplicación, desde la 0100: Agrícola ni llega a intentarlo.
  SELECT pg_temp.debe_no_alcanzar(
           pg_temp.intento_con_motivo(format(
             'UPDATE collaboration_invitation SET status = ''aceptada'', responded_at = now(), responded_side = ''quien_invita'', responded_by = %L WHERE id = %L',
             :'RODRIGO', :'IO')),
           'MAT-19g', 'por la aplicación, Agrícola no tiene escritura sobre IO: cero filas (0100)') AS resultado;
COMMIT;
BEGIN;
  -- La Secretaría Técnica no es la invitada: con ningún alcance la responde.
  SELECT pg_temp.soy(:'ST', 'invitacion', :'MARIA');
  SELECT pg_temp.debe_no_alcanzar(
           pg_temp.intento_con_motivo(format(
             'UPDATE collaboration_invitation SET status = ''aceptada'', responded_at = now(), responded_side = ''invitada'', responded_by = %L WHERE id = %L',
             :'MARIA', :'IO')),
           'MAT-19d', 'la ST, con el alcance de invitación, no la responde como invitada: no lo es') AS resultado;
  SELECT pg_temp.soy(:'ST', '', :'MARIA');
  SELECT pg_temp.debe_no_alcanzar(
           pg_temp.intento_con_motivo(format(
             'UPDATE collaboration_invitation SET status = ''aceptada'', responded_at = now(), responded_side = ''quien_invita'', responded_by = %L WHERE id = %L',
             :'MARIA', :'IO')),
           'MAT-19e', 'ni sin alcance, como si fuera suya') AS resultado;
COMMIT;
BEGIN;
  SELECT pg_temp.soy(:'AGRI', '', '');
  SELECT pg_temp.debe_quedar(
           (SELECT status || '/' || COALESCE(responded_side, 'sin lado') || '/'
                   || (SELECT count(*) FROM collaboration_invitation WHERE candidate_id = :'CQ')::text
              FROM collaboration_invitation WHERE id = :'IO'),
           'enviada/sin lado/1', 'MAT-19f',
           'IO sigue enviada y sin respuesta, y CQ conserva sólo la invitación de la ST: ningún intento dejó huella') AS resultado;
COMMIT;

\echo 'MAT-08 — la universidad invitada por la Secretaría Técnica lee y responde (0089 intacta)'
BEGIN;
  SELECT pg_temp.soy(:'UBB', 'invitacion', :'CARLA');
  SELECT pg_temp.debe_quedar(
           (SELECT count(*) FROM challenge WHERE id = :'P1')::text || '/'
             || (SELECT count(*) FROM collaboration_invitation WHERE id = :'IO')::text,
           '1/1', 'MAT-08a', 'UBB lee el desafío y la invitación que envió la Secretaría Técnica') AS resultado;
  SELECT pg_temp.debe_quedar(
           (SELECT count(*) FROM match_candidate)::text, '0', 'MAT-08b',
           'y sigue sin leer candidatos (0089, decisión C)') AS resultado;
  SELECT pg_temp.debe_entrar(
           pg_temp.intento_con_motivo(format(
             'UPDATE collaboration_invitation SET status = ''aceptada'', responded_at = now(), responded_side = ''invitada'', responded_by = %L WHERE id = %L',
             :'CARLA', :'IO')),
           'MAT-08c', 'y la acepta') AS resultado;
COMMIT;

-- ---------------------------------------------------------------------------
\echo 'MAT-09 — EL CORTE (0100, #353): la empresa dueña LEE su lista corta y sus invitaciones, y no escribe nada'
-- Hasta la 0100 este bloque decía «la empresa dueña conserva todo lo que podía
-- (punto 5 de #351)» y cada caso era un `debe_entrar`. Se reescribió A
-- PROPÓSITO con la decisión del dueño (L-214).
BEGIN;
  SELECT pg_temp.soy(:'AGRI', '', '');
  -- En P1 hay tres candidatos: CO en lista corta (con su invitación IO), CP
  -- propuesto y CE descartado. Agrícola ve uno.
  SELECT pg_temp.debe_quedar(
           (SELECT string_agg(id::text, ',' ORDER BY id) FROM match_candidate WHERE challenge_id = :'P1') || '/'
             || (SELECT count(*) FROM collaboration_invitation WHERE challenge_id = :'P1')::text,
           :'CO' || '/1', 'MAT-09a', 'Agrícola lee de P1 sólo el candidato en lista corta y su invitación: ni el propuesto ni el descartado') AS resultado;
  SELECT pg_temp.debe_no_alcanzar(
           pg_temp.intento_con_motivo(format(
             'UPDATE match_candidate SET rationale = ''Fundamento que reescribe la empresa.'', updated_at = now() WHERE id = %L', :'CP')),
           'MAT-09b', 'no reescribe el fundamento de un candidato propuesto, que ni ve') AS resultado;
  SELECT pg_temp.debe_no_alcanzar(
           pg_temp.intento_con_motivo(format(
             'UPDATE match_candidate SET status = ''en_shortlist'', shortlisted_by = %L, shortlisted_at = now(), updated_at = now() WHERE id = %L',
             :'RODRIGO', :'CP')),
           'MAT-09c', 'no pone en lista corta') AS resultado;
  SELECT pg_temp.debe_rechazarlo_por(
           pg_temp.intento_con_motivo(format(
             'INSERT INTO collaboration_invitation (id, organization_id, candidate_id, sent_by, expires_at) '
             'VALUES (%L, %L, %L, %L, now() + interval ''14 days'')',
             :'IP', :'AGRI', :'CO', :'RODRIGO')),
           '42501 «new row violates row-level security policy for table "collaboration_invitation"»', 'MAT-09d',
           'no invita, ni sobre el candidato que sí ve en su lista corta') AS resultado;
  SELECT pg_temp.debe_no_alcanzar(
           pg_temp.intento_con_motivo(format(
             'UPDATE collaboration_invitation SET status = ''expirada'' WHERE id = %L', :'IO')),
           'MAT-09e', 'no actualiza su invitación: ni la caduca') AS resultado;
  SELECT pg_temp.debe_rechazarlo_por(
           pg_temp.intento_con_motivo(format(
             'INSERT INTO match_candidate (id, organization_id, challenge_id, capability_id, origin, rationale, created_by) '
             'VALUES (%L, %L, %L, %L, ''manual'', ''Fundamento suficiente para discutirlo.'', %L)',
             gen_random_uuid(), :'AGRI', :'P1', :'K4', :'RODRIGO')),
           '42501 «new row violates row-level security policy for table "match_candidate"»', 'MAT-09f',
           'no propone') AS resultado;
  SELECT pg_temp.debe_no_alcanzar(
           pg_temp.intento_con_motivo(format(
             'UPDATE match_candidate SET status = ''descartado'', discarded_reason = ''Ya no nos sirve.'', shortlisted_by = NULL, shortlisted_at = NULL, updated_at = now() WHERE id = %L',
             :'CO')),
           'MAT-09g', 'ni descarta el candidato de su lista corta') AS resultado;
  SELECT pg_temp.debe_quedar(pg_temp.candidato(:'CO'),
           'org=' || :'AGRI' || ' desafio=' || :'P1' || ' status=en_shortlist propuso=' || :'MARIA' || ' lista_corta=' || :'MARIA',
           'MAT-09h', 'tras los intentos, CO sigue como lo dejó la Secretaría Técnica') AS resultado;
COMMIT;

-- ---------------------------------------------------------------------------
\echo 'MAT-15 — REGIÓN DECLARADA por las dos (D-13.4): sin región, nadie gestiona'
BEGIN;
  SELECT pg_temp.soy(:'ST', 'matching', :'MARIA');
  SELECT pg_temp.debe_quedar(
           (SELECT count(*) FROM challenge WHERE organization_id = :'ANDES')::text, '0', 'MAT-15a',
           'la ST de Ñuble no lee el desafío publicado de Andes, que no declara región') AS resultado;
  SELECT pg_temp.debe_rechazarlo_por(
           pg_temp.intento_con_motivo(pg_temp.proponer(gen_random_uuid()::text, :'ANDES', :'PA', :'K4', 'propuesto', :'MARIA')),
           '42501 «new row violates row-level security policy for table "match_candidate"»', 'MAT-15b',
           'ni propone en él') AS resultado;
  SELECT pg_temp.soy(:'OP0', 'matching', :'CARLA');
  SELECT pg_temp.debe_quedar(pg_temp.alcance_sobre_agricola(), 'desafios=0 candidatos=0 invitaciones=0',
         'MAT-15c', 'un operador SIN región no lee nada de Agrícola, que sí la declara') AS resultado;
  SELECT pg_temp.debe_rechazarlo_por(
           pg_temp.intento_con_motivo(pg_temp.proponer(gen_random_uuid()::text, :'AGRI', :'P1', :'K4', 'propuesto', :'CARLA')),
           '42501 «new row violates row-level security policy for table "match_candidate"»', 'MAT-15d',
           'ni propone') AS resultado;
  SELECT pg_temp.debe_quedar(
           (SELECT count(*) FROM challenge WHERE organization_id = :'ANDES')::text, '0', 'MAT-15e',
           'y tampoco lee a Andes: sin región en las dos, acceso cerrado') AS resultado;
COMMIT;

-- ---------------------------------------------------------------------------
\echo 'MAT-16 — lo que la ST propone o envía a nombre de Agrícola, Agrícola lo puede leer (H2)'
BEGIN;
  SELECT pg_temp.soy(:'ST', 'matching', :'MARIA');
  SELECT pg_temp.debe_rechazarlo_por(
           pg_temp.intento_con_motivo(pg_temp.proponer(gen_random_uuid()::text, :'AGRI', :'P1', :'KS', 'propuesto', :'MARIA')),
           '23514 match_candidate_capacidad_que_la_duena_no_lee', 'MAT-16a',
           'una capacidad PROPIA e institucional de la ST: Agrícola no la vería') AS resultado;
  SELECT pg_temp.debe_rechazarlo_por(
           pg_temp.intento_con_motivo(pg_temp.proponer(gen_random_uuid()::text, :'AGRI', :'P1', :'KI', 'propuesto', :'MARIA')),
           '23514 match_candidate_capacidad_que_la_duena_no_lee', 'MAT-16b',
           'ni la institucional de un tercero') AS resultado;
  SELECT pg_temp.debe_entrar(
           pg_temp.intento_con_motivo(pg_temp.proponer(:'CS', :'AGRI', :'P1', :'KSE', 'propuesto', :'MARIA')),
           'MAT-16c', 'una capacidad propia y COMPARTIDA sí entra: el conflicto operador-oferente sigue «sin regla por ahora»') AS resultado;
COMMIT;
BEGIN;
  SELECT pg_temp.soy(:'AGRI', '', '');
  -- #353 (0100). Mientras CS está propuesto Agrícola no lo ve (MAT-03d); lo
  -- que H2 asegura es que la CAPACIDAD la lee, para cuando llegue a su lista
  -- corta. Eso, con la capacidad cruzada, lo mide MAT-17i.
  SELECT pg_temp.debe_quedar(
           (SELECT count(*) FROM match_candidate WHERE id = :'CS')::text || '/'
             || (SELECT count(*) FROM capability WHERE id = :'KSE')::text,
           '0/1', 'MAT-16d', 'Agrícola no ve el propuesto, pero sí lee la capacidad por la que se propuso') AS resultado;
COMMIT;

\echo 'MAT-17 — la HORA la pone la base en el camino de la ST (H3)'
BEGIN;
  SELECT pg_temp.soy(:'ST', 'matching', :'MARIA');
  SELECT pg_temp.debe_rechazarlo_por(
           pg_temp.intento_con_motivo(format(
             'UPDATE match_candidate SET status = ''en_shortlist'', shortlisted_by = %L, shortlisted_at = ''2001-01-01'', updated_at = now() WHERE id = %L',
             :'MARIA', :'CS')),
           '23514 match_candidate_con_su_hora', 'MAT-17a', 'lista corta con una hora del pasado') AS resultado;
  SELECT pg_temp.debe_rechazarlo_por(
           pg_temp.intento_con_motivo(format(
             'UPDATE match_candidate SET status = ''en_shortlist'', shortlisted_by = %L, shortlisted_at = now(), updated_at = ''1999-01-01'' WHERE id = %L',
             :'MARIA', :'CS')),
           '23514 match_candidate_con_su_hora', 'MAT-17b', 'ni con updated_at del pasado') AS resultado;
  SELECT pg_temp.debe_rechazarlo_por(
           pg_temp.intento_con_motivo(format(
             'UPDATE match_candidate SET status = ''descartado'', discarded_reason = ''No calza.'', updated_at = ''1999-01-01'' WHERE id = %L',
             :'CS')),
           '23514 match_candidate_con_su_hora', 'MAT-17c', 'ni descarta con otra hora') AS resultado;
  SELECT pg_temp.debe_rechazarlo_por(
           pg_temp.intento_con_motivo(format(
             'INSERT INTO match_candidate (organization_id, challenge_id, capability_id, origin, rationale, created_by, created_at) '
             'VALUES (%L, %L, %L, ''manual'', ''Fundamento suficiente para discutirlo.'', %L, ''2001-01-01'')',
             :'AGRI', :'P1', :'K4', :'MARIA')),
           '23514 match_candidate_con_su_hora', 'MAT-17d', 'ni propone con otra hora') AS resultado;
  SELECT pg_temp.debe_entrar(
           pg_temp.intento_con_motivo(format(
             'UPDATE match_candidate SET status = ''en_shortlist'', shortlisted_by = %L, shortlisted_at = now(), updated_at = now() WHERE id = %L',
             :'MARIA', :'CS')),
           'MAT-17e', 'con la hora de la transacción, la lista corta entra') AS resultado;
  SELECT pg_temp.debe_rechazarlo_por(
           pg_temp.intento_con_motivo(format(
             'INSERT INTO collaboration_invitation (organization_id, candidate_id, sent_by, sent_at, expires_at) '
             'VALUES (%L, %L, %L, ''2001-01-01'', ''2001-01-02'')', :'AGRI', :'CS', :'MARIA')),
           '23514 collaboration_invitation_envio_con_su_hora', 'MAT-17f',
           'no envía una invitación fechada en el pasado, que nacería vencida') AS resultado;
  SELECT pg_temp.debe_rechazarlo_por(
           pg_temp.intento_con_motivo(format(
             'INSERT INTO collaboration_invitation (organization_id, candidate_id, sent_by, expires_at) '
             'VALUES (%L, %L, %L, now() - interval ''1 day'')', :'AGRI', :'CS', :'MARIA')),
           '23514 collaboration_invitation_envio_con_su_hora', 'MAT-17g',
           'ni una que vence antes de enviarse') AS resultado;
COMMIT;
BEGIN;
  -- Hasta la 0100: «la empresa dueña sigue con sus reglas de siempre (punto 5
  -- de #351)» y esta propuesta entraba. Desde el corte la empresa no propone:
  -- lo que la rechaza ya no es la hora (el disparador de la 0095 no la mira),
  -- es que la dueña no tiene política de inserción.
  SELECT pg_temp.soy(:'AGRI', '', '');
  SELECT pg_temp.debe_rechazarlo_por(
           pg_temp.intento_con_motivo(format(
             'INSERT INTO match_candidate (id, organization_id, challenge_id, capability_id, origin, rationale, created_by, created_at) '
             'VALUES (%L, %L, %L, %L, ''manual'', ''Fundamento suficiente para discutirlo.'', %L, ''2001-01-01'')',
             :'CA', :'AGRI', :'P1', :'K4', :'RODRIGO')),
           '42501 «new row violates row-level security policy for table "match_candidate"»', 'MAT-17h',
           'Agrícola ya no propone en lo suyo, con ninguna hora (0100)') AS resultado;
  -- H2 cumplido: lo que la ST propuso a su nombre (CS) y pasó a lista corta
  -- (MAT-17e), Agrícola lo ve CON su capacidad, como lo cruza su lista.
  SELECT pg_temp.debe_quedar(
           (SELECT count(*) FROM match_candidate mc JOIN capability k ON k.id = mc.capability_id WHERE mc.id = :'CS')::text,
           '1', 'MAT-17i', 'en la lista corta, Agrícola ve el candidato de la ST con su capacidad') AS resultado;
COMMIT;

\echo 'MAT-18 — invitar por una capacidad que dejó de compartirse (H2)'
BEGIN;
  SELECT pg_temp.soy(:'ST', '', '');
  UPDATE capability SET visibility = 'institucional', updated_at = now() WHERE id = :'KSE';
  SELECT pg_temp.soy(:'ST', 'matching', :'MARIA');
  SELECT pg_temp.debe_rechazarlo_por(
           pg_temp.intento_con_motivo(format(
             'INSERT INTO collaboration_invitation (id, organization_id, candidate_id, sent_by, expires_at) '
             'VALUES (%L, %L, %L, %L, now() + interval ''14 days'')', :'IS', :'AGRI', :'CS', :'MARIA')),
           '23514 collaboration_invitation_capacidad_que_la_duena_no_lee', 'MAT-18a',
           'la ST retiró su capacidad: ya no invita por ella a nombre de Agrícola') AS resultado;
  SELECT pg_temp.soy(:'ST', '', '');
  UPDATE capability SET visibility = 'ecosistema', updated_at = now() WHERE id = :'KSE';
  SELECT pg_temp.soy(:'ST', 'matching', :'MARIA');
  SELECT pg_temp.debe_entrar(
           pg_temp.intento_con_motivo(format(
             'INSERT INTO collaboration_invitation (id, organization_id, candidate_id, sent_by, expires_at) '
             'VALUES (%L, %L, %L, %L, now() + interval ''14 days'')', :'IS', :'AGRI', :'CS', :'MARIA')),
           'MAT-18b', 'compartida otra vez, la invitación entra') AS resultado;
COMMIT;

-- ---------------------------------------------------------------------------
\echo 'MAT-10 — un operador de OTRA región, con el alcance declarado: cero'
BEGIN;
  SELECT pg_temp.soy(:'OP2', 'matching', :'CARLA');
  SELECT pg_temp.debe_quedar(pg_temp.alcance_sobre_agricola(), 'desafios=0 candidatos=0 invitaciones=0',
         'MAT-10a', 'el operador del Biobío no lee nada de una empresa de Ñuble') AS resultado;
  SELECT pg_temp.debe_rechazarlo_por(
           pg_temp.intento_con_motivo(pg_temp.proponer(gen_random_uuid()::text, :'AGRI', :'P2', :'K1', 'propuesto', :'CARLA')),
           '42501 «new row violates row-level security policy for table "match_candidate"»', 'MAT-10b',
           'ni propone') AS resultado;
  SELECT pg_temp.debe_no_alcanzar(
           pg_temp.intento_con_motivo(format(
             'UPDATE match_candidate SET status = ''descartado'', discarded_reason = ''Fuera de mi region.'' WHERE id = %L', :'CQ')),
           'MAT-10c', 'ni descarta') AS resultado;
  SELECT pg_temp.debe_rechazarlo_por(
           pg_temp.intento_con_motivo(format(
             'INSERT INTO collaboration_invitation (organization_id, candidate_id, sent_by, expires_at) '
             'VALUES (%L, %L, %L, now() + interval ''14 days'')',
             :'AGRI', :'CQ', :'CARLA')),
           '23514 collaboration_invitation_candidato_legible', 'MAT-10d',
           'ni invita: el candidato no es legible para él') AS resultado;
COMMIT;

\echo 'MAT-11 — una UNIVERSIDAD con el alcance de matching declarado: cero'
BEGIN;
  SELECT pg_temp.soy(:'UNACH', 'matching', :'MARIA');
  SELECT pg_temp.debe_quedar(pg_temp.alcance_sobre_agricola(), 'desafios=0 candidatos=0 invitaciones=0',
         'MAT-11a', 'declararlo desde una universidad no abre nada: no es operador') AS resultado;
  SELECT pg_temp.debe_rechazarlo_por(
           pg_temp.intento_con_motivo(pg_temp.proponer(gen_random_uuid()::text, :'AGRI', :'P2', :'K2', 'propuesto', :'MARIA')),
           '42501 «new row violates row-level security policy for table "match_candidate"»', 'MAT-11b',
           'ni propone') AS resultado;
  SELECT pg_temp.debe_no_alcanzar(
           pg_temp.intento_con_motivo(format(
             'UPDATE match_candidate SET status = ''descartado'', discarded_reason = ''No es mio.'' WHERE id = %L', :'CQ')),
           'MAT-11c', 'ni descarta') AS resultado;
COMMIT;

\echo 'MAT-12 — una EMPRESA AJENA con el alcance de matching declarado: cero'
BEGIN;
  SELECT pg_temp.soy(:'ANDES', 'matching', :'RODRIGO');
  SELECT pg_temp.debe_quedar(pg_temp.alcance_sobre_agricola(), 'desafios=0 candidatos=0 invitaciones=0',
         'MAT-12a', 'otra empresa no lee el matching de Agrícola') AS resultado;
  SELECT pg_temp.debe_rechazarlo_por(
           pg_temp.intento_con_motivo(pg_temp.proponer(gen_random_uuid()::text, :'AGRI', :'P2', :'K2', 'propuesto', :'RODRIGO')),
           '42501 «new row violates row-level security policy for table "match_candidate"»', 'MAT-12b',
           'ni propone a nombre de Agrícola') AS resultado;
  SELECT pg_temp.debe_no_alcanzar(
           pg_temp.intento_con_motivo(format(
             'UPDATE match_candidate SET status = ''descartado'', discarded_reason = ''No es mio.'' WHERE id = %L', :'CQ')),
           'MAT-12c', 'ni descarta') AS resultado;
COMMIT;

-- ---------------------------------------------------------------------------
\echo 'MAT-21 — en la MISMA región declarada, quien no es operador no gestiona (la regla de tipo, sola)'
BEGIN;
  SELECT pg_temp.soy(:'UNI2', 'matching', :'CARLA');
  SELECT pg_temp.debe_quedar(pg_temp.alcance_sobre_agricola(), 'desafios=0 candidatos=0 invitaciones=0',
         'MAT-21a', 'una universidad de Ñuble, con el alcance declarado, no lee nada de Agrícola, de Ñuble') AS resultado;
  SELECT pg_temp.debe_rechazarlo_por(
           pg_temp.intento_con_motivo(pg_temp.proponer(gen_random_uuid()::text, :'AGRI', :'P2', :'K1', 'propuesto', :'CARLA')),
           '42501 «new row violates row-level security policy for table "match_candidate"»', 'MAT-21b',
           'ni propone') AS resultado;
  SELECT pg_temp.debe_no_alcanzar(
           pg_temp.intento_con_motivo(format(
             'UPDATE match_candidate SET status = ''descartado'', discarded_reason = ''No es mio.'', updated_at = now() WHERE id = %L', :'CQ')),
           'MAT-21c', 'ni descarta') AS resultado;
  SELECT pg_temp.debe_rechazarlo_por(
           pg_temp.intento_con_motivo(format(
             'INSERT INTO collaboration_invitation (organization_id, candidate_id, sent_by, expires_at) '
             'VALUES (%L, %L, %L, now() + interval ''14 days'')', :'AGRI', :'CQ', :'CARLA')),
           '23514 collaboration_invitation_candidato_legible', 'MAT-21d',
           'ni invita: el candidato no es legible para ella') AS resultado;

  SELECT pg_temp.soy(:'EMP2', 'matching', :'RODRIGO');
  SELECT pg_temp.debe_quedar(pg_temp.alcance_sobre_agricola(), 'desafios=0 candidatos=0 invitaciones=0',
         'MAT-21e', 'otra empresa de Ñuble tampoco lee el matching de Agrícola') AS resultado;
  SELECT pg_temp.debe_rechazarlo_por(
           pg_temp.intento_con_motivo(pg_temp.proponer(gen_random_uuid()::text, :'AGRI', :'P2', :'K1', 'propuesto', :'RODRIGO')),
           '42501 «new row violates row-level security policy for table "match_candidate"»', 'MAT-21f',
           'ni propone a nombre de Agrícola') AS resultado;
  SELECT pg_temp.debe_no_alcanzar(
           pg_temp.intento_con_motivo(format(
             'UPDATE match_candidate SET status = ''descartado'', discarded_reason = ''No es mio.'', updated_at = now() WHERE id = %L', :'CQ')),
           'MAT-21g', 'ni descarta') AS resultado;
  SELECT pg_temp.debe_rechazarlo_por(
           pg_temp.intento_con_motivo(format(
             'INSERT INTO collaboration_invitation (organization_id, candidate_id, sent_by, expires_at) '
             'VALUES (%L, %L, %L, now() + interval ''14 days'')', :'AGRI', :'CQ', :'RODRIGO')),
           '23514 collaboration_invitation_candidato_legible', 'MAT-21h',
           'ni invita') AS resultado;

  SELECT pg_temp.soy(:'EST2', 'matching', :'MARIA');
  SELECT pg_temp.debe_quedar(pg_temp.alcance_sobre_agricola(), 'desafios=0 candidatos=0 invitaciones=0',
         'MAT-21i', 'un organismo del Estado de Ñuble (el gobierno regional observa, no gestiona: #331) no lee nada') AS resultado;
  SELECT pg_temp.debe_rechazarlo_por(
           pg_temp.intento_con_motivo(pg_temp.proponer(gen_random_uuid()::text, :'AGRI', :'P2', :'K1', 'propuesto', :'MARIA')),
           '42501 «new row violates row-level security policy for table "match_candidate"»', 'MAT-21j',
           'ni propone') AS resultado;
  SELECT pg_temp.debe_no_alcanzar(
           pg_temp.intento_con_motivo(format(
             'UPDATE match_candidate SET status = ''descartado'', discarded_reason = ''No es mio.'', updated_at = now() WHERE id = %L', :'CQ')),
           'MAT-21k', 'ni descarta') AS resultado;
  SELECT pg_temp.debe_rechazarlo_por(
           pg_temp.intento_con_motivo(format(
             'INSERT INTO collaboration_invitation (organization_id, candidate_id, sent_by, expires_at) '
             'VALUES (%L, %L, %L, now() + interval ''14 days'')', :'AGRI', :'CQ', :'MARIA')),
           '23514 collaboration_invitation_candidato_legible', 'MAT-21l',
           'ni invita') AS resultado;
COMMIT;

-- ---------------------------------------------------------------------------
\echo 'MAT-13 — cerrado el desafío, la Secretaría Técnica deja de alcanzarlo'
BEGIN;
  SELECT pg_temp.soy(:'AGRI', '', '');
  UPDATE challenge SET status = 'closed', closed_at = now(), closed_by = :'RODRIGO',
         closure_reason = 'Ya encontramos con quien trabajar.', updated_at = now()
   WHERE id = :'P2';
COMMIT;
BEGIN;
  SELECT pg_temp.soy(:'ST', 'matching', :'MARIA');
  SELECT pg_temp.debe_quedar(
           (SELECT count(*) FROM challenge WHERE id = :'P2')::text || '/'
             || (SELECT count(*) FROM match_candidate WHERE challenge_id = :'P2')::text || '/'
             || (SELECT count(*) FROM collaboration_invitation WHERE challenge_id = :'P2')::text,
           '0/0/0', 'MAT-13a', 'ni el desafío cerrado, ni sus candidatos, ni sus invitaciones') AS resultado;
  SELECT pg_temp.debe_no_alcanzar(
           pg_temp.intento_con_motivo(format(
             'UPDATE match_candidate SET status = ''descartado'', discarded_reason = ''Ya se cerro.'' WHERE id = %L', :'CQ')),
           'MAT-13b', 'no descarta en un desafío cerrado') AS resultado;
  SELECT pg_temp.debe_quedar(
           (SELECT count(*) FROM challenge WHERE organization_id = :'AGRI')::text, '1', 'MAT-13c',
           'y de Agrícola le queda sólo P1, el único publicado') AS resultado;
  -- Con el alcance de invitación, en la misma transacción, la ST no lee
  -- candidatos: el ciclo entre políticas no se recorre y no hay error. Lee P1
  -- y UNA invitación porque en MAT-18b se invitó por SU capacidad compartida:
  -- la ST es ahí también la invitada (S3, «sin regla por ahora»).
  SELECT pg_temp.soy(:'ST', 'invitacion', :'MARIA');
  SELECT pg_temp.debe_quedar(pg_temp.alcance_sobre_agricola(), 'desafios=1 candidatos=0 invitaciones=1',
         'MAT-13d', 'cambiar de alcance dentro de la transacción cambia la respuesta: como invitada, sólo lo suyo y sin candidatos') AS resultado;
COMMIT;
BEGIN;
  SELECT pg_temp.soy(:'AGRI', '', '');
  SELECT pg_temp.debe_quedar(
           (SELECT count(*) FROM match_candidate WHERE challenge_id = :'P2')::text || '/'
             || (SELECT count(*) FROM collaboration_invitation WHERE challenge_id = :'P2')::text,
           '1/1', 'MAT-13e', 'Agrícola sigue leyendo lo que se hizo en su desafío cerrado') AS resultado;
COMMIT;

-- ---------------------------------------------------------------------------
\echo 'MAT-14 — el catálogo: lo que la 0095 dejó, y lo que no tocó'
BEGIN;
  SELECT pg_temp.soy(:'ST', '', :'MARIA');
  SELECT pg_temp.debe_quedar(
           (SELECT count(*) FROM pg_policies
             WHERE tablename IN ('challenge', 'challenge_taxonomy')
               AND policyname LIKE '%quien\_gestiona\_el\_matching' AND cmd <> 'SELECT')::text,
           '0', 'MAT-14a', 'quien gestiona el matching no escribe el desafío ni su clasificación') AS resultado;
  SELECT pg_temp.debe_quedar(
           (SELECT string_agg(cmd, ',' ORDER BY cmd) FROM pg_policies
             WHERE tablename = 'collaboration_invitation' AND policyname LIKE '%quien\_gestiona\_el\_matching'),
           -- Desde la 0101 (#368), un UPDATE: sólo vencer lo vencido (lo mide
           -- m04-la-secretaria-tecnica-vence-lo-que-envia.sql). Ni borra.
           'INSERT,SELECT,UPDATE', 'MAT-14b', 'sobre las invitaciones, lee, inserta y sólo vence lo vencido (0101); no borra') AS resultado;
  SELECT pg_temp.debe_quedar(
           (SELECT string_agg(cmd, ',' ORDER BY cmd) FROM pg_policies
             WHERE tablename = 'match_candidate' AND policyname LIKE '%quien\_gestiona\_el\_matching'),
           'INSERT,SELECT,UPDATE', 'MAT-14c', 'sobre los candidatos, lee, propone y decide; no borra') AS resultado;
  -- Hasta la 0100: «la política de la empresa dueña sigue siendo la de la
  -- 0014». Desde el corte, la de la dueña es de LECTURA y recortada.
  SELECT pg_temp.debe_quedar(
           (SELECT cmd || ' ' || qual FROM pg_policies WHERE tablename = 'match_candidate' AND policyname = 'match_candidate_la_duena_lee_su_lista_corta'),
           'SELECT ((organization_id = vt_current_org()) AND (status = ''en_shortlist''::text))', 'MAT-14d',
           'la política de la empresa dueña sobre sus candidatos es de lectura, y sólo de la lista corta (0100)') AS resultado;
  SELECT pg_temp.debe_quedar(
           (SELECT cmd || ' ' || qual FROM pg_policies WHERE tablename = 'collaboration_invitation' AND policyname = 'collaboration_invitation_la_lee_su_duena'),
           'SELECT (organization_id = vt_current_org())', 'MAT-14e',
           'y sobre sus invitaciones, de lectura (0100)') AS resultado;
  -- El orden (cabecera de la 0095, «EL ORDEN»): con la 0095 retenida, en
  -- producción llega después de la 0096 y la 0098. Lo que esta migración
  -- comenta es suyo; el comentario de cada tabla es el que dejó quien lo
  -- escribió, en las dos historias.
  SELECT pg_temp.debe_quedar(
           CASE WHEN position('desde la 0098 (I-19' IN obj_description('public.collaboration_invitation'::regclass, 'pg_class')) > 0
                 AND position('0095' IN obj_description('public.collaboration_invitation'::regclass, 'pg_class')) = 0
                THEN 'el de la 0098' ELSE 'otro' END,
           'el de la 0098', 'MAT-14f',
           'el comentario de collaboration_invitation conserva el de la 0098 (I-19): la 0095 no lo pisa, llegue antes o después (desde la 0100, que lo reescribe la última, parte de él)') AS resultado;
  SELECT pg_temp.debe_quedar(
           (SELECT count(*) FROM pg_class c
             WHERE c.oid IN ('public.challenge'::regclass, 'public.challenge_taxonomy'::regclass,
                             'public.match_candidate'::regclass, 'public.collaboration_invitation'::regclass)
               AND position('0095' IN COALESCE(obj_description(c.oid, 'pg_class'), '')) > 0)::text,
           '0', 'MAT-14g', 'ninguna de las cuatro tablas lleva un comentario escrito por la 0095') AS resultado;
  SELECT pg_temp.debe_quedar(
           (SELECT count(*) FROM pg_policy p
             WHERE p.polname LIKE '%quien\_gestiona\_el\_matching'
               AND position('0095' IN COALESCE(obj_description(p.oid, 'pg_policy'), '')) > 0)::text,
           '7', 'MAT-14h', 'lo que hace cada una de las siete políticas va comentado en ella') AS resultado;
COMMIT;

-- ---------------------------------------------------------------------------
\echo 'MAT-20 — si la invitada es la propia empresa, la responde ella; la ST, tampoco aquí'
BEGIN;
  SELECT pg_temp.soy(:'ST', 'matching', :'MARIA');
  SELECT pg_temp.debe_entrar(
           pg_temp.intento_con_motivo(pg_temp.proponer(:'CK', :'AGRI', :'P1', :'KA', 'propuesto', :'MARIA')),
           'MAT-20a', 'la ST propone en P1 una capacidad de la propia Agrícola: la dueña la lee, es suya') AS resultado;
  SELECT pg_temp.debe_entrar(
           pg_temp.intento_con_motivo(format(
             'UPDATE match_candidate SET status = ''en_shortlist'', shortlisted_by = %L, shortlisted_at = now(), updated_at = now() WHERE id = %L',
             :'MARIA', :'CK')),
           'MAT-20b', 'la pone en lista corta') AS resultado;
  SELECT pg_temp.debe_entrar(
           pg_temp.intento_con_motivo(format(
             'INSERT INTO collaboration_invitation (id, organization_id, candidate_id, sent_by, expires_at) '
             'VALUES (%L, %L, %L, %L, now() + interval ''14 days'')', :'IK', :'AGRI', :'CK', :'MARIA')),
           'MAT-20c', 'y la invita') AS resultado;
  SELECT pg_temp.debe_quedar(pg_temp.invitacion(:'IK'),
           'org=' || :'AGRI' || ' invitada=' || :'AGRI' || ' desafio=' || :'P1' || ' status=enviada envio=' || :'MARIA',
           'MAT-20d', 'el motor sella a Agrícola como invitada: es una invitación de Agrícola a sí misma, que envió la ST') AS resultado;
  SELECT pg_temp.debe_no_alcanzar(
           pg_temp.intento_con_motivo(format(
             'UPDATE collaboration_invitation SET status = ''aceptada'', responded_at = now(), responded_side = ''quien_invita'', responded_by = %L WHERE id = %L',
             :'MARIA', :'IK')),
           'MAT-20e', 'la ST no la responde') AS resultado;
COMMIT;
BEGIN;
  -- #353 (0100; H1 del CONTRA de #352). Agrícola ya no escribe como dueña:
  -- sin alcance, ni como quien invita, cero filas. La responde COMO INVITADA,
  -- con el alcance de invitación, que es lo que hace el API.
  SELECT pg_temp.soy(:'AGRI', '', :'RODRIGO');
  SELECT pg_temp.debe_no_alcanzar(
           pg_temp.intento_con_motivo(format(
             'UPDATE collaboration_invitation SET status = ''aceptada'', responded_at = now(), responded_side = ''quien_invita'', responded_by = %L WHERE id = %L',
             :'RODRIGO', :'IK')),
           'MAT-20g', 'Agrícola, sin alcance, ya no la anota como quien invita (0100)') AS resultado;
  SELECT pg_temp.soy(:'AGRI', 'invitacion', :'RODRIGO');
  SELECT pg_temp.debe_entrar(
           pg_temp.intento_con_motivo(format(
             'UPDATE collaboration_invitation SET status = ''aceptada'', responded_at = now(), responded_side = ''invitada'', responded_by = %L WHERE id = %L',
             :'RODRIGO', :'IK')),
           'MAT-20f', 'Agrícola, que es la invitada, la acepta COMO INVITADA: la única excepción de I-19 sigue en pie en el camino de la ST') AS resultado;
COMMIT;
