-- necesidad-convertida-en-su-region.sql — suite de la PROPUESTA 0092 (#327).
--
-- ╔═══════════════════════════════════════════════════════════════════════════╗
-- ║ ESTA SUITE FIJA POLÍTICA. VALE SÓLO SI EL DUEÑO RATIFICA I-5 E I-6.         ║
-- ╚═══════════════════════════════════════════════════════════════════════════╝
-- Mide quién lee una necesidad ajena, desde qué estado y con qué regla de
-- región, tal como lo deja la migración 0092, que es una propuesta SIN SELLAR
-- (interinas I-5 e I-6 del 07-10-2026, `gobernanza/DECISIONES_INTERINAS_2026-10-07.md`,
-- sin ratificar). Sobre una base sin la 0092 esta suite sale en ROJO: es su
-- prueba de que la propuesta hace algo.
--
-- Lo que NO depende de esa decisión —otra empresa no lee, el borrador no sale,
-- nadie escribe lo ajeno— está en `cross-tenant.sql` (327-A0 a 327-A7) y vale
-- pase lo que pase. Aquí cada veredicto lleva su grupo en el identificador:
--
--   327-B-…   FIJA POLÍTICA: cambia de signo si el dueño decide otra cosa.
--   327-G-…   FIJA POLÍTICA y además depende de la decisión nº 2 (quién es
--             «gobierno regional»): mide una política que la 0092 NO instala;
--             la suite la crea dentro de su transacción y la deshace.
--   327-A-…   NO depende de la política: la escritura sigue denegada también
--             sobre la necesidad que sí se lee.
--
-- Requisitos: VT-M03-RF-008 (P0, confidencialidad), VT-SEC-TEN-001/004.
--
-- Todo ocurre en UNA transacción que termina en ROLLBACK. La partida se siembra
-- como superusuario, con sus propias organizaciones, persona e identidad (no
-- depende del seed de desarrollo); los casos corren como `vt_app_runtime` (sin
-- superusuario y sin BYPASSRLS), con el inquilino en `vt.organization_id` y el
-- alcance en `vt.alcance`, que es como los fija el API.
--
-- `pg_temp.ve` y `pg_temp.cuenta` fijan inquilino y alcance, leen y retiran el
-- alcance. `pg_temp.intento` deshace SIEMPRE lo que ejecuta y dice qué hizo el
-- motor: 'aceptado', 'cero' (RLS dejó la fila fuera), 'rechazado-rls',
-- 'rechazado-permiso' o 'rechazado-otro'.

\set ON_ERROR_STOP on

\set IDENT  'b3270000-0000-4000-8000-0000000000f1'
\set PERS   'b3270000-0000-4000-8000-0000000000f0'
-- Organizaciones. La región va entre paréntesis.
\set EMP_N  'b3270000-0000-4000-8000-000000000001'
\set EMP_N2 'b3270000-0000-4000-8000-000000000002'
\set EMP_B  'b3270000-0000-4000-8000-000000000003'
\set EMP_S  'b3270000-0000-4000-8000-000000000004'
\set UNI_N  'b3270000-0000-4000-8000-000000000005'
\set UNI_N2 'b3270000-0000-4000-8000-000000000006'
\set UNI_S  'b3270000-0000-4000-8000-000000000007'
\set EST_1  'b3270000-0000-4000-8000-000000000008'
\set EST_2  'b3270000-0000-4000-8000-000000000009'
\set EST_B  'b3270000-0000-4000-8000-00000000000a'
\set OPE_N  'b3270000-0000-4000-8000-00000000000b'
-- Necesidades.
\set N_CONV 'b3270000-0000-4000-8000-000000000011'
\set N_BORR 'b3270000-0000-4000-8000-000000000012'
\set N_ESTR 'b3270000-0000-4000-8000-000000000013'
\set N_ARCH 'b3270000-0000-4000-8000-000000000014'
\set N_BIO  'b3270000-0000-4000-8000-000000000015'
\set N_SINR 'b3270000-0000-4000-8000-000000000016'
\set N_UNI  'b3270000-0000-4000-8000-000000000017'
-- Hijas de N_CONV.
\set DOC    'b3270000-0000-4000-8000-000000000021'
\set DESAF  'b3270000-0000-4000-8000-000000000022'

BEGIN;

CREATE FUNCTION pg_temp.fijar(p_org uuid, p_alcance text) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('vt.organization_id', COALESCE(p_org::text, ''), true);
  PERFORM set_config('vt.alcance', COALESCE(p_alcance, ''), true);
END
$$;

-- ¿Cuántas veces ve el inquilino ESA necesidad? (0 o 1.)
CREATE FUNCTION pg_temp.ve(p_org uuid, p_alcance text, p_need uuid) RETURNS bigint
LANGUAGE plpgsql AS $$
DECLARE n bigint;
BEGIN
  PERFORM pg_temp.fijar(p_org, p_alcance);
  SELECT count(*) INTO n FROM need WHERE id = p_need;
  PERFORM set_config('vt.alcance', '', true);
  RETURN n;
END
$$;

-- El resultado de una consulta de recuento cualquiera, con ese inquilino y alcance.
CREATE FUNCTION pg_temp.cuenta(p_org uuid, p_alcance text, p_sql text) RETURNS bigint
LANGUAGE plpgsql AS $$
DECLARE n bigint;
BEGIN
  PERFORM pg_temp.fijar(p_org, p_alcance);
  EXECUTE p_sql INTO n;
  PERFORM set_config('vt.alcance', '', true);
  RETURN n;
END
$$;

CREATE FUNCTION pg_temp.intento(p_org uuid, p_alcance text, p_sql text) RETURNS text
LANGUAGE plpgsql AS $$
DECLARE n bigint;
BEGIN
  PERFORM pg_temp.fijar(p_org, p_alcance);
  BEGIN
    EXECUTE p_sql;
    GET DIAGNOSTICS n = ROW_COUNT;
    RAISE EXCEPTION USING ERRCODE = 'VT000', MESSAGE = n::text;
  EXCEPTION
    WHEN SQLSTATE 'VT000' THEN n := SQLERRM::bigint;
    WHEN OTHERS THEN
      PERFORM set_config('vt.alcance', '', true);
      IF SQLERRM LIKE '%row-level security%' THEN RETURN 'rechazado-rls'; END IF;
      IF SQLERRM LIKE '%permission denied%'  THEN RETURN 'rechazado-permiso'; END IF;
      RETURN 'rechazado-otro';
  END;
  PERFORM set_config('vt.alcance', '', true);
  IF n = 0 THEN RETURN 'cero'; END IF;
  RETURN 'aceptado';
END
$$;

CREATE FUNCTION pg_temp.veredicto(p_bien boolean, p_id text, p_si text, p_no text) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN p_bien IS TRUE THEN 'PASA  ' || p_id || ' (' || p_si || ')'
              ELSE 'FALLA ' || p_id || ' (' || p_no || ')' END
$$;

-- ---------------------------------------------------------------------------
\echo '== Partida: cuatro empresas, tres universidades, tres organismos del Estado y un operador; la empresa de Ñuble tiene una necesidad en cada estado =='
INSERT INTO person (id, full_name) VALUES (:'PERS', 'Persona de la suite 327');
INSERT INTO vt_identity (id, person_id) VALUES (:'IDENT', :'PERS');

INSERT INTO organization (id, legal_name, kind, region) VALUES
  (:'EMP_N',  'Empresa Uno de Ñuble',            'empresa',     'Ñuble'),
  (:'EMP_N2', 'Empresa Dos de Ñuble',            'empresa',     'Ñuble'),
  (:'EMP_B',  'Empresa del Biobío',              'empresa',     'Biobío'),
  (:'EMP_S',  'Empresa sin región declarada',    'empresa',     NULL),
  (:'UNI_N',  'Universidad Uno de Ñuble',        'universidad', 'Ñuble'),
  (:'UNI_N2', 'Universidad Dos de Ñuble',        'universidad', 'Ñuble'),
  (:'UNI_S',  'Universidad sin región declarada','universidad', NULL),
  (:'EST_1',  'Organismo Público Uno de Ñuble',  'estado',      'Ñuble'),
  (:'EST_2',  'Organismo Público Dos de Ñuble',  'estado',      'Ñuble'),
  (:'EST_B',  'Organismo Público del Biobío',    'estado',      'Biobío'),
  (:'OPE_N',  'Operador de Ñuble',               'operador',    'Ñuble');

INSERT INTO need (id, organization_id, created_by, title, description, original_text, status) VALUES
  (:'N_CONV', :'EMP_N', :'IDENT', 'Convertida de la empresa de Ñuble',   'Texto de la necesidad', 'Texto original', 'converted'),
  (:'N_BORR', :'EMP_N', :'IDENT', 'Borrador de la empresa de Ñuble',     'Texto de la necesidad', 'Texto original', 'draft'),
  (:'N_ESTR', :'EMP_N', :'IDENT', 'Estructurada de la empresa de Ñuble', 'Texto de la necesidad', 'Texto original', 'structured'),
  (:'N_ARCH', :'EMP_N', :'IDENT', 'Archivada de la empresa de Ñuble',    'Texto de la necesidad', 'Texto original', 'archived'),
  (:'N_BIO',  :'EMP_B', :'IDENT', 'Convertida de la empresa del Biobío', 'Texto de la necesidad', 'Texto original', 'converted'),
  (:'N_SINR', :'EMP_S', :'IDENT', 'Convertida de la empresa sin región', 'Texto de la necesidad', 'Texto original', 'converted');

-- N_UNI es la necesidad convertida de una UNIVERSIDAD: una fila ANTERIOR a la
-- regla de la 0085 (producción tiene 2 así, medido sobre la copia del
-- 01-10-2026). Se planta con el disparador apagado sólo para esta sentencia.
ALTER TABLE need DISABLE TRIGGER need_la_registra_una_empresa;
INSERT INTO need (id, organization_id, created_by, title, status) VALUES
  (:'N_UNI', :'UNI_N2', :'IDENT', 'Convertida de una universidad de Ñuble', 'converted');
ALTER TABLE need ENABLE TRIGGER need_la_registra_una_empresa;

-- Las hijas de la necesidad convertida: una fila en cada tabla que la nombra.
INSERT INTO file_asset (id, organization_id, need_id, uploaded_by, file_name, mime_type, size_bytes, content) VALUES
  (:'DOC', :'EMP_N', :'N_CONV', :'IDENT', 'antecedentes.txt', 'text/plain', 3, 'abc');
INSERT INTO challenge (id, organization_id, need_id, created_by, title, objective, scope) VALUES
  (:'DESAF', :'EMP_N', :'N_CONV', :'IDENT', 'Desafío nacido de la convertida', 'Objetivo escrito', 'Alcance escrito');
INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type, subject_id, performed_by_ai, detail) VALUES
  (:'EMP_N', :'IDENT', 'NeedConverted', 'need', :'N_CONV', false, '{}'::jsonb);
INSERT INTO field_origin (organization_id, subject_type, subject_id, field, origin, decided_by) VALUES
  (:'EMP_N', 'need', :'N_CONV', 'title', 'manual', :'IDENT');
INSERT INTO ai_suggestion (organization_id, need_id, ref, kind, text) VALUES
  (:'EMP_N', :'N_CONV', 'sug-1', 'síntesis', 'Texto propuesto');
INSERT INTO ai_interaction (organization_id, requested_by, purpose, subject_type, subject_id, provider, model, outcome) VALUES
  (:'EMP_N', :'IDENT', 'AI-01', 'need', :'N_CONV', 'proveedor-de-prueba', 'modelo-de-prueba', 'ok');

SELECT pg_temp.veredicto(
  (SELECT count(*) FROM need WHERE id IN (:'N_CONV', :'N_BORR', :'N_ESTR', :'N_ARCH', :'N_BIO', :'N_SINR', :'N_UNI')) = 7
  AND (SELECT count(*) FROM organization WHERE id IN (:'EMP_N', :'EMP_N2', :'EMP_B', :'EMP_S', :'UNI_N', :'UNI_N2', :'UNI_S', :'EST_1', :'EST_2', :'EST_B', :'OPE_N')) = 11
  AND (SELECT count(*) FROM file_asset WHERE id = :'DOC') = 1,
  '327-B-00a', 'la partida existe: 11 organizaciones, 7 necesidades y las hijas de la convertida',
  'la partida no se sembró: el resto de la suite sería vacuo') AS resultado;

\echo '327-B-00b — la propuesta 0092 está aplicada en esta base'
SELECT pg_temp.veredicto(
  (SELECT count(*) FROM pg_policy
    WHERE polrelid = 'public.need'::regclass
      AND polname = 'need_convertida_la_lee_la_universidad_de_su_region'
      AND polcmd = 'r' AND polpermissive AND polwithcheck IS NULL) = 1
  AND to_regprocedure('public.vt_empresas_cuya_necesidad_convertida_lee(text)') IS NOT NULL,
  '327-B-00b', 'la política de la 0092 existe: permisiva, sólo de lectura y sin WITH CHECK',
  'la propuesta 0092 NO está aplicada: esta suite mide esa política y sin ella no vale') AS resultado;

\echo '327-B-00c — y no instala la política del gobierno regional (decisión nº 2: queda cerrada)'
SELECT pg_temp.veredicto(
  (SELECT count(*) FROM pg_policy WHERE polname = 'need_convertida_la_lee_el_gobierno_regional') = 0,
  '327-B-00c', 'no hay política para el gobierno regional',
  'la política del gobierno regional está instalada: alguien abrió la decisión nº 2') AS resultado;

SET LOCAL ROLE vt_app_runtime;

-- ===========================================================================
-- DECISIÓN Nº 1 — LA REGIÓN. Los cuatro casos, uno por uno.
-- ===========================================================================
\echo '327-B-REG — región declarada o no: los cuatro casos'
SELECT pg_temp.veredicto(pg_temp.ve(:'UNI_N', 'region', :'N_CONV') = 1,
  '327-B-REG-1', 'AMBAS declaran y es la MISMA: la universidad la lee',
  'ambas declaran la misma región y la universidad no la lee') AS resultado;
SELECT pg_temp.veredicto(pg_temp.ve(:'UNI_N', 'region', :'N_BIO') = 0,
  '327-B-REG-2', 'AMBAS declaran y es DISTINTA: no se lee',
  'la universidad leyó una necesidad de otra región') AS resultado;
SELECT pg_temp.veredicto(pg_temp.ve(:'UNI_N', 'region', :'N_SINR') = 0,
  '327-B-REG-3a', 'UNA sin declarar, la dueña: no se lee',
  'la dueña no declara región y la necesidad se leyó') AS resultado;
SELECT pg_temp.veredicto(pg_temp.ve(:'UNI_S', 'region', :'N_CONV') = 0,
  '327-B-REG-3b', 'UNA sin declarar, quien lee: no se lee',
  'quien lee no declara región y la necesidad se leyó') AS resultado;
SELECT pg_temp.veredicto(pg_temp.ve(:'UNI_S', 'region', :'N_SINR') = 0,
  '327-B-REG-4', 'NINGUNA declara: no se lee',
  'ninguna declara región y la necesidad se leyó') AS resultado;

\echo '327-B-REG-5/6 — la comparación es la de la 0081 y la 0083 (sin mayúsculas ni espacios de borde); una región en blanco es una región sin declarar'
SAVEPOINT region_escrita_de_otra_forma;
  RESET ROLE;
  UPDATE organization SET region = '  ÑUBLE ' WHERE id = :'EMP_N';
  SET LOCAL ROLE vt_app_runtime;
  SELECT pg_temp.veredicto(pg_temp.ve(:'UNI_N', 'region', :'N_CONV') = 1,
    '327-B-REG-5', '«  ÑUBLE » y «Ñuble» son la misma región',
    'la misma región escrita con otras mayúsculas y espacios no se reconoció') AS resultado;
  RESET ROLE;
  UPDATE organization SET region = '   ' WHERE id = :'EMP_N';
  SET LOCAL ROLE vt_app_runtime;
  SELECT pg_temp.veredicto(pg_temp.ve(:'UNI_N', 'region', :'N_CONV') = 0,
    '327-B-REG-6', 'una región en blanco cuenta como sin declarar: no se lee',
    'una región en blanco se tomó como declarada') AS resultado;
ROLLBACK TO SAVEPOINT region_escrita_de_otra_forma;

\echo '327-B-REG-7 — CONTRASTE: por id y con el alcance de la 0083, la misma universidad SÍ lee aunque no declare región (la 0083 abre en ese caso)'
SELECT pg_temp.veredicto(
  pg_temp.ve(:'UNI_S', 'admisibilidad', :'N_CONV') = 1 AND pg_temp.ve(:'UNI_S', 'admisibilidad', :'N_SINR') = 1,
  '327-B-REG-7', 'con vt.alcance = admisibilidad la universidad sin región lee las dos convertidas: la regla de la 0083 y la de la 0092 difieren',
  'la 0083 ya no abre cuando falta la región: el contraste que documenta la decisión nº 1 cambió') AS resultado;

-- ===========================================================================
-- DESDE QUÉ ESTADO.
-- ===========================================================================
\echo '327-B-EST — sólo converted'
SELECT pg_temp.veredicto(pg_temp.ve(:'UNI_N', 'region', e.need) = e.esperado,
  '327-B-EST-' || e.n, e.estado || ': ' || CASE e.esperado WHEN 1 THEN 'se lee' ELSE 'no se lee' END,
  e.estado || ': la universidad ' || CASE e.esperado WHEN 1 THEN 'no la leyó' ELSE 'la leyó' END) AS resultado
  FROM (VALUES (1, 'borrador (draft)',          :'N_BORR'::uuid, 0),
               (2, 'estructurada (structured)', :'N_ESTR'::uuid, 0),
               (3, 'convertida (converted)',    :'N_CONV'::uuid, 1),
               (4, 'archivada (archived)',      :'N_ARCH'::uuid, 0)) AS e(n, estado, need, esperado)
 ORDER BY e.n;

\echo '327-B-EST-5 — si la dueña archiva la convertida, deja de leerse'
SAVEPOINT se_archiva;
  SELECT pg_temp.fijar(:'EMP_N', '');
  UPDATE need SET status = 'archived', updated_at = now() WHERE id = :'N_CONV';
  SELECT pg_temp.veredicto(pg_temp.ve(:'UNI_N', 'region', :'N_CONV') = 0,
    '327-B-EST-5', 'archivada después de convertida: la universidad deja de leerla',
    'la universidad sigue leyendo una necesidad que ya no está convertida') AS resultado;
ROLLBACK TO SAVEPOINT se_archiva;

-- ===========================================================================
-- QUIÉN.
-- ===========================================================================
\echo '327-B-QUI — quién lee la convertida de la empresa de Ñuble con el alcance declarado'
SELECT pg_temp.veredicto(pg_temp.ve(q.org, 'region', :'N_CONV') = q.esperado,
  '327-B-QUI-' || q.n, q.quien || ': ' || CASE q.esperado WHEN 1 THEN 'la lee' ELSE 'no la lee' END,
  q.quien || ': ' || CASE q.esperado WHEN 1 THEN 'no la leyó' ELSE 'la leyó' END) AS resultado
  FROM (VALUES (1, 'la universidad de su región',               :'UNI_N'::uuid,  1),
               (2, 'la otra universidad de su región',          :'UNI_N2'::uuid, 1),
               (3, 'OTRA EMPRESA de su región',                 :'EMP_N2'::uuid, 0),
               (4, 'el OPERADOR de su región',                  :'OPE_N'::uuid,  0),
               (5, 'un ORGANISMO DEL ESTADO de su región',      :'EST_1'::uuid,  0),
               (6, 'nadie (sin inquilino)',                     NULL::uuid,      0)) AS q(n, quien, org, esperado)
 ORDER BY q.n;

\echo '327-B-QUI-7 — sin declarar el alcance, la universidad no la lee (listados que no lo declaran no cambian)'
SELECT pg_temp.veredicto(pg_temp.ve(:'UNI_N', '', :'N_CONV') = 0,
  '327-B-QUI-7', 'universidad sin alcance: 0 filas',
  'la universidad leyó la convertida sin declarar el alcance') AS resultado;

\echo '327-B-QUI-8 — sólo las de EMPRESAS: la convertida de otra universidad de su región no se lee'
SELECT pg_temp.veredicto(pg_temp.ve(:'UNI_N', 'region', :'N_UNI') = 0,
  '327-B-QUI-8', 'la dueña no es empresa: no se comparte',
  'la universidad leyó la necesidad de otra universidad') AS resultado;

\echo '327-B-QUI-9 — la universidad de Ñuble lee EXACTAMENTE una necesidad ajena, y los demás ninguna'
SELECT pg_temp.veredicto(
  pg_temp.cuenta(q.org, 'region', format('SELECT count(*) FROM need WHERE organization_id <> %L', q.org)) = q.esperado,
  '327-B-QUI-9' || q.letra, q.quien || ': ' || q.esperado || ' ajena(s)',
  q.quien || ': no lee ' || q.esperado || ' ajena(s)') AS resultado
  FROM (VALUES ('a', 'universidad de Ñuble',      :'UNI_N'::uuid, 1),
               ('b', 'universidad sin región',    :'UNI_S'::uuid, 0),
               ('c', 'otra empresa de Ñuble',     :'EMP_N2'::uuid, 0),
               ('d', 'operador de Ñuble',         :'OPE_N'::uuid, 0),
               ('e', 'organismo del Estado',      :'EST_1'::uuid, 0)) AS q(letra, quien, org, esperado)
 ORDER BY q.letra;

\echo '327-B-QUI-10 — los dos alcances NO se suman: con «region» el operador no lee ni lo que la 0081 le abre con «admisibilidad»'
SAVEPOINT desafio_enviado;
  SELECT pg_temp.fijar(:'EMP_N', '');
  UPDATE challenge SET status = 'submitted', updated_at = now() WHERE id = :'DESAF';
  SELECT pg_temp.veredicto(
    pg_temp.ve(:'OPE_N', 'admisibilidad', :'N_CONV') = 1 AND pg_temp.ve(:'OPE_N', 'region', :'N_CONV') = 0,
    '327-B-QUI-10', 'operador con desafío enviado: lee con «admisibilidad» (0081) y no con «region»',
    'el alcance «region» abrió al operador una lectura de la 0081, o la 0081 dejó de abrirla') AS resultado;
  SELECT pg_temp.veredicto(
    pg_temp.cuenta(:'UNI_N', 'region', format('SELECT count(*) FROM challenge WHERE id = %L', :'DESAF')) = 0,
    '327-B-QUI-11', 'la universidad no lee el desafío, ni enviado',
    'la universidad leyó el desafío de la empresa') AS resultado;
ROLLBACK TO SAVEPOINT desafio_enviado;

-- ===========================================================================
-- TABLAS HIJAS — ninguna se abre.
-- ===========================================================================
\echo '327-B-HIJ — la universidad que lee la necesidad no lee ninguna de sus hijas con el alcance «region»'
SELECT pg_temp.veredicto(pg_temp.cuenta(:'UNI_N', 'region', h.consulta) = 0,
  '327-B-HIJ-' || h.n, h.tabla || ': 0 filas',
  h.tabla || ': la universidad leyó filas de la dueña') AS resultado
  FROM (VALUES
    (1, 'file_asset (documentos)',  format('SELECT count(*) FROM file_asset WHERE organization_id = %L', :'EMP_N')),
    (2, 'challenge',                format('SELECT count(*) FROM challenge WHERE organization_id = %L', :'EMP_N')),
    (3, 'audit_event (bitácora)',   format('SELECT count(*) FROM audit_event WHERE organization_id = %L', :'EMP_N')),
    (4, 'field_origin',             format('SELECT count(*) FROM field_origin WHERE organization_id = %L', :'EMP_N')),
    (5, 'ai_suggestion',            format('SELECT count(*) FROM ai_suggestion WHERE organization_id = %L', :'EMP_N')),
    (6, 'ai_interaction',           format('SELECT count(*) FROM ai_interaction WHERE organization_id = %L', :'EMP_N'))
  ) AS h(n, tabla, consulta)
 ORDER BY h.n;

-- ===========================================================================
-- ESCRITURA — no depende de la política: se mide sobre la necesidad que SÍ se lee.
-- ===========================================================================
\echo '327-A-ESC — la universidad LEE la convertida y no la escribe'
SELECT pg_temp.veredicto(pg_temp.intento(:'UNI_N', 'region', e.sentencia) = ANY (e.admitidos),
  '327-A-ESC-' || e.n, e.que,
  e.que || ' → el motor dijo «' || pg_temp.intento(:'UNI_N', 'region', e.sentencia) || '»') AS resultado
  FROM (VALUES
    (1, 'no le cambia el título: 0 filas', ARRAY['cero'],
        format('UPDATE need SET title = %L WHERE id = %L', 'reescrita', :'N_CONV')),
    (2, 'no le cambia el estado: 0 filas', ARRAY['cero'],
        format('UPDATE need SET status = %L WHERE id = %L', 'draft', :'N_CONV')),
    (3, 'no se la apropia: 0 filas', ARRAY['cero'],
        format('UPDATE need SET organization_id = vt_current_org() WHERE id = %L', :'N_CONV')),
    (4, 'no la borra', ARRAY['cero', 'rechazado-permiso'],
        format('DELETE FROM need WHERE id = %L', :'N_CONV')),
    (5, 'no crea una necesidad en la empresa: lo rechaza la RLS', ARRAY['rechazado-rls'],
        format('INSERT INTO need (organization_id, created_by, title) VALUES (%L, %L, %L)', :'EMP_N', :'IDENT', 'colada')),
    (6, 'no adjunta un documento a nombre de la dueña: lo rechaza la RLS', ARRAY['rechazado-rls'],
        format('INSERT INTO file_asset (organization_id, need_id, uploaded_by, file_name, mime_type, size_bytes, content) VALUES (%L, %L, %L, %L, %L, 3, %L)',
               :'EMP_N', :'N_CONV', :'IDENT', 'colado.txt', 'text/plain', 'abc')),
    (7, 'no escribe en la bitácora de la dueña: lo rechaza la RLS', ARRAY['rechazado-rls'],
        format('INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type, subject_id, performed_by_ai, detail) VALUES (%L, %L, %L, %L, %L, false, %L::jsonb)',
               :'EMP_N', :'IDENT', 'NeedUpdated', 'need', :'N_CONV', '{}')),
    (8, 'no deja una sugerencia a nombre de la dueña: lo rechaza la RLS', ARRAY['rechazado-rls'],
        format('INSERT INTO ai_suggestion (organization_id, need_id, ref, kind, text) VALUES (%L, %L, %L, %L, %L)',
               :'EMP_N', :'N_CONV', 'sug-9', 'síntesis', 'colada')),
    (9, 'ni cuelga una sugerencia PROPIA de la necesidad ajena (I-8: no la estructura): lo rechaza la clave', ARRAY['rechazado-otro'],
        format('INSERT INTO ai_suggestion (organization_id, need_id, ref, kind, text) VALUES (%L, %L, %L, %L, %L)',
               :'UNI_N', :'N_CONV', 'sug-9', 'síntesis', 'propia'))
  ) AS e(n, que, admitidos, sentencia)
 ORDER BY e.n;

\echo '327-A-ESC-10 — tras todos los intentos, la necesidad y sus hijas siguen como estaban'
RESET ROLE;
SELECT pg_temp.veredicto(
  (SELECT count(*) FROM need WHERE id = :'N_CONV' AND organization_id = :'EMP_N'
      AND title = 'Convertida de la empresa de Ñuble' AND status = 'converted') = 1
  AND (SELECT count(*) FROM need WHERE organization_id = :'EMP_N') = 4
  AND (SELECT count(*) FROM file_asset WHERE organization_id = :'EMP_N') = 1
  AND (SELECT count(*) FROM audit_event WHERE organization_id = :'EMP_N') = 1
  AND (SELECT count(*) FROM ai_suggestion WHERE need_id = :'N_CONV') = 1,
  '327-A-ESC-10', 'la empresa conserva sus 4 necesidades, su documento, su evento y su sugerencia',
  'algún intento dejó huella en lo de la empresa') AS resultado;
SET LOCAL ROLE vt_app_runtime;

-- ===========================================================================
-- EL PLAN EN CACHÉ — la misma sentencia, ocho veces, cambiando inquilino y alcance.
-- ===========================================================================
\echo '327-B-PLAN — la respuesta cambia con el inquilino y el alcance dentro de UNA transacción (la función es STABLE y va envuelta)'
SELECT pg_temp.veredicto(
  (SELECT string_agg(pg_temp.ve(v.org, v.alcance, :'N_CONV')::text, ',' ORDER BY v.n)
     FROM (VALUES (1, :'UNI_N'::uuid,  'region'),
                  (2, :'UNI_N'::uuid,  ''),
                  (3, :'UNI_N'::uuid,  'region'),
                  (4, :'EMP_N2'::uuid, 'region'),
                  (5, :'UNI_S'::uuid,  'region'),
                  (6, :'UNI_N2'::uuid, 'region'),
                  (7, :'OPE_N'::uuid,  'region'),
                  (8, :'UNI_N'::uuid,  'region')) AS v(n, org, alcance)) = '1,0,1,0,0,1,0,1',
  '327-B-PLAN-1', 'ocho ejecuciones seguidas: 1,0,1,0,0,1,0,1',
  'la respuesta no siguió al inquilino o al alcance: se reutilizó un resultado anterior') AS resultado;

-- ===========================================================================
-- DECISIÓN Nº 2 — EL GOBIERNO REGIONAL.
--
-- La 0092 deja esta política ESCRITA Y SIN EJECUTAR. Aquí se instala dentro de
-- la transacción (que termina en ROLLBACK) para medir qué haría: es la misma
-- sentencia que el bloque «GOBIERNO REGIONAL» de la migración.
-- ===========================================================================
\echo '== Se instala, sólo dentro de esta transacción, la política del gobierno regional =='
RESET ROLE;
DROP POLICY IF EXISTS need_convertida_la_lee_el_gobierno_regional ON need;
CREATE POLICY need_convertida_la_lee_el_gobierno_regional ON need
  FOR SELECT
  USING (
    status = 'converted'
    AND organization_id = ANY ((SELECT vt_empresas_cuya_necesidad_convertida_lee('estado'))::uuid[])
  );
SET LOCAL ROLE vt_app_runtime;

\echo '327-G — con esa política: el organismo del Estado de la región lee la convertida, y sólo eso'
SELECT pg_temp.veredicto(pg_temp.ve(:'EST_1', 'region', g.need) = g.esperado,
  '327-G-' || g.n, g.que || ': ' || CASE g.esperado WHEN 1 THEN 'la lee' ELSE 'no la lee' END,
  g.que || ': ' || CASE g.esperado WHEN 1 THEN 'no la leyó' ELSE 'la leyó' END) AS resultado
  FROM (VALUES (1, 'convertida de una empresa de su región', :'N_CONV'::uuid, 1),
               (2, 'borrador',                               :'N_BORR'::uuid, 0),
               (3, 'estructurada',                           :'N_ESTR'::uuid, 0),
               (4, 'archivada',                              :'N_ARCH'::uuid, 0),
               (5, 'convertida de otra región',              :'N_BIO'::uuid,  0),
               (6, 'convertida de una empresa sin región',   :'N_SINR'::uuid, 0),
               (7, 'convertida de una universidad',          :'N_UNI'::uuid,  0)) AS g(n, que, need, esperado)
 ORDER BY g.n;

SELECT pg_temp.veredicto(
  pg_temp.ve(:'EST_1', '', :'N_CONV') = 0 AND pg_temp.ve(:'EST_1', 'admisibilidad', :'N_CONV') = 0,
  '327-G-8', 'sin alcance, o con «admisibilidad», el organismo del Estado no lee nada',
  'el organismo del Estado leyó la convertida sin el alcance «region»') AS resultado;
SELECT pg_temp.veredicto(pg_temp.ve(:'EST_B', 'region', :'N_CONV') = 0,
  '327-G-9', 'el organismo del Estado de OTRA región no la lee',
  'un organismo del Estado de otra región leyó la convertida') AS resultado;
SELECT pg_temp.veredicto(
  pg_temp.ve(:'OPE_N', 'region', :'N_CONV') = 0 AND pg_temp.ve(:'EMP_N2', 'region', :'N_CONV') = 0,
  '327-G-10', 'con esa política el operador y la otra empresa siguen sin leerla',
  'la política del gobierno regional abrió la lectura al operador o a otra empresa') AS resultado;
SELECT pg_temp.veredicto(
  pg_temp.cuenta(:'EST_1', 'region', format('SELECT count(*) FROM file_asset WHERE organization_id = %L', :'EMP_N'))
  + pg_temp.cuenta(:'EST_1', 'region', format('SELECT count(*) FROM challenge WHERE organization_id = %L', :'EMP_N'))
  + pg_temp.cuenta(:'EST_1', 'region', format('SELECT count(*) FROM audit_event WHERE organization_id = %L', :'EMP_N')) = 0,
  '327-G-11', 'ni documentos, ni desafío, ni bitácora: 0 filas',
  'el organismo del Estado leyó una tabla hija de la necesidad') AS resultado;
SELECT pg_temp.veredicto(
  pg_temp.intento(:'EST_1', 'region', format('UPDATE need SET title = %L WHERE id = %L', 'reescrita', :'N_CONV')) = 'cero'
  AND pg_temp.intento(:'EST_1', 'region', format('DELETE FROM need WHERE id = %L', :'N_CONV')) IN ('cero', 'rechazado-permiso')
  AND pg_temp.intento(:'EST_1', 'region', format('INSERT INTO need (organization_id, created_by, title) VALUES (%L, %L, %L)', :'EMP_N', :'IDENT', 'colada')) = 'rechazado-rls',
  '327-G-12', 'la lee y no la escribe: ni modificar, ni borrar, ni crear a nombre de la empresa (I-12)',
  'el organismo del Estado escribió sobre una necesidad ajena') AS resultado;

\echo '327-G-13 — LO QUE LA BASE NO DISTINGUE: otro organismo del Estado de la región lee exactamente lo mismo'
SELECT pg_temp.veredicto(pg_temp.ve(:'EST_2', 'region', :'N_CONV') = 1,
  '327-G-13', 'el segundo organismo «estado» también la lee: la base no separa al que observa (GORE) de los que no (I-2: CORFO, SERCOTEC), ni de una Secretaría Técnica dada de alta como «estado»',
  'la base ya distingue entre organismos del Estado: la decisión nº 2 cambió y esta suite hay que reescribirla') AS resultado;

ROLLBACK;
