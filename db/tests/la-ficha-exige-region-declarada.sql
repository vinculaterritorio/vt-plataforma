-- la-ficha-exige-region-declarada.sql — suite de la migración 0093 (#327).
--
-- La 0083 abre a una universidad, POR FICHA, la necesidad convertida de una
-- empresa y sus documentos. Hasta la 0093 lo hacía también cuando alguna de las
-- dos organizaciones no declaraba región (`region IS NULL OR …`), y cuando las
-- dos la tenían en blanco. El dueño decidió el 13-10-2026 que la región no
-- declarada es acceso CERRADO por defecto
-- (`gobernanza/DECISIONES_DUENO_2026-10-13.md`, D-13.4). El listado de la 0092
-- ya lo cumplía; la ficha, no. La 0093 iguala la ficha al listado.
--
-- Qué mide, veredicto a veredicto:
--
--   F93-00…  la partida existe y la 0093 está aplicada.
--   F93-F-…  LA FICHA, caso a caso, sobre la necesidad Y su documento:
--              ambas declaran y es la misma ............ lee
--              ambas declaran y es distinta ............ no
--              una sin declarar (la dueña, o quien lee)  no
--              ninguna declara ......................... no
--              las dos en blanco ....................... no
--   F93-P-…  el criterio de «misma región» (`vt_misma_region_declarada`), con
--            literales: incluye las dos cadenas vacías, que la tabla no admite
--            (`organization_region_len` exige de 1 a 120 caracteres).
--   F93-L    UN SOLO CRITERIO: para cada par universidad–empresa, la ficha
--            (0083 + 0093, alcance `admisibilidad`) y el listado (0092, alcance
--            `region`) responden lo mismo. Son dos funciones —la 0092 está
--            sellada y lleva su comparación escrita dentro—; lo que las ata es
--            este veredicto. Sólo se mide si la 0092 está en la base.
--   F93-A-…  lo que la 0093 NO afloja: sin alcance, otra empresa, la bitácora
--            de la dueña, y una necesidad que deja de estar convertida.
--   F93-C-…  CONTRASTE, no es de la 0093: quien REVISA la admisibilidad (0081)
--            sigue leyendo aunque no se declare región. Esa regla es otra
--            decisión, no tomada: la 0093 no la toca, y aquí queda medido. El
--            día que se decida cerrarla, estos dos veredictos caen a propósito.
--
-- Todo ocurre en UNA transacción que termina en ROLLBACK. La partida se siembra
-- como superusuario, con sus propias organizaciones (no depende del seed de
-- desarrollo); los casos corren como `vt_app_runtime` (sin superusuario y sin
-- BYPASSRLS), con el inquilino en `vt.organization_id` y el alcance en
-- `vt.alcance`, que es como los fija el API.
-- Para el juez de la puerta (#361): los casos que esta suite da hoy, como mínimo.
-- juez: al menos 31 PASA

\set ON_ERROR_STOP on

\set IDENT  'b3930000-0000-4000-8000-0000000000f1'
\set PERS   'b3930000-0000-4000-8000-0000000000f0'
-- Empresas: de Ñuble, del Biobío, sin región y con la región en blanco.
\set EMP_R  'b3930000-0000-4000-8000-000000000001'
\set EMP_O  'b3930000-0000-4000-8000-000000000002'
\set EMP_S  'b3930000-0000-4000-8000-000000000003'
\set EMP_V  'b3930000-0000-4000-8000-000000000004'
-- Universidades: de Ñuble, sin región y con la región en blanco.
\set UNI_R  'b3930000-0000-4000-8000-000000000005'
\set UNI_S  'b3930000-0000-4000-8000-000000000006'
\set UNI_V  'b3930000-0000-4000-8000-000000000007'
-- Quien revisa la admisibilidad (0081): sin región y con ella.
\set OPE_S  'b3930000-0000-4000-8000-000000000008'
\set OPE_R  'b3930000-0000-4000-8000-000000000009'
-- La necesidad convertida de cada empresa, y su documento.
\set N_R    'b3930000-0000-4000-8000-000000000011'
\set N_O    'b3930000-0000-4000-8000-000000000012'
\set N_S    'b3930000-0000-4000-8000-000000000013'
\set N_V    'b3930000-0000-4000-8000-000000000014'
\set D_R    'b3930000-0000-4000-8000-000000000021'
\set D_O    'b3930000-0000-4000-8000-000000000022'
\set D_S    'b3930000-0000-4000-8000-000000000023'
\set D_V    'b3930000-0000-4000-8000-000000000024'
-- El desafío ENVIADO de la empresa sin región (para el contraste con la 0081).
\set C_S    'b3930000-0000-4000-8000-000000000031'

BEGIN;

CREATE FUNCTION pg_temp.fijar(p_org uuid, p_alcance text) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('vt.organization_id', COALESCE(p_org::text, ''), true);
  PERFORM set_config('vt.alcance', COALESCE(p_alcance, ''), true);
END
$$;

-- ¿Cuántas veces ve el inquilino ESA necesidad y ESE documento? ('0/0' … '1/1')
CREATE FUNCTION pg_temp.lee(p_org uuid, p_alcance text, p_need uuid, p_doc uuid) RETURNS text
LANGUAGE plpgsql AS $$
DECLARE n bigint; d bigint;
BEGIN
  PERFORM pg_temp.fijar(p_org, p_alcance);
  SELECT count(*) INTO n FROM need WHERE id = p_need;
  SELECT count(*) INTO d FROM file_asset WHERE id = p_doc;
  PERFORM set_config('vt.alcance', '', true);
  RETURN n || '/' || d;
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

CREATE FUNCTION pg_temp.veredicto(p_bien boolean, p_id text, p_si text, p_no text) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN p_bien IS TRUE THEN 'PASA  ' || p_id || ' (' || p_si || ')'
              ELSE 'FALLA ' || p_id || ' (' || p_no || ')' END
$$;

-- ---------------------------------------------------------------------------
\echo '== Partida: cuatro empresas con una necesidad convertida y su documento; tres universidades; dos operadores =='
INSERT INTO person (id, full_name) VALUES (:'PERS', 'Persona de la suite de la 0093');
INSERT INTO vt_identity (id, person_id) VALUES (:'IDENT', :'PERS');

INSERT INTO organization (id, legal_name, kind, region) VALUES
  (:'EMP_R', 'Empresa de Ñuble (0093)',                'empresa',     'Ñuble'),
  (:'EMP_O', 'Empresa del Biobío (0093)',              'empresa',     'Biobío'),
  (:'EMP_S', 'Empresa sin región (0093)',              'empresa',     NULL),
  (:'EMP_V', 'Empresa con la región en blanco (0093)', 'empresa',     '   '),
  (:'UNI_R', 'Universidad de Ñuble (0093)',            'universidad', 'Ñuble'),
  (:'UNI_S', 'Universidad sin región (0093)',          'universidad', NULL),
  (:'UNI_V', 'Universidad con la región en blanco (0093)', 'universidad', ' '),
  (:'OPE_S', 'Operador sin región (0093)',             'operador',    NULL),
  (:'OPE_R', 'Operador de Ñuble (0093)',               'operador',    'Ñuble');

INSERT INTO need (id, organization_id, created_by, title, description, original_text, status) VALUES
  (:'N_R', :'EMP_R', :'IDENT', 'Convertida de la empresa de Ñuble',     'Texto', 'Texto original', 'converted'),
  (:'N_O', :'EMP_O', :'IDENT', 'Convertida de la empresa del Biobío',   'Texto', 'Texto original', 'converted'),
  (:'N_S', :'EMP_S', :'IDENT', 'Convertida de la empresa sin región',   'Texto', 'Texto original', 'converted'),
  (:'N_V', :'EMP_V', :'IDENT', 'Convertida de la empresa en blanco',    'Texto', 'Texto original', 'converted');
INSERT INTO file_asset (id, organization_id, need_id, uploaded_by, file_name, mime_type, size_bytes, content) VALUES
  (:'D_R', :'EMP_R', :'N_R', :'IDENT', 'de-nuble.txt',   'text/plain', 3, 'abc'),
  (:'D_O', :'EMP_O', :'N_O', :'IDENT', 'del-biobio.txt', 'text/plain', 3, 'abc'),
  (:'D_S', :'EMP_S', :'N_S', :'IDENT', 'sin-region.txt', 'text/plain', 3, 'abc'),
  (:'D_V', :'EMP_V', :'N_V', :'IDENT', 'en-blanco.txt',  'text/plain', 3, 'abc');
INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type, subject_id, performed_by_ai, detail) VALUES
  (:'EMP_R', :'IDENT', 'NeedConverted', 'need', :'N_R', false, '{}'::jsonb);

-- El desafío nacido de la necesidad de la empresa sin región, ENVIADO a revisión
-- (el disparador de la 0082 sella el envío): es lo que lee quien revisa (0081).
INSERT INTO challenge (id, organization_id, need_id, created_by, title, objective, scope) VALUES
  (:'C_S', :'EMP_S', :'N_S', :'IDENT', 'Desafío enviado de la empresa sin región', 'Objetivo escrito', 'Alcance escrito');
UPDATE challenge SET status = 'submitted', updated_at = now() WHERE id = :'C_S';

SELECT pg_temp.veredicto(
  (SELECT count(*) FROM organization WHERE id IN (:'EMP_R', :'EMP_O', :'EMP_S', :'EMP_V', :'UNI_R', :'UNI_S', :'UNI_V', :'OPE_S', :'OPE_R')) = 9
  AND (SELECT count(*) FROM need WHERE id IN (:'N_R', :'N_O', :'N_S', :'N_V') AND status = 'converted') = 4
  AND (SELECT count(*) FROM file_asset WHERE id IN (:'D_R', :'D_O', :'D_S', :'D_V')) = 4
  AND (SELECT count(*) FROM challenge WHERE id = :'C_S' AND status = 'submitted' AND submitted_at IS NOT NULL) = 1,
  'F93-00a', 'la partida existe: 9 organizaciones, 4 necesidades convertidas con su documento y un desafío enviado',
  'la partida no se sembró: el resto de la suite sería vacuo') AS resultado;

\echo 'F93-00b — la migración 0093 está aplicada en esta base'
SELECT to_regprocedure('public.vt_misma_region_declarada(text,text)') IS NOT NULL AS hay_predicado \gset
SELECT to_regprocedure('public.vt_empresas_cuya_necesidad_convertida_lee(text)') IS NOT NULL AS hay_listado \gset
SELECT pg_temp.veredicto(
  :'hay_predicado'::boolean
  AND (SELECT p.prosrc NOT LIKE '%region IS NULL%' AND p.prosrc LIKE '%vt_misma_region_declarada(%'
         FROM pg_proc p WHERE p.oid = 'public.vt_empresas_que_lee_la_universidad()'::regprocedure),
  'F93-00b', 'existe vt_misma_region_declarada y la regla de la ficha la usa; ya no abre con «region IS NULL»',
  'la migración 0093 NO está aplicada: la regla de la ficha sigue abriendo cuando no se declara región') AS resultado;

SET LOCAL ROLE vt_app_runtime;

-- ===========================================================================
-- LA FICHA — alcance `admisibilidad`, que es el que declara GET /needs/{id},
-- la lista de documentos y la descarga. Necesidad y documento, los dos.
-- ===========================================================================
\echo 'F93-F — la ficha, caso a caso: necesidad/documento que lee la universidad'
SELECT pg_temp.veredicto(pg_temp.lee(c.lectora, 'admisibilidad', c.necesidad, c.documento) = c.espera,
  'F93-F-' || c.n, c.que || ': ' || c.espera,
  c.que || ': se esperaba ' || c.espera || ' y leyó ' || pg_temp.lee(c.lectora, 'admisibilidad', c.necesidad, c.documento)) AS resultado
  FROM (VALUES
    (1, 'AMBAS declaran y es la MISMA: lee la necesidad y su documento', :'UNI_R'::uuid, :'N_R'::uuid, :'D_R'::uuid, '1/1'),
    (2, 'AMBAS declaran y es DISTINTA: no lee',                         :'UNI_R'::uuid, :'N_O'::uuid, :'D_O'::uuid, '0/0'),
    (3, 'UNA sin declarar, la dueña: no lee',                           :'UNI_R'::uuid, :'N_S'::uuid, :'D_S'::uuid, '0/0'),
    (4, 'UNA sin declarar, quien lee: no lee',                          :'UNI_S'::uuid, :'N_R'::uuid, :'D_R'::uuid, '0/0'),
    (5, 'NINGUNA declara: no lee',                                      :'UNI_S'::uuid, :'N_S'::uuid, :'D_S'::uuid, '0/0'),
    (6, 'las DOS en blanco: no lee (la 0083 las contaba como iguales)', :'UNI_V'::uuid, :'N_V'::uuid, :'D_V'::uuid, '0/0'),
    (7, 'quien lee en blanco y la dueña declara: no lee',               :'UNI_V'::uuid, :'N_R'::uuid, :'D_R'::uuid, '0/0'),
    (8, 'la dueña en blanco y quien lee declara: no lee',               :'UNI_R'::uuid, :'N_V'::uuid, :'D_V'::uuid, '0/0')
  ) AS c(n, que, lectora, necesidad, documento, espera)
 ORDER BY c.n;

\echo 'F93-F-9 — y en conjunto: la universidad sin región no lee NINGUNA necesidad ni documento ajenos; la de Ñuble, sólo los de la empresa de Ñuble'
SELECT pg_temp.veredicto(
  pg_temp.cuenta(:'UNI_S', 'admisibilidad', format('SELECT (SELECT count(*) FROM need WHERE organization_id <> %L) + (SELECT count(*) FROM file_asset WHERE organization_id <> %L)', :'UNI_S', :'UNI_S')) = 0
  AND pg_temp.cuenta(:'UNI_V', 'admisibilidad', format('SELECT (SELECT count(*) FROM need WHERE organization_id <> %L) + (SELECT count(*) FROM file_asset WHERE organization_id <> %L)', :'UNI_V', :'UNI_V')) = 0,
  'F93-F-9a', 'universidad sin región, o con ella en blanco: 0 necesidades y 0 documentos ajenos',
  'una universidad que no declara región leyó necesidades o documentos ajenos') AS resultado;
SELECT pg_temp.veredicto(
  pg_temp.cuenta(:'UNI_R', 'admisibilidad', format('SELECT count(*) FROM need WHERE organization_id IN (%L, %L, %L, %L)', :'EMP_R', :'EMP_O', :'EMP_S', :'EMP_V')) = 1
  AND pg_temp.cuenta(:'UNI_R', 'admisibilidad', format('SELECT count(*) FROM file_asset WHERE organization_id IN (%L, %L, %L, %L)', :'EMP_R', :'EMP_O', :'EMP_S', :'EMP_V')) = 1,
  'F93-F-9b', 'la universidad de Ñuble lee, de las cuatro empresas de la partida, una necesidad y un documento: los de la empresa de Ñuble',
  'la universidad de Ñuble no leyó exactamente lo de la empresa de su región') AS resultado;

\echo 'F93-F-10 — la comparación es la de siempre: sin mayúsculas ni espacios de borde; y es de TEXTO'
SAVEPOINT region_escrita_de_otra_forma;
  RESET ROLE;
  UPDATE organization SET region = '  ÑUBLE ' WHERE id = :'EMP_R';
  SET LOCAL ROLE vt_app_runtime;
  SELECT pg_temp.veredicto(pg_temp.lee(:'UNI_R', 'admisibilidad', :'N_R', :'D_R') = '1/1',
    'F93-F-10a', '«  ÑUBLE » y «Ñuble» son la misma región: lee',
    '«  ÑUBLE » y «Ñuble» se tomaron por regiones distintas') AS resultado;
  RESET ROLE;
  UPDATE organization SET region = 'Región de Ñuble' WHERE id = :'EMP_R';
  SET LOCAL ROLE vt_app_runtime;
  SELECT pg_temp.veredicto(pg_temp.lee(:'UNI_R', 'admisibilidad', :'N_R', :'D_R') = '0/0',
    'F93-F-10b', '«Región de Ñuble» y «Ñuble» no coinciden: no lee (texto libre; comparar por catálogo es decisión del dueño)',
    '«Región de Ñuble» y «Ñuble» se tomaron por la misma región') AS resultado;
ROLLBACK TO SAVEPOINT region_escrita_de_otra_forma;

-- ===========================================================================
-- EL CRITERIO, con literales: lo que la tabla no deja guardar también se mide.
-- ===========================================================================
\echo 'F93-P — vt_misma_region_declarada: sólo es verdad con las dos declaradas e iguales, y nunca responde NULL'
\if :hay_predicado
SELECT pg_temp.veredicto(vt_misma_region_declarada(c.una, c.otra) IS NOT DISTINCT FROM c.espera,
  'F93-P-' || c.n, c.que,
  c.que || ' → respondió ' || COALESCE(vt_misma_region_declarada(c.una, c.otra)::text, 'NULL')) AS resultado
  FROM (VALUES
    (1,  'iguales: verdad',                                     'Ñuble',           'Ñuble',   true),
    (2,  'iguales salvo mayúsculas y espacios de borde: verdad', '  BIOBIO ',       'biobio',  true),
    (3,  'distintas: falso',                                    'Ñuble',           'Biobío',  false),
    (4,  'la primera sin declarar: falso, no NULL',             NULL,              'Ñuble',   false),
    (5,  'la segunda sin declarar: falso, no NULL',             'Ñuble',           NULL,      false),
    (6,  'ninguna declarada: falso, no NULL',                   NULL,              NULL,      false),
    (7,  'dos cadenas VACÍAS: falso',                           '',                '',        false),
    (8,  'dos cadenas en blanco: falso',                        '   ',             ' ',       false),
    (9,  'una vacía y la otra declarada: falso',                '',                'Ñuble',   false),
    (10, 'la misma región escrita de dos formas: falso',        'Región de Ñuble', 'Ñuble',   false)
  ) AS c(n, que, una, otra, espera)
 ORDER BY c.n;
\else
SELECT 'FALLA F93-P-0 (no existe vt_misma_region_declarada: la migración 0093 no está aplicada)' AS resultado;
\endif

-- ===========================================================================
-- UN SOLO CRITERIO — la ficha y el listado dicen lo mismo, par por par.
-- ===========================================================================
\echo 'F93-L — para cada universidad y cada empresa de la partida, la ficha (0083 + 0093) y el listado (0092) responden lo mismo'
\if :hay_listado
SELECT pg_temp.veredicto(count(*) = 12 AND count(*) FILTER (WHERE x.ficha <> x.listado) = 0,
  'F93-L', count(*) || ' pares universidad–empresa: la ficha y el listado coinciden en todos',
  'la ficha y el listado NO coinciden en: ' || COALESCE(string_agg(x.par || ' (ficha ' || x.ficha || ', listado ' || x.listado || ')', '; ') FILTER (WHERE x.ficha <> x.listado), '—')) AS resultado
  FROM (
    SELECT u.nombre || ' → ' || e.nombre AS par,
           split_part(pg_temp.lee(u.id, 'admisibilidad', e.necesidad, e.documento), '/', 1) AS ficha,
           split_part(pg_temp.lee(u.id, 'region',        e.necesidad, e.documento), '/', 1) AS listado
      FROM (VALUES (:'UNI_R'::uuid, 'universidad de Ñuble'), (:'UNI_S'::uuid, 'universidad sin región'), (:'UNI_V'::uuid, 'universidad en blanco')) AS u(id, nombre),
           (VALUES (:'EMP_R'::uuid, :'N_R'::uuid, :'D_R'::uuid, 'empresa de Ñuble'),  (:'EMP_O'::uuid, :'N_O'::uuid, :'D_O'::uuid, 'empresa del Biobío'),
                   (:'EMP_S'::uuid, :'N_S'::uuid, :'D_S'::uuid, 'empresa sin región'), (:'EMP_V'::uuid, :'N_V'::uuid, :'D_V'::uuid, 'empresa en blanco')) AS e(id, necesidad, documento, nombre)
  ) x;
\else
\echo '   (la 0092 no está en esta base: el listado no existe y la comparación no se mide aquí)'
\endif

-- ===========================================================================
-- LO QUE LA 0093 NO AFLOJA.
-- ===========================================================================
\echo 'F93-A — sin alcance, otra empresa, la bitácora de la dueña y una necesidad que deja de estar convertida'
SELECT pg_temp.veredicto(pg_temp.lee(:'UNI_R', '', :'N_R', :'D_R') = '0/0',
  'F93-A-1', 'la universidad de la misma región, SIN declarar el alcance: 0/0',
  'sin alcance declarado la universidad leyó la necesidad o su documento') AS resultado;
SELECT pg_temp.veredicto(pg_temp.lee(:'EMP_O', 'admisibilidad', :'N_R', :'D_R') = '0/0'
                     AND pg_temp.lee(:'EMP_S', 'admisibilidad', :'N_R', :'D_R') = '0/0',
  'F93-A-2', 'otra EMPRESA, declare o no región: 0/0',
  'otra empresa leyó la necesidad convertida o su documento') AS resultado;
SELECT pg_temp.veredicto(
  pg_temp.cuenta(:'UNI_R', 'admisibilidad', format('SELECT count(*) FROM audit_event WHERE organization_id = %L', :'EMP_R')) = 0,
  'F93-A-3', 'la bitácora de la dueña no se abre a la universidad que sí lee la necesidad',
  'la universidad leyó la bitácora de la dueña') AS resultado;
SAVEPOINT deja_de_estar_convertida;
  RESET ROLE;
  UPDATE need SET status = 'archived' WHERE id = :'N_R';
  SET LOCAL ROLE vt_app_runtime;
  SELECT pg_temp.veredicto(pg_temp.lee(:'UNI_R', 'admisibilidad', :'N_R', :'D_R') = '0/0',
    'F93-A-4', 'archivada, la universidad de la misma región deja de leerla, y su documento',
    'la universidad sigue leyendo una necesidad que ya no está convertida') AS resultado;
ROLLBACK TO SAVEPOINT deja_de_estar_convertida;

-- ===========================================================================
-- CONTRASTE — la 0081 (quien revisa la admisibilidad) NO cambia con la 0093.
-- ===========================================================================
\echo 'F93-C — CONTRASTE: quien revisa la admisibilidad (0081) sigue leyendo con la región sin declarar: no está decidido para quien revisa, y la 0093 no lo toca'
SELECT pg_temp.veredicto(pg_temp.lee(:'OPE_S', 'admisibilidad', :'N_S', :'D_S') = '1/1',
  'F93-C-1', '0081: NINGUNA declara región y el operador lee la necesidad de origen del desafío enviado, y su documento',
  'la lectura de quien revisa (0081) cambió: con la región sin declarar ya no lee. Si fue una decisión, este contraste se retira') AS resultado;
SELECT pg_temp.veredicto(pg_temp.lee(:'OPE_R', 'admisibilidad', :'N_S', :'D_S') = '1/1',
  'F93-C-2', '0081: sólo quien revisa declara región, la dueña no, y aun así lee',
  'la lectura de quien revisa (0081) cambió: con la dueña sin región ya no lee. Si fue una decisión, este contraste se retira') AS resultado;

ROLLBACK;
