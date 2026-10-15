-- m04-el-gobierno-regional-cuenta-sus-procesos.sql — suite de ATAQUE de la migración 0116 (#331).
--
-- El gobierno regional (relación `regional_observation` vigente de la 0112 y
-- alcance `observacion`) CUENTA los procesos de su región por
-- `vt_procesos_que_observa(k)`: de cada desafío publicado o cerrado de una
-- empresa de su región, enviado a matching y con al menos una invitación
-- (I-10), el título, el estado, la región, dos fechas y cuántas invitaciones
-- hay por estado, con small-N (k = max(p_k, 5); el total sólo sin ninguna celda
-- escondida, R-1 del CONTRA). Ninguna fila de challenge, match_candidate ni collaboration_invitation
-- se le abre por SELECT directo. Sobre una base sin la 0116 esta suite aborta
-- en 331-00.
--
-- Requisitos: VT-M03-RF-008 (P0, confidencialidad), VT-SEC-TEN-001/004.
--
-- ─── LO QUE MIDE ────────────────────────────────────────────────────────────
--   331-R-…  el gobierno regional con relación cuenta los procesos de su región,
--            y sólo ésos (sin invitación, borrador, en revisión, admisible y
--            otra región: fuera).
--   331-N-…  small-N: celdas de 1 a 4 y el 0 salen NULL; el total sólo sin
--            ninguna celda escondida (con escondidas, el total y la cota k−1 de
--            cada una las reconstruyen: casos de cotas del CONTRA, R-1); el
--            suelo de 5 no lo baja un p_k menor; un p_k mayor endurece.
--   331-Q-…  quién no cuenta: otra región, CORFO sin relación, la Secretaría
--            Técnica, la universidad, la empresa ajena, la propia empresa, la
--            relación revocada, sin inquilino y con otros alcances.
--   331-D-…  lectura directa: el gobierno regional lee 0 filas de las tres
--            tablas del proceso; la función repone inquilino y alcance.
--   331-W-…  escritura: el gobierno regional no propone, no pone en lista corta,
--            no invita, no vence ni toca el desafío.
--   331-M-…  mutaciones de la función, dentro de un SAVEPOINT: sin el suelo de
--            k, sin la supresión complementaria, sin exigir invitación, sin el
--            filtro de estado, sin reponer el inquilino y sin la llave de la 0112.
--
-- Todo ocurre en UNA transacción que termina en ROLLBACK. La partida se planta
-- como superusuario (con los disparadores de usuario apagados SÓLO mientras se
-- planta: los estados finales se escriben de una vez); los casos corren como
-- `vt_app_runtime`, con inquilino, alcance e identidad en los GUC, como los
-- fija el API.
-- Para el juez de la puerta (#361): una sentencia, un veredicto.
-- juez: al menos 58 PASA

\set ON_ERROR_STOP on

\set PERS   'b3310000-0000-4000-8000-0000000000f0'
\set IDENT  'b3310000-0000-4000-8000-0000000000f1'
\set PERS_R 'b3310000-0000-4000-8000-0000000000f2'
\set REV    'b3310000-0000-4000-8000-0000000000f3'
\set PERS_A 'b3310000-0000-4000-8000-0000000000f4'
\set ADMIN  'b3310000-0000-4000-8000-0000000000f5'
-- Organizaciones.
\set EMP_N  'b3310000-0000-4000-8000-000000000001'
\set EMP_N2 'b3310000-0000-4000-8000-000000000002'
\set EMP_B  'b3310000-0000-4000-8000-000000000003'
\set UNI_N  'b3310000-0000-4000-8000-000000000004'
\set OPE_N  'b3310000-0000-4000-8000-000000000005'
\set GORE   'b3310000-0000-4000-8000-000000000006'
\set CORFO  'b3310000-0000-4000-8000-000000000007'
\set GORE_B 'b3310000-0000-4000-8000-000000000008'
\set GORE_R 'b3310000-0000-4000-8000-000000000009'
-- Capacidades (de la universidad).
\set K1     'b3310000-0000-4000-8000-000000000011'
\set K2     'b3310000-0000-4000-8000-000000000012'
\set K3     'b3310000-0000-4000-8000-000000000013'
-- Desafíos.
\set D_PUB  'b3310000-0000-4000-8000-000000000021'
\set D_GRA  'b3310000-0000-4000-8000-000000000022'
\set D_CER  'b3310000-0000-4000-8000-000000000023'
\set D_SIN  'b3310000-0000-4000-8000-000000000024'
\set D_BOR  'b3310000-0000-4000-8000-000000000025'
\set D_REV  'b3310000-0000-4000-8000-000000000026'
\set D_ADM  'b3310000-0000-4000-8000-000000000027'
\set D_N2   'b3310000-0000-4000-8000-000000000028'
\set D_BIO  'b3310000-0000-4000-8000-000000000029'
-- Candidatos.
\set C_PUB  'b3310000-0000-4000-8000-000000000031'
\set C_GRA  'b3310000-0000-4000-8000-000000000032'
\set C_CER  'b3310000-0000-4000-8000-000000000033'
\set C_N2   'b3310000-0000-4000-8000-000000000034'
\set C_BIO  'b3310000-0000-4000-8000-000000000035'
\set C_DES  'b3310000-0000-4000-8000-000000000036'
\set C_PRO  'b3310000-0000-4000-8000-000000000037'
-- Los del ataque de cotas (CONTRA de #331, R-1) y uno con todo publicable.
\set D_X    'b3310000-0000-4000-8000-0000000000a1'
\set D_Y    'b3310000-0000-4000-8000-0000000000a2'
\set D_Z    'b3310000-0000-4000-8000-0000000000a3'
\set C_X    'b3310000-0000-4000-8000-0000000000b1'
\set C_Y    'b3310000-0000-4000-8000-0000000000b2'
\set C_Z    'b3310000-0000-4000-8000-0000000000b3'

BEGIN;

CREATE FUNCTION pg_temp.fijar(p_org uuid, p_alcance text, p_ident uuid) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('vt.organization_id', COALESCE(p_org::text, ''), true);
  PERFORM set_config('vt.alcance', COALESCE(p_alcance, ''), true);
  PERFORM set_config('vt.identity_id', COALESCE(p_ident::text, ''), true);
END
$$;

CREATE FUNCTION pg_temp.limpiar() RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('vt.organization_id', '', true);
  PERFORM set_config('vt.alcance', '', true);
  PERFORM set_config('vt.identity_id', '', true);
END
$$;

-- Cuántos procesos cuenta el inquilino con ese alcance y ese k.
CREATE FUNCTION pg_temp.procesos(p_org uuid, p_alcance text, p_k integer) RETURNS bigint
LANGUAGE plpgsql AS $$
DECLARE n bigint;
BEGIN
  PERFORM pg_temp.fijar(p_org, p_alcance, NULL);
  SELECT count(*) INTO n FROM vt_procesos_que_observa(p_k);
  PERFORM pg_temp.limpiar();
  RETURN n;
END
$$;

-- ¿Cuenta ESE desafío? (0 o 1.)
CREATE FUNCTION pg_temp.cuenta_el(p_org uuid, p_alcance text, p_desafio uuid) RETURNS bigint
LANGUAGE plpgsql AS $$
DECLARE n bigint;
BEGIN
  PERFORM pg_temp.fijar(p_org, p_alcance, NULL);
  SELECT count(*) INTO n FROM vt_procesos_que_observa(5) WHERE challenge_id = p_desafio;
  PERFORM pg_temp.limpiar();
  RETURN n;
END
$$;

-- Las cinco cifras de un desafío, «enviadas/aceptadas/rechazadas/expiradas/total», con «-» por NULL.
CREATE FUNCTION pg_temp.celdas(p_org uuid, p_k integer, p_desafio uuid) RETURNS text
LANGUAGE plpgsql AS $$
DECLARE t text;
BEGIN
  PERFORM pg_temp.fijar(p_org, 'observacion', NULL);
  SELECT concat_ws('/', COALESCE(p.invitaciones_enviadas::text, '-'), COALESCE(p.invitaciones_aceptadas::text, '-'),
                        COALESCE(p.invitaciones_rechazadas::text, '-'), COALESCE(p.invitaciones_expiradas::text, '-'),
                        COALESCE(p.invitaciones_total::text, '-'))
    INTO t FROM vt_procesos_que_observa(p_k) p WHERE p.challenge_id = p_desafio;
  PERFORM pg_temp.limpiar();
  RETURN COALESCE(t, 'no está');
END
$$;

-- La ficha de un desafío, «título|estado|región|publicado?|cerrado?».
CREATE FUNCTION pg_temp.ficha(p_org uuid, p_desafio uuid) RETURNS text
LANGUAGE plpgsql AS $$
DECLARE t text;
BEGIN
  PERFORM pg_temp.fijar(p_org, 'observacion', NULL);
  SELECT concat_ws('|', p.title, p.status, p.region, (p.published_at IS NOT NULL)::text, (p.closed_at IS NOT NULL)::text)
    INTO t FROM vt_procesos_que_observa(5) p WHERE p.challenge_id = p_desafio;
  PERFORM pg_temp.limpiar();
  RETURN COALESCE(t, 'no está');
END
$$;

CREATE FUNCTION pg_temp.cuenta(p_org uuid, p_alcance text, p_sql text) RETURNS bigint
LANGUAGE plpgsql AS $$
DECLARE n bigint;
BEGIN
  PERFORM pg_temp.fijar(p_org, p_alcance, NULL);
  EXECUTE p_sql INTO n;
  PERFORM pg_temp.limpiar();
  RETURN n;
END
$$;

CREATE FUNCTION pg_temp.intento(p_org uuid, p_alcance text, p_ident uuid, p_sql text) RETURNS text
LANGUAGE plpgsql AS $$
DECLARE n bigint;
BEGIN
  PERFORM pg_temp.fijar(p_org, p_alcance, p_ident);
  BEGIN
    EXECUTE p_sql;
    GET DIAGNOSTICS n = ROW_COUNT;
    RAISE EXCEPTION USING ERRCODE = 'VT000', MESSAGE = n::text;
  EXCEPTION
    WHEN SQLSTATE 'VT000' THEN n := SQLERRM::bigint;
    WHEN OTHERS THEN
      PERFORM pg_temp.limpiar();
      IF SQLSTATE = '42501' AND SQLERRM LIKE '%row-level security%' THEN RETURN 'rechazado-rls'; END IF;
      IF SQLSTATE = '42501' THEN RETURN 'rechazado-permiso'; END IF;
      RETURN 'rechazado-' || SQLSTATE;
  END;
  PERFORM pg_temp.limpiar();
  IF n = 0 THEN RETURN 'cero'; END IF;
  RETURN 'aceptado';
END
$$;

CREATE FUNCTION pg_temp.hacer(p_org uuid, p_alcance text, p_ident uuid, p_sql text) RETURNS bigint
LANGUAGE plpgsql AS $$
DECLARE n bigint;
BEGIN
  PERFORM pg_temp.fijar(p_org, p_alcance, p_ident);
  EXECUTE p_sql;
  GET DIAGNOSTICS n = ROW_COUNT;
  PERFORM pg_temp.limpiar();
  RETURN n;
END
$$;

-- Lo que queda en los GUC DESPUÉS de llamar a la función: «inquilino|alcance».
CREATE FUNCTION pg_temp.despues(p_org uuid) RETURNS text
LANGUAGE plpgsql AS $$
DECLARE t text;
BEGIN
  PERFORM pg_temp.fijar(p_org, 'observacion', NULL);
  PERFORM count(*) FROM vt_procesos_que_observa(5);
  t := current_setting('vt.organization_id', true) || '|' || current_setting('vt.alcance', true);
  PERFORM pg_temp.limpiar();
  RETURN t;
END
$$;

-- Una mutación de la función: reemplaza un trozo EXACTO de su definición y la
-- vuelve a crear. Devuelve false si el trozo no estaba (la mutación sería vacua).
CREATE FUNCTION pg_temp.mutar(p_de text, p_a text) RETURNS boolean
LANGUAGE plpgsql AS $$
DECLARE def text := pg_get_functiondef('public.vt_procesos_que_observa(integer)'::regprocedure);
        nuevo text;
BEGIN
  nuevo := replace(def, p_de, p_a);
  IF nuevo = def THEN RETURN false; END IF;
  EXECUTE nuevo;
  RETURN true;
END
$$;

-- N invitaciones de un estado, como las deja el ciclo (ya respondidas o vencidas).
CREATE FUNCTION pg_temp.invitar(p_org uuid, p_desafio uuid, p_candidato uuid, p_capacidad uuid,
                                p_invitada uuid, p_estado text, p_n integer, p_quien uuid) RETURNS void
LANGUAGE sql AS $$
  INSERT INTO collaboration_invitation
    (organization_id, candidate_id, message, status, sent_by, sent_at, expires_at,
     responded_at, response_note, invited_organization_id, challenge_id, capability_id, responded_side, responded_by)
  SELECT p_org, p_candidato, 'Mensaje con nombre y texto que el gobierno regional no lee', p_estado, p_quien, now(),
         now() + interval '7 days',
         CASE WHEN p_estado IN ('aceptada', 'rechazada') THEN now() END,
         CASE WHEN p_estado IN ('aceptada', 'rechazada') THEN 'Nota de respuesta' END,
         p_invitada, p_desafio, p_capacidad,
         CASE WHEN p_estado IN ('aceptada', 'rechazada') THEN 'invitada' END,
         CASE WHEN p_estado IN ('aceptada', 'rechazada') THEN p_quien END
    FROM generate_series(1, p_n)
   WHERE p_n > 0
$$;

CREATE FUNCTION pg_temp.veredicto(p_bien boolean, p_id text, p_si text, p_no text) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN p_bien IS TRUE THEN 'PASA  ' || p_id || ' (' || p_si || ')'
              ELSE 'FALLA ' || p_id || ' (' || p_no || ')' END
$$;

-- ---------------------------------------------------------------------------
\echo '331-00 — la migración 0116 está aplicada en esta base'
SELECT pg_temp.veredicto(
  to_regprocedure('public.vt_procesos_que_observa(integer)') IS NOT NULL
  AND to_regclass('public.regional_observation') IS NOT NULL,
  '331-00', 'la función de la 0116 y la relación de la 0112 existen',
  'la migración 0116 NO está aplicada: esta suite mide esa función y sin ella no vale') AS resultado;

\echo '== Partida: tres empresas, una universidad, un operador, cuatro organismos del Estado; nueve desafíos =='
INSERT INTO person (id, full_name) VALUES
  (:'PERS', 'Persona de la suite 331'), (:'PERS_R', 'Revisora de la suite 331'), (:'PERS_A', 'Administración de la suite 331');
INSERT INTO vt_identity (id, person_id) VALUES (:'IDENT', :'PERS'), (:'REV', :'PERS_R'), (:'ADMIN', :'PERS_A');
INSERT INTO platform_admin (vt_identity_id) VALUES (:'ADMIN') ON CONFLICT DO NOTHING;

INSERT INTO organization (id, legal_name, kind, region) VALUES
  (:'EMP_N',  'Empresa Uno de Ñuble 331',               'empresa',     'Ñuble'),
  (:'EMP_N2', 'Empresa Dos de Ñuble 331',               'empresa',     ' ñuble '),
  (:'EMP_B',  'Empresa del Biobío 331',                 'empresa',     'Biobío'),
  (:'UNI_N',  'Universidad de Ñuble 331',               'universidad', 'Ñuble'),
  (:'OPE_N',  'Secretaría Técnica de Ñuble 331',        'operador',    'Ñuble'),
  (:'GORE',   'Gobierno Regional de Ñuble 331',         'estado',      'Ñuble'),
  (:'CORFO',  'Fomento de Ñuble 331',                   'estado',      'Ñuble'),
  (:'GORE_B', 'Gobierno Regional del Biobío 331',       'estado',      'Biobío'),
  (:'GORE_R', 'Organismo de Ñuble con relación revocada 331', 'estado', 'Ñuble');

INSERT INTO capability (id, organization_id, subject_type, title, visibility, created_by) VALUES
  (:'K1', :'UNI_N', 'organizacion', 'Laboratorio de frío 331',      'ecosistema', :'IDENT'),
  (:'K2', :'UNI_N', 'organizacion', 'Centro de envases 331',        'ecosistema', :'IDENT'),
  (:'K3', :'UNI_N', 'organizacion', 'Grupo de logística 331',       'ecosistema', :'IDENT');

-- Los estados finales se escriben de una vez: los disparadores del ciclo se
-- apagan SÓLO mientras se planta, y las restricciones siguen mirando.
ALTER TABLE challenge DISABLE TRIGGER USER;
ALTER TABLE match_candidate DISABLE TRIGGER USER;
ALTER TABLE collaboration_invitation DISABLE TRIGGER USER;

INSERT INTO challenge (id, organization_id, created_by, title, objective, scope, status, visibility,
                       submitted_at, reviewed_by, reviewed_at, sent_to_matching_at, closed_at, closed_by, closure_reason) VALUES
  (:'D_PUB', :'EMP_N',  :'IDENT', 'Frío en poscosecha 331',   'Objetivo confidencial', 'Alcance confidencial', 'published', 'ecosystem',
     now(), :'REV', now(), now(), NULL, NULL, NULL),
  (:'D_GRA', :'EMP_N',  :'IDENT', 'Envases compostables 331', 'Objetivo confidencial', 'Alcance confidencial', 'published', 'ecosystem',
     now(), :'REV', now(), now(), NULL, NULL, NULL),
  (:'D_CER', :'EMP_N',  :'IDENT', 'Riego tecnificado 331',    'Objetivo confidencial', 'Alcance confidencial', 'closed',    'ecosystem',
     now(), :'REV', now(), now(), now(), :'IDENT', 'Resuelto con un proveedor local.'),
  (:'D_SIN', :'EMP_N',  :'IDENT', 'Publicado sin invitar 331', 'Objetivo', 'Alcance', 'published', 'ecosystem',
     now(), :'REV', now(), now(), NULL, NULL, NULL),
  (:'D_BOR', :'EMP_N',  :'IDENT', 'Borrador 331',             'Objetivo', 'Alcance', 'draft',     'private',
     NULL,  NULL,   NULL,  NULL,  NULL, NULL, NULL),
  (:'D_REV', :'EMP_N',  :'IDENT', 'En revisión 331',          'Objetivo', 'Alcance', 'submitted', 'private',
     now(), NULL,   NULL,  NULL,  NULL, NULL, NULL),
  (:'D_ADM', :'EMP_N',  :'IDENT', 'Admisible sin abrir 331',  'Objetivo', 'Alcance', 'admissible', 'private',
     now(), :'REV', now(), NULL,  NULL, NULL, NULL),
  (:'D_N2',  :'EMP_N2', :'IDENT', 'Logística de despacho 331', 'Objetivo', 'Alcance', 'published', 'ecosystem',
     now(), :'REV', now(), now(), NULL, NULL, NULL),
  (:'D_BIO', :'EMP_B',  :'IDENT', 'Madera del Biobío 331',    'Objetivo', 'Alcance', 'published', 'ecosystem',
     now(), :'REV', now(), now(), NULL, NULL, NULL),
  (:'D_X',   :'EMP_N',  :'IDENT', 'Cotas X 331',              'Objetivo', 'Alcance', 'published', 'ecosystem',
     now(), :'REV', now(), now(), NULL, NULL, NULL),
  (:'D_Y',   :'EMP_N',  :'IDENT', 'Cotas Y 331',              'Objetivo', 'Alcance', 'published', 'ecosystem',
     now(), :'REV', now(), now(), NULL, NULL, NULL),
  (:'D_Z',   :'EMP_N',  :'IDENT', 'Todo publicable 331',      'Objetivo', 'Alcance', 'published', 'ecosystem',
     now(), :'REV', now(), now(), NULL, NULL, NULL);

INSERT INTO match_candidate (id, organization_id, challenge_id, capability_id, origin, rationale, status,
                             shortlisted_by, shortlisted_at, discarded_reason, created_by) VALUES
  (:'C_PUB', :'EMP_N',  :'D_PUB', :'K1', 'manual', 'Fundamento confidencial de la institución.', 'en_shortlist', :'IDENT', now(), NULL, :'IDENT'),
  (:'C_DES', :'EMP_N',  :'D_PUB', :'K2', 'manual', 'Fundamento confidencial de la institución.', 'descartado',   NULL, NULL, 'No calza con el alcance.', :'IDENT'),
  (:'C_PRO', :'EMP_N',  :'D_PUB', :'K3', 'ia',     'Fundamento confidencial de la institución.', 'propuesto',    NULL, NULL, NULL, :'IDENT'),
  (:'C_GRA', :'EMP_N',  :'D_GRA', :'K1', 'manual', 'Fundamento confidencial de la institución.', 'en_shortlist', :'IDENT', now(), NULL, :'IDENT'),
  (:'C_CER', :'EMP_N',  :'D_CER', :'K1', 'manual', 'Fundamento confidencial de la institución.', 'en_shortlist', :'IDENT', now(), NULL, :'IDENT'),
  (:'C_N2',  :'EMP_N2', :'D_N2',  :'K1', 'manual', 'Fundamento confidencial de la institución.', 'en_shortlist', :'IDENT', now(), NULL, :'IDENT'),
  (:'C_BIO', :'EMP_B',  :'D_BIO', :'K1', 'manual', 'Fundamento confidencial de la institución.', 'en_shortlist', :'IDENT', now(), NULL, :'IDENT'),
  (:'C_X',   :'EMP_N',  :'D_X',   :'K1', 'manual', 'Fundamento confidencial de la institución.', 'en_shortlist', :'IDENT', now(), NULL, :'IDENT'),
  (:'C_Y',   :'EMP_N',  :'D_Y',   :'K1', 'manual', 'Fundamento confidencial de la institución.', 'en_shortlist', :'IDENT', now(), NULL, :'IDENT'),
  (:'C_Z',   :'EMP_N',  :'D_Z',   :'K1', 'manual', 'Fundamento confidencial de la institución.', 'en_shortlist', :'IDENT', now(), NULL, :'IDENT');

-- D_PUB: 6 enviadas, 5 aceptadas, 1 rechazada, 0 expiradas (total 12).
SELECT pg_temp.invitar(:'EMP_N', :'D_PUB', :'C_PUB', :'K1', :'UNI_N', 'enviada',   6, :'IDENT');
SELECT pg_temp.invitar(:'EMP_N', :'D_PUB', :'C_PUB', :'K1', :'UNI_N', 'aceptada',  5, :'IDENT');
SELECT pg_temp.invitar(:'EMP_N', :'D_PUB', :'C_PUB', :'K1', :'UNI_N', 'rechazada', 1, :'IDENT');
-- D_GRA: 5 enviadas, 5 aceptadas, 3 rechazadas, 2 expiradas (total 15).
SELECT pg_temp.invitar(:'EMP_N', :'D_GRA', :'C_GRA', :'K1', :'UNI_N', 'enviada',   5, :'IDENT');
SELECT pg_temp.invitar(:'EMP_N', :'D_GRA', :'C_GRA', :'K1', :'UNI_N', 'aceptada',  5, :'IDENT');
SELECT pg_temp.invitar(:'EMP_N', :'D_GRA', :'C_GRA', :'K1', :'UNI_N', 'rechazada', 3, :'IDENT');
SELECT pg_temp.invitar(:'EMP_N', :'D_GRA', :'C_GRA', :'K1', :'UNI_N', 'expirada',  2, :'IDENT');
-- D_CER (cerrado): 1 aceptada.
SELECT pg_temp.invitar(:'EMP_N', :'D_CER', :'C_CER', :'K1', :'UNI_N', 'aceptada',  1, :'IDENT');
-- D_N2 (otra empresa de Ñuble) y D_BIO (Biobío): 5 enviadas cada uno.
SELECT pg_temp.invitar(:'EMP_N2', :'D_N2',  :'C_N2',  :'K1', :'UNI_N', 'enviada', 5, :'IDENT');
SELECT pg_temp.invitar(:'EMP_B',  :'D_BIO', :'C_BIO', :'K1', :'UNI_N', 'enviada', 5, :'IDENT');
-- D_X: 5/4/4/5 (total 18). D_Y: 4/4/4/4 (total 16). D_Z: 5/5/5/5 (total 20).
SELECT pg_temp.invitar(:'EMP_N', :'D_X', :'C_X', :'K1', :'UNI_N', 'enviada',   5, :'IDENT');
SELECT pg_temp.invitar(:'EMP_N', :'D_X', :'C_X', :'K1', :'UNI_N', 'aceptada',  4, :'IDENT');
SELECT pg_temp.invitar(:'EMP_N', :'D_X', :'C_X', :'K1', :'UNI_N', 'rechazada', 4, :'IDENT');
SELECT pg_temp.invitar(:'EMP_N', :'D_X', :'C_X', :'K1', :'UNI_N', 'expirada',  5, :'IDENT');
SELECT pg_temp.invitar(:'EMP_N', :'D_Y', :'C_Y', :'K1', :'UNI_N', 'enviada',   4, :'IDENT');
SELECT pg_temp.invitar(:'EMP_N', :'D_Y', :'C_Y', :'K1', :'UNI_N', 'aceptada',  4, :'IDENT');
SELECT pg_temp.invitar(:'EMP_N', :'D_Y', :'C_Y', :'K1', :'UNI_N', 'rechazada', 4, :'IDENT');
SELECT pg_temp.invitar(:'EMP_N', :'D_Y', :'C_Y', :'K1', :'UNI_N', 'expirada',  4, :'IDENT');
SELECT pg_temp.invitar(:'EMP_N', :'D_Z', :'C_Z', :'K1', :'UNI_N', 'enviada',   5, :'IDENT');
SELECT pg_temp.invitar(:'EMP_N', :'D_Z', :'C_Z', :'K1', :'UNI_N', 'aceptada',  5, :'IDENT');
SELECT pg_temp.invitar(:'EMP_N', :'D_Z', :'C_Z', :'K1', :'UNI_N', 'rechazada', 5, :'IDENT');
SELECT pg_temp.invitar(:'EMP_N', :'D_Z', :'C_Z', :'K1', :'UNI_N', 'expirada',  5, :'IDENT');

ALTER TABLE challenge ENABLE TRIGGER USER;
ALTER TABLE match_candidate ENABLE TRIGGER USER;
ALTER TABLE collaboration_invitation ENABLE TRIGGER USER;

SET LOCAL ROLE vt_app_runtime;

\echo '== La administración otorga tres relaciones (Ñuble, Biobío y otra de Ñuble) y revoca una =='
SELECT pg_temp.veredicto(
  pg_temp.hacer(NULL, 'plataforma', :'ADMIN', format(
    'INSERT INTO regional_observation (observer_organization_id, region, granted_by) '
    'SELECT o.id, btrim(o.region), %L FROM organization o WHERE o.id IN (%L, %L, %L)',
    :'ADMIN', :'GORE', :'GORE_B', :'GORE_R')) = 3
  AND pg_temp.hacer(NULL, 'plataforma', :'ADMIN', format(
    'UPDATE regional_observation SET revoked_at = now(), revoked_by = %L WHERE observer_organization_id = %L AND revoked_at IS NULL',
    :'ADMIN', :'GORE_R')) = 1,
  '331-00a', 'con el alcance de plataforma: tres relaciones otorgadas y una revocada',
  'la administración no pudo otorgar o revocar: el resto de la suite sería vacuo') AS resultado;

-- ===========================================================================
-- 331-R — EL GOBIERNO REGIONAL CUENTA LOS PROCESOS DE SU REGIÓN.
-- ===========================================================================
\echo '331-R — el gobierno regional de Ñuble cuenta los procesos de su región que llegaron a invitación'
SELECT pg_temp.veredicto(pg_temp.procesos(:'GORE', 'observacion', 5) = 7,
  '331-R-1', 'cuenta EXACTAMENTE 7 procesos (6 de una empresa, 1 de otra con la región escrita « ñuble »)',
  'cuenta ' || pg_temp.procesos(:'GORE', 'observacion', 5) || ' procesos; debían ser 7') AS resultado;
SELECT pg_temp.veredicto(pg_temp.cuenta_el(:'GORE', 'observacion', :'D_PUB') = 1,
  '331-R-2', 'el publicado con invitaciones está', 'el publicado con invitaciones no está') AS resultado;
SELECT pg_temp.veredicto(pg_temp.cuenta_el(:'GORE', 'observacion', :'D_CER') = 1,
  '331-R-3', 'el cerrado que llegó a invitación está', 'el cerrado que llegó a invitación no está') AS resultado;
SELECT pg_temp.veredicto(pg_temp.cuenta_el(:'GORE', 'observacion', :'D_N2') = 1,
  '331-R-4', 'el de la otra empresa de la región está (dos empresas: el inquilino se repone entre una y otra)',
  'el de la segunda empresa de la región no está') AS resultado;
SELECT pg_temp.veredicto(pg_temp.cuenta_el(:'GORE', 'observacion', :'D_SIN') = 0,
  '331-R-5', 'el publicado SIN invitación no está (I-10: sólo lo que llegó a invitación)',
  'el publicado sin invitación está: se ve un proceso que no llegó a invitación') AS resultado;
SELECT pg_temp.veredicto(pg_temp.cuenta_el(:'GORE', 'observacion', :'D_BOR') = 0,
  '331-R-6', 'el borrador no está', 'el borrador está') AS resultado;
SELECT pg_temp.veredicto(pg_temp.cuenta_el(:'GORE', 'observacion', :'D_REV') = 0,
  '331-R-7', 'el que está en revisión no está', 'el que está en revisión está') AS resultado;
SELECT pg_temp.veredicto(pg_temp.cuenta_el(:'GORE', 'observacion', :'D_ADM') = 0,
  '331-R-8', 'el admisible sin abrir no está', 'el admisible sin abrir está') AS resultado;
SELECT pg_temp.veredicto(pg_temp.cuenta_el(:'GORE', 'observacion', :'D_BIO') = 0,
  '331-R-9', 'el de otra región (Biobío) no está', 'el gobierno de Ñuble cuenta un proceso del Biobío') AS resultado;
SELECT pg_temp.veredicto(pg_temp.ficha(:'GORE', :'D_CER') = 'Riego tecnificado 331|closed|Ñuble|true|true',
  '331-R-10', 'la ficha del cerrado: título, estado, región y sus dos fechas',
  'la ficha del cerrado es «' || pg_temp.ficha(:'GORE', :'D_CER') || '»') AS resultado;
SELECT pg_temp.veredicto(pg_temp.ficha(:'GORE', :'D_PUB') = 'Frío en poscosecha 331|published|Ñuble|true|false',
  '331-R-11', 'la ficha del publicado: sin fecha de cierre',
  'la ficha del publicado es «' || pg_temp.ficha(:'GORE', :'D_PUB') || '»') AS resultado;
SELECT pg_temp.veredicto(pg_temp.cuenta_el(:'GORE_B', 'observacion', :'D_BIO') = 1 AND pg_temp.procesos(:'GORE_B', 'observacion', 5) = 1,
  '331-R-12', 'el gobierno del Biobío cuenta el del Biobío, y sólo ése',
  'la región fijada en la relación no decide qué se cuenta') AS resultado;

-- ===========================================================================
-- 331-N — SMALL-N.
-- ===========================================================================
\echo '331-N — small-N: celdas bajo k salen NULL, el total con supresión complementaria'
SELECT pg_temp.veredicto(pg_temp.celdas(:'GORE', 5, :'D_PUB') = '6/5/-/-/-',
  '331-N-1', 'D_PUB 6/5/1/0: la rechazada (1) y la expirada (0) se suprimen; el total también (las dos escondidas suman 1 < k)',
  'D_PUB salió «' || pg_temp.celdas(:'GORE', 5, :'D_PUB') || '»; debía ser 6/5/-/-/-') AS resultado;
SELECT pg_temp.veredicto(pg_temp.celdas(:'GORE', 5, :'D_GRA') = '5/5/-/-/-',
  '331-N-2', 'D_GRA 5/5/3/2: se suprimen 3 y 2, y el total también (con 15 se deduciría que ninguna escondida es 0)',
  'D_GRA salió «' || pg_temp.celdas(:'GORE', 5, :'D_GRA') || '»; debía ser 5/5/-/-/-') AS resultado;
SELECT pg_temp.veredicto(pg_temp.celdas(:'GORE', 5, :'D_CER') = '-/-/-/-/-',
  '331-N-3', 'D_CER con 1 aceptada: todo suprimido, ningún 0 publicado (existe, y no se dice cuánto)',
  'D_CER salió «' || pg_temp.celdas(:'GORE', 5, :'D_CER') || '»; debía ser todo suprimido') AS resultado;
SELECT pg_temp.veredicto(pg_temp.celdas(:'GORE', 5, :'D_N2') = '5/-/-/-/-',
  '331-N-4', 'D_N2 5/0/0/0: el total (5) NO sale aunque alcanza k, porque las escondidas suman 0 y se restaría',
  'D_N2 salió «' || pg_temp.celdas(:'GORE', 5, :'D_N2') || '»; debía ser 5/-/-/-/-') AS resultado;
SELECT pg_temp.veredicto(pg_temp.celdas(:'GORE', 1, :'D_PUB') = '6/5/-/-/-',
  '331-N-5', 'con p_k = 1 rige el suelo de 5: la rechazada (1) sigue suprimida',
  'con p_k = 1 D_PUB salió «' || pg_temp.celdas(:'GORE', 1, :'D_PUB') || '»: un k menor desactivó la protección') AS resultado;
SELECT pg_temp.veredicto(pg_temp.celdas(:'GORE', 0, :'D_GRA') = '5/5/-/-/-' AND pg_temp.celdas(:'GORE', NULL, :'D_GRA') = '5/5/-/-/-',
  '331-N-6', 'con p_k = 0 o NULL rige el suelo de 5',
  'con p_k = 0 o NULL no rige el suelo') AS resultado;
SELECT pg_temp.veredicto(pg_temp.celdas(:'GORE', 6, :'D_PUB') = '6/-/-/-/-',
  '331-N-7', 'con p_k = 6 se endurece: las 5 aceptadas también se suprimen, y el total no sale (hay escondidas)',
  'con p_k = 6 D_PUB salió «' || pg_temp.celdas(:'GORE', 6, :'D_PUB') || '»') AS resultado;
-- Los tres casos de cotas del CONTRA (R-1): con la regla vieja (el total con dos
-- o más escondidas que suman k) el total y la cota k−1 reconstruían las celdas.
SELECT pg_temp.veredicto(pg_temp.celdas(:'GORE', 5, :'D_X') NOT LIKE '%/18',
  '331-N-cotas-1', 'D_X 5/4/4/5: el total no sale (dos escondidas, cada una <= 4, que suman 8 se deducen 4 y 4)',
  'D_X salió «' || pg_temp.celdas(:'GORE', 5, :'D_X') || '»: 18-5-5 = 8 = 4+4, celdas exactas') AS resultado;
SELECT pg_temp.veredicto(pg_temp.celdas(:'GORE', 5, :'D_Y') = '-/-/-/-/-',
  '331-N-cotas-2', 'D_Y 4/4/4/4: el total no sale',
  'D_Y salió «' || pg_temp.celdas(:'GORE', 5, :'D_Y') || '»: 16 = 4·4, las cuatro celdas exactas') AS resultado;
SELECT pg_temp.veredicto(pg_temp.celdas(:'GORE', 5, :'D_GRA') NOT LIKE '%/15',
  '331-N-cotas-3', 'D_GRA 5/5/3/2: el total no sale',
  'D_GRA salió «' || pg_temp.celdas(:'GORE', 5, :'D_GRA') || '»: r+e = 5 con r,e <= 4 prueba r >= 1 y e >= 1') AS resultado;
SELECT pg_temp.veredicto(pg_temp.celdas(:'GORE', 5, :'D_Z') = '5/5/5/5/20',
  '331-N-8', 'D_Z 5/5/5/5: sin ninguna escondida, las cuatro celdas y el total (20) se publican',
  'D_Z salió «' || pg_temp.celdas(:'GORE', 5, :'D_Z') || '»; debía ser 5/5/5/5/20 (la regla no es suprimirlo todo)') AS resultado;

-- ===========================================================================
-- 331-Q — QUIÉN NO CUENTA.
-- ===========================================================================
\echo '331-Q — quién no cuenta nada'
SELECT pg_temp.veredicto(pg_temp.procesos(:'CORFO', 'observacion', 5) = 0,
  '331-Q-1', 'CORFO (estado, misma región, sin relación): 0', 'CORFO cuenta procesos sin relación') AS resultado;
SELECT pg_temp.veredicto(pg_temp.procesos(:'OPE_N', 'observacion', 5) = 0,
  '331-Q-2', 'la Secretaría Técnica (operador, sin relación) por esta vía: 0', 'la Secretaría Técnica cuenta por la vía del gobierno regional') AS resultado;
SELECT pg_temp.veredicto(pg_temp.procesos(:'UNI_N', 'observacion', 5) = 0,
  '331-Q-3', 'la universidad de la región: 0', 'la universidad cuenta procesos') AS resultado;
SELECT pg_temp.veredicto(pg_temp.procesos(:'EMP_N2', 'observacion', 5) = 0,
  '331-Q-4', 'una empresa ajena de la región: 0', 'una empresa ajena cuenta los procesos de otra') AS resultado;
SELECT pg_temp.veredicto(pg_temp.procesos(:'EMP_N', 'observacion', 5) = 0,
  '331-Q-5', 'la propia empresa dueña, por esta vía: 0 (lo suyo lo lee por sus rutas)', 'la empresa cuenta por la vía del gobierno regional') AS resultado;
SELECT pg_temp.veredicto(pg_temp.procesos(:'GORE_R', 'observacion', 5) = 0,
  '331-Q-6', 'el organismo con la relación REVOCADA: 0', 'la relación revocada sigue contando') AS resultado;
SELECT pg_temp.veredicto(pg_temp.procesos(NULL, 'observacion', 5) = 0,
  '331-Q-7', 'sin inquilino: 0', 'sin inquilino se cuentan procesos') AS resultado;
SELECT pg_temp.veredicto(pg_temp.procesos(:'GORE', '', 5) = 0,
  '331-Q-8a', 'el gobierno regional sin alcance: 0', 'sin alcance se cuentan procesos') AS resultado;
SELECT pg_temp.veredicto(pg_temp.procesos(:'GORE', 'region', 5) = 0,
  '331-Q-8b', 'con el alcance «region» (el de la universidad): 0', 'con «region» se cuentan procesos') AS resultado;
SELECT pg_temp.veredicto(pg_temp.procesos(:'GORE', 'admisibilidad', 5) = 0,
  '331-Q-8c', 'con el alcance «admisibilidad»: 0', 'con «admisibilidad» se cuentan procesos') AS resultado;
SELECT pg_temp.veredicto(pg_temp.procesos(:'GORE', 'plataforma', 5) = 0,
  '331-Q-8d', 'con el alcance «plataforma»: 0', 'con «plataforma» se cuentan procesos') AS resultado;
SELECT pg_temp.veredicto(pg_temp.procesos(:'GORE', 'matching', 5) = 0 AND pg_temp.procesos(:'GORE', 'invitacion', 5) = 0,
  '331-Q-8e', 'con «matching» o «invitacion»: 0', 'con «matching» o «invitacion» se cuentan procesos') AS resultado;
SELECT pg_temp.veredicto(pg_temp.procesos(:'GORE', 'OBSERVACION', 5) = 0,
  '331-Q-8f', 'con «OBSERVACION» en mayúsculas: 0 (el valor es exacto)', 'el alcance se compara sin exactitud') AS resultado;

-- ===========================================================================
-- 331-D — LECTURA DIRECTA: NINGUNA FILA SE ABRE.
-- ===========================================================================
\echo '331-D — el gobierno regional no lee filas del proceso por SELECT directo'
SELECT pg_temp.veredicto(pg_temp.cuenta(:'GORE', 'observacion',
         format('SELECT count(*) FROM challenge WHERE organization_id IN (%L, %L)', :'EMP_N', :'EMP_N2')) = 0,
  '331-D-1', 'challenge de las empresas que observa: 0 filas (ni objetivo, ni alcance, ni motivo de cierre)',
  'el gobierno regional lee filas de challenge') AS resultado;
SELECT pg_temp.veredicto(pg_temp.cuenta(:'GORE', 'observacion',
         format('SELECT count(*) FROM match_candidate WHERE organization_id IN (%L, %L)', :'EMP_N', :'EMP_N2')) = 0,
  '331-D-2', 'match_candidate: 0 filas (ni candidatos, ni descartados, ni fundamentos)',
  'el gobierno regional lee candidatos') AS resultado;
SELECT pg_temp.veredicto(pg_temp.cuenta(:'GORE', 'observacion',
         format('SELECT count(*) FROM collaboration_invitation WHERE organization_id IN (%L, %L)', :'EMP_N', :'EMP_N2')) = 0,
  '331-D-3', 'collaboration_invitation: 0 filas (ni mensajes, ni notas, ni a quién se invitó)',
  'el gobierno regional lee invitaciones') AS resultado;
SELECT pg_temp.veredicto(pg_temp.cuenta(:'GORE', 'observacion',
         format('SELECT count(*) FROM challenge c, vt_procesos_que_observa(5) p WHERE c.id = p.challenge_id AND c.organization_id = %L', :'EMP_N')) = 0,
  '331-D-4', 'unir la función con challenge no abre la fila: 0',
  'unir la función con challenge devuelve filas de challenge') AS resultado;
SELECT pg_temp.veredicto(pg_temp.despues(:'GORE') = :'GORE' || '|observacion',
  '331-D-5', 'tras la llamada el inquilino y el alcance son los de quien llama',
  'tras la llamada quedó «' || pg_temp.despues(:'GORE') || '»') AS resultado;
SELECT pg_temp.veredicto(
  (SELECT string_agg(a.attname, ',' ORDER BY a.attnum) FROM pg_proc p, unnest(p.proargnames) WITH ORDINALITY a(attname, attnum)
    WHERE p.oid = 'public.vt_procesos_que_observa(integer)'::regprocedure)
  = 'p_k,challenge_id,title,status,region,published_at,closed_at,invitaciones_enviadas,invitaciones_aceptadas,invitaciones_rechazadas,invitaciones_expiradas,invitaciones_total',
  '331-D-6', 'la función devuelve sólo id, título, estado, región, dos fechas y cinco recuentos: ningún nombre, texto ni persona',
  'la función devuelve otras columnas') AS resultado;

-- ===========================================================================
-- 331-W — EL GOBIERNO REGIONAL NO ESCRIBE.
-- ===========================================================================
\echo '331-W — el gobierno regional no escribe el proceso'
SELECT pg_temp.veredicto(pg_temp.intento(:'GORE', 'observacion', :'IDENT', format(
    'INSERT INTO match_candidate (organization_id, challenge_id, capability_id, origin, rationale, created_by) '
    'VALUES (%L, %L, %L, ''manual'', ''Fundamento suficiente para discutirlo.'', %L)', :'EMP_N', :'D_GRA', :'K2', :'IDENT'))
  LIKE 'rechazado-%',
  '331-W-1', 'proponer un candidato en un desafío observado: rechazado',
  'el gobierno regional propuso un candidato') AS resultado;
SELECT pg_temp.veredicto(pg_temp.intento(:'GORE', 'observacion', :'IDENT', format(
    'UPDATE match_candidate SET status = ''descartado'', discarded_reason = ''Fuera'' WHERE id = %L', :'C_PUB'))
  IN ('cero', 'rechazado-rls', 'rechazado-permiso'),
  '331-W-2', 'descartar un candidato: 0 filas o rechazado', 'el gobierno regional descartó un candidato') AS resultado;
SELECT pg_temp.veredicto(pg_temp.intento(:'GORE', 'observacion', :'IDENT', format(
    'INSERT INTO collaboration_invitation (organization_id, candidate_id, sent_by, expires_at) VALUES (%L, %L, %L, now() + interval ''7 days'')',
    :'EMP_N', :'C_GRA', :'IDENT'))
  LIKE 'rechazado-%',
  '331-W-3', 'invitar: rechazado', 'el gobierno regional envió una invitación') AS resultado;
SELECT pg_temp.veredicto(pg_temp.intento(:'GORE', 'observacion', :'IDENT', format(
    'UPDATE collaboration_invitation SET status = ''expirada'' WHERE challenge_id = %L', :'D_PUB'))
  IN ('cero', 'rechazado-rls', 'rechazado-permiso'),
  '331-W-4', 'vencer invitaciones: 0 filas o rechazado', 'el gobierno regional venció invitaciones') AS resultado;
SELECT pg_temp.veredicto(pg_temp.intento(:'GORE', 'observacion', :'IDENT', format(
    'UPDATE challenge SET title = ''Reescrito'' WHERE id = %L', :'D_PUB'))
  IN ('cero', 'rechazado-rls', 'rechazado-permiso'),
  '331-W-5', 'reescribir el desafío observado: 0 filas o rechazado', 'el gobierno regional reescribió el desafío') AS resultado;
SELECT pg_temp.veredicto(pg_temp.intento(:'GORE', 'observacion', :'IDENT', format(
    'UPDATE challenge SET status = ''closed'', closed_at = now(), closed_by = %L, closure_reason = ''Cerrado por quien observa'' WHERE id = %L', :'IDENT', :'D_PUB'))
  IN ('cero', 'rechazado-rls', 'rechazado-permiso'),
  '331-W-6', 'cerrar el desafío observado: 0 filas o rechazado', 'el gobierno regional cerró el desafío') AS resultado;
SELECT pg_temp.veredicto(pg_temp.intento(:'GORE', 'observacion', :'IDENT', format(
    'DELETE FROM collaboration_invitation WHERE challenge_id = %L', :'D_PUB'))
  IN ('cero', 'rechazado-rls', 'rechazado-permiso'),
  '331-W-7', 'borrar invitaciones: 0 filas o rechazado', 'el gobierno regional borró invitaciones') AS resultado;

-- ===========================================================================
-- 331-M — MUTACIONES DE LA FUNCIÓN.
-- ===========================================================================
RESET ROLE;

\echo '331-M-1 — mutación: sin el suelo de k, un p_k = 1 publica la rechazada (1)'
SAVEPOINT m1;
SELECT pg_temp.mutar('greatest(COALESCE(p_k, 0), 5)', 'COALESCE(p_k, 0)') AS mutada \gset
SET LOCAL ROLE vt_app_runtime;
SELECT pg_temp.veredicto(:'mutada'::boolean AND pg_temp.celdas(:'GORE', 1, :'D_PUB') <> '6/5/-/-/-',
  '331-M-1', 'la suite detecta la mutación: sin el suelo, D_PUB sale «' || pg_temp.celdas(:'GORE', 1, :'D_PUB') || '»',
  'sin el suelo de 5 nada cambia: 331-N-5 no mide el suelo') AS resultado;
RESET ROLE;
ROLLBACK TO SAVEPOINT m1;

\echo '331-M-2 — mutación: sin exigir cero escondidas, el total de D_PUB (12) sale'
SAVEPOINT m2;
SELECT pg_temp.mutar(' AND e.n_escondidas = 0 THEN', ' THEN') AS mutada \gset
SET LOCAL ROLE vt_app_runtime;
SELECT pg_temp.veredicto(:'mutada'::boolean AND pg_temp.celdas(:'GORE', 5, :'D_PUB') = '6/5/-/-/12',
  '331-M-2', 'la suite detecta la mutación: sin exigir cero escondidas, D_PUB publica el total y la diferencia revela lo escondido',
  'sin exigir cero escondidas nada cambia: 331-N-1 no lo mide') AS resultado;
RESET ROLE;
ROLLBACK TO SAVEPOINT m2;

\echo '331-M-3 — mutación: sin exigir invitación, el publicado sin invitar aparece'
SAVEPOINT m3;
SELECT pg_temp.mutar('JOIN public.collaboration_invitation i', 'LEFT JOIN public.collaboration_invitation i') AS mutada \gset
SET LOCAL ROLE vt_app_runtime;
SELECT pg_temp.veredicto(:'mutada'::boolean AND pg_temp.cuenta_el(:'GORE', 'observacion', :'D_SIN') = 1,
  '331-M-3', 'la suite detecta la mutación: sin exigir invitación, D_SIN aparece',
  'sin exigir invitación D_SIN sigue fuera: 331-R-5 no lo mide') AS resultado;
RESET ROLE;
ROLLBACK TO SAVEPOINT m3;

\echo '331-M-4 — mutación: sin el filtro de estado (y sin exigir invitación), el borrador aparece'
SAVEPOINT m4;
SELECT pg_temp.mutar('JOIN public.collaboration_invitation i', 'LEFT JOIN public.collaboration_invitation i')
   AND pg_temp.mutar('AND c.status IN (''published'', ''closed'')
           AND c.sent_to_matching_at IS NOT NULL', '') AS mutada \gset
SET LOCAL ROLE vt_app_runtime;
SELECT pg_temp.veredicto(:'mutada'::boolean AND pg_temp.cuenta_el(:'GORE', 'observacion', :'D_BOR') = 1
                         AND pg_temp.cuenta_el(:'GORE', 'observacion', :'D_ADM') = 1,
  '331-M-4', 'la suite detecta la mutación: sin el filtro de estado, el borrador y el admisible aparecen',
  'sin el filtro de estado nada cambia: 331-R-6 a 331-R-8 no lo miden') AS resultado;
RESET ROLE;
ROLLBACK TO SAVEPOINT m4;

\echo '331-M-5 — mutación: sin reponer el inquilino, la sesión queda con el de la empresa'
SAVEPOINT m5;
SELECT pg_temp.mutar('    PERFORM set_config(''vt.organization_id'', v_inquilino, true);
    PERFORM set_config(''vt.alcance'', v_alcance, true);
  END LOOP;

  -- Repone también si no hubo ninguna empresa (no cambió nada, pero no cuesta).
  PERFORM set_config(''vt.organization_id'', v_inquilino, true);
  PERFORM set_config(''vt.alcance'', v_alcance, true);', '  END LOOP;') AS mutada \gset
SET LOCAL ROLE vt_app_runtime;
SELECT pg_temp.veredicto(:'mutada'::boolean AND pg_temp.despues(:'GORE') <> :'GORE' || '|observacion',
  '331-M-5', 'la suite detecta la mutación: sin reponer, queda «' || pg_temp.despues(:'GORE') || '»',
  'sin reponer nada cambia: 331-D-5 no lo mide') AS resultado;
RESET ROLE;
ROLLBACK TO SAVEPOINT m5;

\echo '331-M-6 — mutación: la llave de la 0112 sin la relación, CORFO cuenta'
SAVEPOINT m6;
CREATE OR REPLACE FUNCTION vt_empresas_que_observa() RETURNS uuid[] LANGUAGE sql STABLE AS $$
  SELECT CASE
    WHEN current_setting('vt.alcance', true) IS DISTINCT FROM 'observacion' THEN '{}'::uuid[]
    ELSE COALESCE((
      SELECT array_agg(duena.id)
        FROM organization lectora
        JOIN organization duena ON duena.id <> lectora.id
       WHERE lectora.id = NULLIF(current_setting('vt.organization_id', true), '')::uuid
         AND lectora.kind = 'estado'
         AND duena.kind = 'empresa'
         AND NULLIF(btrim(duena.region), '') IS NOT NULL
         AND lower(btrim(duena.region)) = lower(btrim(lectora.region))
    ), '{}'::uuid[])
  END
$$;
SET LOCAL ROLE vt_app_runtime;
SELECT pg_temp.veredicto(pg_temp.procesos(:'CORFO', 'observacion', 5) > 0,
  '331-M-6', 'la suite detecta la mutación: sin la relación, CORFO cuenta ' || pg_temp.procesos(:'CORFO', 'observacion', 5) || ' proceso(s)',
  'sin la relación CORFO sigue en 0: 331-Q-1 no mide la llave de la 0112') AS resultado;
RESET ROLE;
ROLLBACK TO SAVEPOINT m6;

\echo '331-M-0 — control: sin mutar, el gobierno regional cuenta lo mismo que al principio'
SET LOCAL ROLE vt_app_runtime;
SELECT pg_temp.veredicto(pg_temp.procesos(:'GORE', 'observacion', 5) = 7 AND pg_temp.celdas(:'GORE', 5, :'D_PUB') = '6/5/-/-/-',
  '331-M-0', 'tras deshacer las mutaciones, 7 procesos y D_PUB 6/5/-/-/-',
  'las mutaciones no se deshicieron') AS resultado;
RESET ROLE;

ROLLBACK;
