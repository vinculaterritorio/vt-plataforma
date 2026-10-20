-- m10-el-gobierno-regional-cuenta-las-cifras-de-su-region.sql — suite de ATAQUE de la migración 0117 (#332, pieza C).
--
-- El gobierno regional (relación `regional_observation` vigente de la 0112 y
-- alcance `observacion`) y la plataforma (alcance `plataforma` + platform_admin)
-- CUENTAN M-03, M-04 y M-05 por mes y por región del catálogo con
-- `vt_indicadores_del_territorio(k, meses)`: celdas, nunca filas. Una celda se
-- publica sólo con k o más organizaciones Y k o más casos (k = max(p_k, 5)), con
-- supresión complementaria por métrica y mes; escondida o vacía, NULL (nunca 0).
-- Sobre una base sin la 0117 esta suite aborta en 332C-00.
--
-- Requisitos: VT-SEC-TEN-001/004; P-16. Interinas I-11 y la propuesta I-35
-- (preguntas 6.1, 6.3, 6.5, 6.7 y 6.8 del inventario de #332).
--
-- ─── LO QUE MIDE ────────────────────────────────────────────────────────────
--   332C-R-…  el gobierno regional ve las celdas de su región y «sin ubicar»
--             (y sólo ésas), con los valores exactos de M-03, M-04 y M-05.
--   332C-N-…  small-N: bajo k de casos, bajo k de organizaciones (una empresa
--             con 7 necesidades), la celda vacía, el suelo de 5, y el
--             complemento: con una sola celda escondida se esconde además la
--             menor (y sólo la menor, en la plataforma).
--   332C-S-…  n no sale de `sample_size`: una medición declarada con 999 no
--             mueve ninguna celda; las necesidades de una universidad no cuentan.
--   332C-P-…  la plataforma ve las 16 regiones y «sin ubicar» con el mismo k.
--   332C-Q-…  quién no ve nada: otra región ve la suya y no la de Ñuble; CORFO
--             sin relación, la relación revocada, la universidad, la Secretaría
--             Técnica, la empresa, sin inquilino, sin alcance u otro alcance, y
--             la plataforma sin identidad de administración: 0 filas.
--   332C-D-…  lectura directa: el gobierno regional sigue sin leer necesidades
--             no convertidas ni desafíos; la función repone inquilino y alcance.
--   332C-M-…  mutaciones de la función, dentro de un SAVEPOINT: sin el suelo de
--             k, sin la condición de organizaciones, sin el complemento, sin el
--             filtro de región y sin reponer el inquilino.
--
-- Todo ocurre en UNA transacción que termina en ROLLBACK. La partida se planta
-- como superusuario (con los disparadores de usuario de need y challenge
-- apagados SÓLO mientras se planta: así se fijan fechas de meses anteriores y
-- una necesidad heredada de una universidad, D-6); los casos corren como
-- `vt_app_runtime`, con inquilino, alcance e identidad en los GUC, como los
-- fija el API.
-- Para el juez de la puerta (#361): una sentencia, un veredicto.
-- juez: al menos 46 PASA

\set ON_ERROR_STOP on

\set PERS   'c3320000-0000-4000-8000-0000000000f0'
\set IDENT  'c3320000-0000-4000-8000-0000000000f1'
\set PERS_A 'c3320000-0000-4000-8000-0000000000f4'
\set ADMIN  'c3320000-0000-4000-8000-0000000000f5'
\set PERS_O 'c3320000-0000-4000-8000-0000000000f6'
\set OTRA   'c3320000-0000-4000-8000-0000000000f7'
-- Empresas de Ñuble (E1..E6), una del Biobío.
\set E1     'c3320000-0000-4000-8000-000000000001'
\set E2     'c3320000-0000-4000-8000-000000000002'
\set E3     'c3320000-0000-4000-8000-000000000003'
\set E4     'c3320000-0000-4000-8000-000000000004'
\set E5     'c3320000-0000-4000-8000-000000000005'
\set E6     'c3320000-0000-4000-8000-000000000006'
\set EB     'c3320000-0000-4000-8000-000000000007'
\set UNI_N  'c3320000-0000-4000-8000-000000000008'
\set OPE_N  'c3320000-0000-4000-8000-000000000009'
\set GORE   'c3320000-0000-4000-8000-00000000000a'
\set CORFO  'c3320000-0000-4000-8000-00000000000b'
\set GORE_B 'c3320000-0000-4000-8000-00000000000c'
\set GORE_R 'c3320000-0000-4000-8000-00000000000d'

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

-- El primer día del mes UTC de hace p_atras meses.
CREATE FUNCTION pg_temp.mes(p_atras integer) RETURNS date
LANGUAGE sql STABLE AS $$
  SELECT (date_trunc('month', now() AT TIME ZONE 'UTC') - make_interval(months => p_atras))::date
$$;

-- Un instante dentro de ese mes (el día 2 a mediodía, UTC).
CREATE FUNCTION pg_temp.en(p_atras integer) RETURNS timestamptz
LANGUAGE sql STABLE AS $$
  SELECT (pg_temp.mes(p_atras) + interval '1 day 12 hours')::timestamp AT TIME ZONE 'UTC'
$$;

-- Cuántas filas devuelve la función a ese inquilino, alcance e identidad.
CREATE FUNCTION pg_temp.filas(p_org uuid, p_alcance text, p_ident uuid, p_k integer, p_meses integer) RETURNS bigint
LANGUAGE plpgsql AS $$
DECLARE n bigint;
BEGIN
  PERFORM pg_temp.fijar(p_org, p_alcance, p_ident);
  SELECT count(*) INTO n FROM vt_indicadores_del_territorio(p_k, p_meses);
  PERFORM pg_temp.limpiar();
  RETURN n;
END
$$;

-- Una celda, «valor|organizaciones|casos|suprimida» con «-» por NULL, o «no está».
CREATE FUNCTION pg_temp.celda(p_org uuid, p_alcance text, p_ident uuid, p_k integer,
                              p_metrica text, p_region text, p_atras integer) RETURNS text
LANGUAGE plpgsql AS $$
DECLARE t text;
BEGIN
  PERFORM pg_temp.fijar(p_org, p_alcance, p_ident);
  SELECT concat_ws('|', COALESCE(c.valor::text, '-'), COALESCE(c.n_organizaciones::text, '-'),
                        COALESCE(c.n_casos::text, '-'), c.suprimida::text)
    INTO t
    FROM vt_indicadores_del_territorio(p_k, 12) c
   WHERE c.metrica = p_metrica AND c.region_codigo IS NOT DISTINCT FROM p_region AND c.mes = pg_temp.mes(p_atras);
  PERFORM pg_temp.limpiar();
  RETURN COALESCE(t, 'no está');
END
$$;

-- Lo del gobierno regional de Ñuble, para abreviar.
CREATE FUNCTION pg_temp.gore(p_metrica text, p_region text, p_atras integer) RETURNS text
LANGUAGE sql AS $$
  SELECT pg_temp.celda('c3320000-0000-4000-8000-00000000000a'::uuid, 'observacion', NULL, 5, p_metrica, p_region, p_atras)
$$;

-- Lo de la plataforma.
CREATE FUNCTION pg_temp.plataforma(p_metrica text, p_region text, p_atras integer) RETURNS text
LANGUAGE sql AS $$
  SELECT pg_temp.celda(NULL, 'plataforma', 'c3320000-0000-4000-8000-0000000000f5'::uuid, 5, p_metrica, p_region, p_atras)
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
  PERFORM count(*) FROM vt_indicadores_del_territorio(5, 12);
  t := current_setting('vt.organization_id', true) || '|' || current_setting('vt.alcance', true);
  PERFORM pg_temp.limpiar();
  RETURN t;
END
$$;

-- Una mutación: reemplaza un trozo EXACTO de la definición y la vuelve a crear.
-- Devuelve false si el trozo no estaba (la mutación sería vacua).
CREATE FUNCTION pg_temp.mutar(p_de text, p_a text) RETURNS boolean
LANGUAGE plpgsql AS $$
DECLARE def text := pg_get_functiondef('public.vt_indicadores_del_territorio(integer, integer)'::regprocedure);
        nuevo text;
BEGIN
  nuevo := replace(def, p_de, p_a);
  IF nuevo = def THEN RETURN false; END IF;
  EXECUTE nuevo;
  RETURN true;
END
$$;

-- p_n necesidades de una organización, en una comuna (o sin ella), hace p_atras meses.
CREATE FUNCTION pg_temp.necesidades(p_org uuid, p_n integer, p_comuna text, p_atras integer, p_titulo text) RETURNS void
LANGUAGE sql AS $$
  INSERT INTO need (organization_id, created_by, title, commune_cut, status, created_at)
  SELECT p_org, 'c3320000-0000-4000-8000-0000000000f1'::uuid, p_titulo || ' ' || g, p_comuna, 'structured', pg_temp.en(p_atras)
    FROM generate_series(1, p_n) g
$$;

CREATE FUNCTION pg_temp.veredicto(p_bien boolean, p_id text, p_si text, p_no text) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN p_bien IS TRUE THEN 'PASA  ' || p_id || ' (' || p_si || ')'
              ELSE 'FALLA ' || p_id || ' (' || p_no || ')' END
$$;

-- ---------------------------------------------------------------------------
\echo '332C-00 — la migración 0117 está aplicada en esta base'
SELECT pg_temp.veredicto(
  to_regprocedure('public.vt_indicadores_del_territorio(integer, integer)') IS NOT NULL
  AND to_regclass('public.regional_observation') IS NOT NULL,
  '332C-00', 'la función de la 0117 y la relación de la 0112 existen',
  'la migración 0117 NO está aplicada: esta suite mide esa función y sin ella no vale') AS resultado;

\echo '== Partida: siete empresas, una universidad, un operador, cuatro organismos del Estado =='
INSERT INTO person (id, full_name) VALUES
  (:'PERS', 'Persona de la suite 332C'), (:'PERS_A', 'Administración de la suite 332C'), (:'PERS_O', 'Otra persona de la suite 332C');
INSERT INTO vt_identity (id, person_id) VALUES (:'IDENT', :'PERS'), (:'ADMIN', :'PERS_A'), (:'OTRA', :'PERS_O');
INSERT INTO platform_admin (vt_identity_id) VALUES (:'ADMIN') ON CONFLICT DO NOTHING;

INSERT INTO organization (id, legal_name, kind, region) VALUES
  (:'E1',     'Empresa 1 de Ñuble 332C',            'empresa',     'Ñuble'),
  (:'E2',     'Empresa 2 de Ñuble 332C',            'empresa',     'Ñuble'),
  (:'E3',     'Empresa 3 de Ñuble 332C',            'empresa',     'Ñuble'),
  (:'E4',     'Empresa 4 de Ñuble 332C',            'empresa',     ' ñuble '),
  (:'E5',     'Empresa 5 de Ñuble 332C',            'empresa',     'Ñuble'),
  (:'E6',     'Empresa 6 de Ñuble 332C',            'empresa',     'Ñuble'),
  (:'EB',     'Empresa del Biobío 332C',            'empresa',     'Biobío'),
  (:'UNI_N',  'Universidad de Ñuble 332C',          'universidad', 'Ñuble'),
  (:'OPE_N',  'Secretaría Técnica de Ñuble 332C',   'operador',    'Ñuble'),
  (:'GORE',   'Gobierno Regional de Ñuble 332C',    'estado',      'Ñuble'),
  (:'CORFO',  'Fomento de Ñuble 332C',              'estado',      'Ñuble'),
  (:'GORE_B', 'Gobierno Regional del Biobío 332C',  'estado',      'Biobío'),
  (:'GORE_R', 'Organismo de Ñuble revocado 332C',   'estado',      'Ñuble');

ALTER TABLE need DISABLE TRIGGER USER;
ALTER TABLE challenge DISABLE TRIGGER USER;

-- Lo que trae sembrado la base (la puerta siembra empresas con necesidades del
-- día) se aparta FUERA de la ventana, para que la plataforma —que cuenta todas
-- las empresas— vea sólo la partida de esta suite. Todo vuelve con el ROLLBACK.
UPDATE need SET created_at = now() - interval '5 years' WHERE created_at >= now() - interval '3 years';
UPDATE challenge SET created_at = now() - interval '5 years' WHERE created_at >= now() - interval '3 years';

-- Mes en curso (0): Ñuble (Chillán, 16101) una necesidad de cada una de E1..E6
-- = 6 casos de 6 organizaciones; «sin ubicar» una de cada una de E1..E5 = 5 de 5.
-- E2 tiene además una en Concepción (Biobío): no es de la región que observa.
-- EB, una en Concepción. La universidad, una heredada en Chillán (D-6).
SELECT pg_temp.necesidades(o, 1, '16101', 0, 'Chillán mes 0')
  FROM unnest(ARRAY[:'E1', :'E2', :'E3', :'E4', :'E5', :'E6']::uuid[]) o;
SELECT pg_temp.necesidades(o, 1, NULL, 0, 'Sin comuna mes 0')
  FROM unnest(ARRAY[:'E1', :'E2', :'E3', :'E4', :'E5']::uuid[]) o;
SELECT pg_temp.necesidades(:'E2', 1, '08101', 0, 'Concepción de E2 mes 0');
SELECT pg_temp.necesidades(:'EB', 1, '08101', 0, 'Concepción de EB mes 0');
SELECT pg_temp.necesidades(:'UNI_N', 1, '16101', 0, 'Universidad heredada mes 0');
-- Hace 1 mes: E1 sola, 7 en Chillán (7 casos, 1 organización); «sin ubicar»
-- una de cada una de E1..E6 (6 de 6).
SELECT pg_temp.necesidades(:'E1', 7, '16101', 1, 'Chillán de E1 mes 1');
SELECT pg_temp.necesidades(o, 1, NULL, 1, 'Sin comuna mes 1')
  FROM unnest(ARRAY[:'E1', :'E2', :'E3', :'E4', :'E5', :'E6']::uuid[]) o;
-- Hace 2 meses: Bulnes (16102, Ñuble) una de cada una de E1..E3 (3 de 3).
SELECT pg_temp.necesidades(o, 1, '16102', 2, 'Bulnes mes 2')
  FROM unnest(ARRAY[:'E1', :'E2', :'E3']::uuid[]) o;

-- Desafíos del mes en curso: E1..E5 convierten su necesidad de Chillán (5 de 5:
-- M-04 de Ñuble 5 y M-05 de Ñuble 5/6) y crean uno directo cada una (M-04 «sin
-- ubicar» 5). Las de «sin comuna» no se convierten: M-05 «sin ubicar» 0,0.
INSERT INTO challenge (organization_id, created_by, title, need_id, status, created_at)
SELECT n.organization_id, :'IDENT', 'Desafío de ' || n.title, n.id, 'draft', pg_temp.en(0)
  FROM need n
 WHERE n.organization_id IN (:'E1', :'E2', :'E3', :'E4', :'E5') AND n.title = 'Chillán mes 0 1';
INSERT INTO challenge (organization_id, created_by, title, need_id, status, created_at)
SELECT o, :'IDENT', 'Desafío directo 332C', NULL, 'draft', pg_temp.en(0)
  FROM unnest(ARRAY[:'E1', :'E2', :'E3', :'E4', :'E5']::uuid[]) o;

ALTER TABLE need ENABLE TRIGGER USER;
ALTER TABLE challenge ENABLE TRIGGER USER;

-- 6.8: una medición DECLARADA de E1 para M-03 del mes en curso con
-- sample_size 999. La función no la lee: ninguna celda se mueve.
INSERT INTO indicator_measurement (definition_id, scope_level, organization_id, period_start, period_end,
                                   value, sample_size, source, created_by)
SELECT d.id, d.scope_level, :'E1', pg_temp.mes(0), (pg_temp.mes(0) + interval '1 month - 1 day')::date,
       999, 999, 'manual', :'IDENT'
  FROM indicator_definition d WHERE d.code = 'M-03';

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
  '332C-00a', 'con el alcance de plataforma: tres relaciones otorgadas y una revocada',
  'la administración no pudo otorgar o revocar: el resto de la suite sería vacuo') AS resultado;

-- ===========================================================================
-- 332C-R — EL GOBIERNO REGIONAL VE LAS CELDAS DE SU REGIÓN.
-- ===========================================================================
\echo '332C-R — el gobierno regional de Ñuble ve las celdas de su región y «sin ubicar»'
SELECT pg_temp.veredicto(pg_temp.filas(:'GORE', 'observacion', NULL, 5, 12) = 72,
  '332C-R-1', '72 celdas: 3 métricas × 2 (Ñuble y sin ubicar) × 12 meses',
  'devuelve ' || pg_temp.filas(:'GORE', 'observacion', NULL, 5, 12) || ' celdas; debían ser 72') AS resultado;
SELECT pg_temp.veredicto(pg_temp.cuenta(:'GORE', 'observacion',
         'SELECT count(*) FROM vt_indicadores_del_territorio(5, 12) WHERE region_codigo IS DISTINCT FROM ''16'' AND region_codigo IS NOT NULL') = 0,
  '332C-R-2', 'ninguna celda de otra región (la necesidad de E2 en Concepción no le sale)',
  'el gobierno de Ñuble ve celdas de otra región') AS resultado;
SELECT pg_temp.veredicto(pg_temp.gore('M-03', '16', 0) = '6|6|6|false',
  '332C-R-3', 'M-03 Ñuble del mes: 6 necesidades de 6 empresas (ni la de Concepción ni la de la universidad)',
  'M-03 Ñuble del mes es «' || pg_temp.gore('M-03', '16', 0) || '»; debía ser 6|6|6|false') AS resultado;
SELECT pg_temp.veredicto(pg_temp.gore('M-03', NULL, 0) = '5|5|5|false',
  '332C-R-4', 'M-03 «sin ubicar» del mes: 5 de 5 (sin comuna no se pierde ni se reparte)',
  'M-03 sin ubicar del mes es «' || pg_temp.gore('M-03', NULL, 0) || '»') AS resultado;
SELECT pg_temp.veredicto(pg_temp.gore('M-04', '16', 0) = '5|5|5|false',
  '332C-R-5', 'M-04 Ñuble del mes: 5 desafíos (la región es la de su necesidad)',
  'M-04 Ñuble del mes es «' || pg_temp.gore('M-04', '16', 0) || '»') AS resultado;
SELECT pg_temp.veredicto(pg_temp.gore('M-04', NULL, 0) = '5|5|5|false',
  '332C-R-6', 'M-04 «sin ubicar» del mes: los 5 directos (sin necesidad, sin comuna)',
  'M-04 sin ubicar del mes es «' || pg_temp.gore('M-04', NULL, 0) || '»') AS resultado;
SELECT pg_temp.veredicto(pg_temp.gore('M-05', '16', 0) = '83.3|6|6|false',
  '332C-R-7', 'M-05 Ñuble del mes: cohorte 5 de 6 = 83,3 %, con n = 6 necesidades',
  'M-05 Ñuble del mes es «' || pg_temp.gore('M-05', '16', 0) || '»') AS resultado;
SELECT pg_temp.veredicto(pg_temp.gore('M-05', NULL, 0) = '0.0|5|5|false',
  '332C-R-8', 'M-05 «sin ubicar» del mes: 0,0 % de verdad (5 necesidades, ninguna convertida), no NULL',
  'M-05 sin ubicar del mes es «' || pg_temp.gore('M-05', NULL, 0) || '»') AS resultado;
SELECT pg_temp.veredicto(pg_temp.cuenta(:'GORE', 'observacion',
         'SELECT count(*) FROM vt_indicadores_del_territorio(5, 12) WHERE metrica NOT IN (''M-03'', ''M-04'', ''M-05'')') = 0,
  '332C-R-9', 'sólo M-03, M-04 y M-05 (6.5): ni M-06, ni M-07, ni M-08, ni M-12',
  'salen otras métricas') AS resultado;
SELECT pg_temp.veredicto(pg_temp.cuenta(:'GORE', 'observacion',
         'SELECT count(*) FROM vt_indicadores_del_territorio(5, 12) WHERE region_codigo IS NULL AND region = ''Sin ubicar''') = 36
  AND pg_temp.cuenta(:'GORE', 'observacion',
         'SELECT count(*) FROM vt_indicadores_del_territorio(5, 12) WHERE region_codigo = ''16'' AND region = ''Ñuble''') = 36,
  '332C-R-10', 'cada celda nombra su región del catálogo («Ñuble») o «Sin ubicar»',
  'los nombres de región no son los del catálogo') AS resultado;
SELECT pg_temp.veredicto(pg_temp.filas(:'GORE', 'observacion', NULL, 5, 1) = 6
  AND pg_temp.filas(:'GORE', 'observacion', NULL, 5, 0) = 6
  AND pg_temp.filas(:'GORE', 'observacion', NULL, 5, 100) = 144,
  '332C-R-11', 'la ventana se acota a 1..24 meses (1 → 6 celdas; 0 → 1 mes; 100 → 24 meses, 144)',
  'la ventana no se acota') AS resultado;

-- ===========================================================================
-- 332C-N — SMALL-N.
-- ===========================================================================
\echo '332C-N — small-N: organizaciones Y casos, celda vacía, suelo y complemento'
SELECT pg_temp.veredicto(pg_temp.gore('M-03', '16', 2) = '-|-|-|true',
  '332C-N-1', 'Ñuble hace 2 meses: 3 necesidades de 3 empresas, bajo k de casos → NULL (ni valor, ni n)',
  'Ñuble hace 2 meses es «' || pg_temp.gore('M-03', '16', 2) || '»') AS resultado;
SELECT pg_temp.veredicto(pg_temp.gore('M-03', '16', 1) = '-|-|-|true',
  '332C-N-2', 'Ñuble hace 1 mes: 7 necesidades de UNA empresa, bajo k de organizaciones → NULL (6.3)',
  'Ñuble hace 1 mes es «' || pg_temp.gore('M-03', '16', 1) || '»: publica la cifra de una sola empresa') AS resultado;
SELECT pg_temp.veredicto(pg_temp.gore('M-03', NULL, 1) = '-|-|-|true',
  '332C-N-3', '«sin ubicar» hace 1 mes (6 de 6, publicable) se esconde por complemento: era la única celda escondida de la dimensión',
  '«sin ubicar» hace 1 mes es «' || pg_temp.gore('M-03', NULL, 1) || '»: con un total, se despejaría Ñuble') AS resultado;
SELECT pg_temp.veredicto(pg_temp.gore('M-05', '16', 1) = '-|-|-|true' AND pg_temp.gore('M-05', NULL, 1) = '-|-|-|true',
  '332C-N-4', 'M-05 hace 1 mes, misma población que M-03: las dos celdas escondidas',
  'M-05 hace 1 mes publica algo que M-03 esconde') AS resultado;
SELECT pg_temp.veredicto(pg_temp.gore('M-03', '16', 5) = '-|-|-|true' AND pg_temp.gore('M-05', NULL, 5) = '-|-|-|true',
  '332C-N-5', 'sin dato (hace 5 meses): NULL, nunca 0',
  'sin dato sale «' || pg_temp.gore('M-03', '16', 5) || '»') AS resultado;
SELECT pg_temp.veredicto(pg_temp.cuenta(:'GORE', 'observacion',
         'SELECT count(*) FROM vt_indicadores_del_territorio(5, 12) WHERE valor = 0 AND metrica IN (''M-03'', ''M-04'')') = 0
  AND pg_temp.cuenta(:'GORE', 'observacion',
         'SELECT count(*) FROM vt_indicadores_del_territorio(5, 12) WHERE (valor IS NULL) <> suprimida') = 0,
  '332C-N-6', 'ningún recuento sale 0, y «suprimida» coincide siempre con valor NULL',
  'hay un recuento 0 publicado o una celda suprimida con valor') AS resultado;
SELECT pg_temp.veredicto(pg_temp.celda(:'GORE', 'observacion', NULL, 1, 'M-03', '16', 2) = '-|-|-|true'
  AND pg_temp.celda(:'GORE', 'observacion', NULL, 0, 'M-03', '16', 2) = '-|-|-|true'
  AND pg_temp.celda(:'GORE', 'observacion', NULL, NULL, 'M-03', '16', 2) = '-|-|-|true',
  '332C-N-7', 'con p_k = 1, 0 o NULL rige el suelo de 5: las 3 de hace 2 meses siguen escondidas',
  'un k menor desactivó la protección') AS resultado;
SELECT pg_temp.veredicto(pg_temp.celda(:'GORE', 'observacion', NULL, 6, 'M-03', NULL, 0) = '-|-|-|true'
  AND pg_temp.celda(:'GORE', 'observacion', NULL, 6, 'M-03', '16', 0) = '-|-|-|true'
  AND pg_temp.celda(:'GORE', 'observacion', NULL, 6, 'M-04', '16', 0) = '-|-|-|true',
  '332C-N-8', 'con p_k = 6 se endurece: «sin ubicar» (5) se esconde y, por complemento, Ñuble (6) también; M-04 (5) también',
  'un k mayor no endurece') AS resultado;

-- ===========================================================================
-- 332C-S — n SE CUENTA EN LA BASE (6.8), Y SÓLO EMPRESAS.
-- ===========================================================================
\echo '332C-S — n sale de las filas, no de sample_size; la necesidad de la universidad no cuenta'
SELECT pg_temp.veredicto(pg_temp.cuenta(:'E1', '', 'SELECT count(*) FROM indicator_measurement WHERE sample_size = 999') = 1,
  '332C-S-0', 'la medición declarada con sample_size 999 existe (la lee su organización)',
  'la medición declarada no está: 332C-S-1 sería vacuo') AS resultado;
SELECT pg_temp.veredicto(pg_temp.gore('M-03', '16', 0) = '6|6|6|false',
  '332C-S-1', 'con una medición declarada de 999, M-03 Ñuble sigue en 6 de 6 (n desde las necesidades)',
  'M-03 Ñuble es «' || pg_temp.gore('M-03', '16', 0) || '»: lo declarado entró en la cifra') AS resultado;
SELECT pg_temp.veredicto(pg_temp.plataforma('M-03', '16', 0) = '6|6|6|false',
  '332C-S-2', 'en la plataforma también 6: la necesidad heredada de la universidad (D-6) no cuenta',
  'la plataforma cuenta «' || pg_temp.plataforma('M-03', '16', 0) || '»') AS resultado;

-- ===========================================================================
-- 332C-P — LA PLATAFORMA, POR SU CAMINO Y CON EL MISMO k.
-- ===========================================================================
\echo '332C-P — la plataforma ve las 16 regiones y «sin ubicar»'
SELECT pg_temp.veredicto(pg_temp.filas(NULL, 'plataforma', :'ADMIN', 5, 12) = 612,
  '332C-P-1', '612 celdas: 3 métricas × 17 (16 regiones y sin ubicar) × 12 meses',
  'la plataforma recibe ' || pg_temp.filas(NULL, 'plataforma', :'ADMIN', 5, 12) || ' celdas') AS resultado;
SELECT pg_temp.veredicto(pg_temp.plataforma('M-03', '08', 0) = '-|-|-|true'
  AND pg_temp.plataforma('M-03', NULL, 0) = '-|-|-|true'
  AND pg_temp.plataforma('M-03', '16', 0) = '6|6|6|false',
  '332C-P-2', 'complemento: Biobío (2 de 2) bajo k es la única escondida → se esconde la MENOR publicable («sin ubicar», 5) y Ñuble (6) queda',
  'la plataforma: Biobío «' || pg_temp.plataforma('M-03', '08', 0) || '», sin ubicar «' || pg_temp.plataforma('M-03', NULL, 0)
  || '», Ñuble «' || pg_temp.plataforma('M-03', '16', 0) || '»') AS resultado;
SELECT pg_temp.veredicto(pg_temp.filas(NULL, 'plataforma', :'OTRA', 5, 12) = 0
  AND pg_temp.filas(NULL, 'plataforma', NULL, 5, 12) = 0,
  '332C-P-3', 'con el alcance «plataforma» y una identidad que no administra (o ninguna): 0',
  'declarar «plataforma» basta para leerlo todo') AS resultado;

-- ===========================================================================
-- 332C-Q — QUIÉN NO VE NADA.
-- ===========================================================================
\echo '332C-Q — quién no ve nada'
SELECT pg_temp.veredicto(pg_temp.filas(:'GORE_B', 'observacion', NULL, 5, 12) = 72
  AND pg_temp.cuenta(:'GORE_B', 'observacion',
        'SELECT count(*) FROM vt_indicadores_del_territorio(5, 12) WHERE region_codigo IS DISTINCT FROM ''08'' AND region_codigo IS NOT NULL') = 0
  AND pg_temp.celda(:'GORE_B', 'observacion', NULL, 5, 'M-03', '08', 0) = '-|-|-|true',
  '332C-Q-1', 'el gobierno del Biobío ve sólo el Biobío (1 de EB, bajo k), nada de Ñuble ni la de E2 en Concepción',
  'el gobierno del Biobío ve otra región o la de E2') AS resultado;
SELECT pg_temp.veredicto(pg_temp.filas(:'CORFO', 'observacion', NULL, 5, 12) = 0,
  '332C-Q-2', 'CORFO (estado, misma región, sin relación): 0', 'CORFO ve celdas sin relación') AS resultado;
SELECT pg_temp.veredicto(pg_temp.filas(:'GORE_R', 'observacion', NULL, 5, 12) = 0,
  '332C-Q-3', 'la relación REVOCADA: 0', 'la relación revocada sigue viendo') AS resultado;
SELECT pg_temp.veredicto(pg_temp.filas(:'UNI_N', 'observacion', NULL, 5, 12) = 0
  AND pg_temp.filas(:'UNI_N', 'region', NULL, 5, 12) = 0,
  '332C-Q-4', 'la universidad, con «observacion» o con su «region»: 0', 'la universidad ve celdas') AS resultado;
SELECT pg_temp.veredicto(pg_temp.filas(:'OPE_N', 'observacion', NULL, 5, 12) = 0,
  '332C-Q-5', 'la Secretaría Técnica: 0', 'la Secretaría Técnica ve celdas') AS resultado;
SELECT pg_temp.veredicto(pg_temp.filas(:'E1', 'observacion', NULL, 5, 12) = 0 AND pg_temp.filas(:'E1', '', NULL, 5, 12) = 0,
  '332C-Q-6', 'una empresa de la región: 0', 'una empresa ve las celdas del territorio') AS resultado;
SELECT pg_temp.veredicto(pg_temp.filas(NULL, 'observacion', NULL, 5, 12) = 0,
  '332C-Q-7', 'sin inquilino: 0', 'sin inquilino se ven celdas') AS resultado;
SELECT pg_temp.veredicto(pg_temp.filas(:'GORE', '', NULL, 5, 12) = 0
  AND pg_temp.filas(:'GORE', 'region', NULL, 5, 12) = 0
  AND pg_temp.filas(:'GORE', 'admisibilidad', NULL, 5, 12) = 0
  AND pg_temp.filas(:'GORE', 'OBSERVACION', NULL, 5, 12) = 0,
  '332C-Q-8', 'el gobierno regional sin alcance declarado, con otro o con «OBSERVACION»: 0',
  'sin el alcance exacto se ven celdas') AS resultado;
SELECT pg_temp.veredicto(pg_temp.filas(:'GORE', 'plataforma', NULL, 5, 12) = 0,
  '332C-Q-9', 'el gobierno regional declarando «plataforma» sin administrarla: 0',
  'el gobierno regional ve todo el país declarando plataforma') AS resultado;

-- ===========================================================================
-- 332C-D — LECTURA DIRECTA: NINGUNA FILA SE ABRE.
-- ===========================================================================
\echo '332C-D — el gobierno regional no lee filas por SELECT directo'
SELECT pg_temp.veredicto(pg_temp.cuenta(:'GORE', 'observacion',
         format('SELECT count(*) FROM need WHERE organization_id IN (%L, %L, %L)', :'E1', :'E2', :'E3')) = 0,
  '332C-D-1', 'need de las empresas que observa (ninguna convertida): 0 filas',
  'el gobierno regional lee necesidades no convertidas') AS resultado;
SELECT pg_temp.veredicto(pg_temp.cuenta(:'GORE', 'observacion',
         format('SELECT count(*) FROM challenge WHERE organization_id IN (%L, %L, %L)', :'E1', :'E2', :'E3')) = 0,
  '332C-D-2', 'challenge: 0 filas', 'el gobierno regional lee desafíos') AS resultado;
SELECT pg_temp.veredicto(pg_temp.despues(:'GORE') = :'GORE' || '|observacion',
  '332C-D-3', 'tras la llamada el inquilino y el alcance son los de quien llama',
  'tras la llamada quedó «' || pg_temp.despues(:'GORE') || '»') AS resultado;
SELECT pg_temp.veredicto(
  (SELECT string_agg(a.n, ',' ORDER BY a.i) FROM pg_proc p, unnest(p.proargnames) WITH ORDINALITY a(n, i)
    WHERE p.oid = 'public.vt_indicadores_del_territorio(integer, integer)'::regprocedure)
  = 'p_k,p_meses,metrica,region_codigo,region,mes,valor,n_organizaciones,n_casos,suprimida',
  '332C-D-4', 'la función devuelve sólo celdas: métrica, región, mes, valor y dos recuentos; ningún id ni nombre de organización',
  'la función devuelve otras columnas') AS resultado;

-- ===========================================================================
-- 332C-M — MUTACIONES DE LA FUNCIÓN.
-- ===========================================================================
RESET ROLE;

\echo '332C-M-1 — mutación: sin el suelo de k, un p_k = 1 publica las 3 de hace 2 meses'
SAVEPOINT m1;
SELECT pg_temp.mutar('greatest(COALESCE(p_k, 0), 5)', 'COALESCE(p_k, 0)') AS mutada \gset
SET LOCAL ROLE vt_app_runtime;
SELECT pg_temp.veredicto(:'mutada'::boolean AND pg_temp.celda(:'GORE', 'observacion', NULL, 1, 'M-03', '16', 2) <> '-|-|-|true',
  '332C-M-1', 'la suite detecta la mutación: sin el suelo, Ñuble hace 2 meses sale «'
    || pg_temp.celda(:'GORE', 'observacion', NULL, 1, 'M-03', '16', 2) || '»',
  'sin el suelo de 5 nada cambia: 332C-N-7 no mide el suelo') AS resultado;
RESET ROLE;
ROLLBACK TO SAVEPOINT m1;

\echo '332C-M-2 — mutación: sin la condición de organizaciones, la empresa sola (7) se publica'
SAVEPOINT m2;
SELECT pg_temp.mutar('cu.organizaciones >= v_k', 'true') AS mutada \gset
SET LOCAL ROLE vt_app_runtime;
SELECT pg_temp.veredicto(:'mutada'::boolean AND pg_temp.gore('M-03', '16', 1) LIKE '7|%',
  '332C-M-2', 'la suite detecta la mutación: sin contar organizaciones, Ñuble hace 1 mes sale «' || pg_temp.gore('M-03', '16', 1) || '»',
  'sin la condición de organizaciones nada cambia: 332C-N-2 no la mide') AS resultado;
RESET ROLE;
ROLLBACK TO SAVEPOINT m2;

\echo '332C-M-3 — mutación: sin el complemento, «sin ubicar» de hace 1 mes (6) se publica'
SAVEPOINT m3;
SELECT pg_temp.mutar('(c.publicable AND NOT (c.h = 0', '(false AND NOT (c.h = 0') AS mutada \gset
SET LOCAL ROLE vt_app_runtime;
SELECT pg_temp.veredicto(:'mutada'::boolean AND pg_temp.gore('M-03', NULL, 1) = '6|6|6|false',
  '332C-M-3', 'la suite detecta la mutación: sin complemento, «sin ubicar» hace 1 mes sale «' || pg_temp.gore('M-03', NULL, 1) || '»',
  'sin el complemento nada cambia: 332C-N-3 no lo mide') AS resultado;
RESET ROLE;
ROLLBACK TO SAVEPOINT m3;

\echo '332C-M-4 — mutación: sin resolver la región observada, el gobierno de Ñuble ve todo el país'
SAVEPOINT m4;
SELECT pg_temp.mutar('WHERE lower(btrim(v_region)) IN (lower(r.nombre), lower(r.nombre_corto))', 'WHERE true') AS mutada \gset
SET LOCAL ROLE vt_app_runtime;
SELECT pg_temp.veredicto(:'mutada'::boolean AND pg_temp.cuenta(:'GORE', 'observacion',
         'SELECT count(*) FROM vt_indicadores_del_territorio(5, 12) WHERE region_codigo = ''08''') > 0,
  '332C-M-4', 'la suite detecta la mutación: sin la región observada, aparecen celdas del Biobío (y la de E2 en Concepción)',
  'sin la región observada nada cambia: 332C-R-1 y 332C-R-2 no la miden') AS resultado;
RESET ROLE;
ROLLBACK TO SAVEPOINT m4;

\echo '332C-M-5 — mutación: sin reponer el inquilino, la sesión queda con el de la última empresa'
SAVEPOINT m5;
SELECT pg_temp.mutar('    PERFORM set_config(''vt.organization_id'', COALESCE(v_inquilino, ''''), true);
    PERFORM set_config(''vt.alcance'', COALESCE(v_alcance, ''''), true);
  END LOOP;

  PERFORM set_config(''vt.organization_id'', COALESCE(v_inquilino, ''''), true);
  PERFORM set_config(''vt.alcance'', COALESCE(v_alcance, ''''), true);', '  END LOOP;') AS mutada \gset
SET LOCAL ROLE vt_app_runtime;
SELECT pg_temp.veredicto(:'mutada'::boolean AND pg_temp.despues(:'GORE') <> :'GORE' || '|observacion',
  '332C-M-5', 'la suite detecta la mutación: sin reponer, queda «' || pg_temp.despues(:'GORE') || '»',
  'sin reponer nada cambia: 332C-D-3 no lo mide') AS resultado;
RESET ROLE;
ROLLBACK TO SAVEPOINT m5;

\echo '332C-M-0 — control: sin mutar, todo como al principio'
SET LOCAL ROLE vt_app_runtime;
SELECT pg_temp.veredicto(pg_temp.gore('M-03', '16', 0) = '6|6|6|false' AND pg_temp.gore('M-03', NULL, 1) = '-|-|-|true'
  AND pg_temp.despues(:'GORE') = :'GORE' || '|observacion',
  '332C-M-0', 'tras deshacer las mutaciones, Ñuble 6, «sin ubicar» de hace 1 mes escondida y el inquilino repuesto',
  'las mutaciones no se deshicieron') AS resultado;
RESET ROLE;

ROLLBACK;
