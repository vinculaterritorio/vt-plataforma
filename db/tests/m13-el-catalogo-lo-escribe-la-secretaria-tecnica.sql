-- #342 — el catálogo común de financiamiento sólo se escribe con el inquilino
-- de la Secretaría Técnica (migración 0088). Segunda barrera, en la base.
--
-- El hallazgo, medido en navegador el 07-10-2026: con `gestor_regional` en una
-- organización que NO es la Secretaría Técnica, `POST /funding/sources`
-- respondía 201 y la fuente la leían todas las demás. El control vivía sólo en
-- el servicio y miraba sólo el rol; `funding_source`, `funding_instrument` y
-- `funding_call` no tenían RLS y el runtime tiene INSERT y UPDATE sobre las tres.
--
-- Aquí se ataca la base directamente, como el rol de la aplicación y sin pasar
-- por ella, que es exactamente la situación «el servicio falló»:
--
--   · sin inquilino, o con el de una universidad, una empresa o un organismo
--     del Estado —el caso de la issue—, no se crea ninguna de las tres;
--   · con esos inquilinos un UPDATE no falla: no encuentra la fila. Cero filas,
--     que es como niega una política de RLS, y el dato queda como estaba;
--   · LEER sigue abierto a todos: es catálogo, y una organización que no lo
--     viera no podría postular;
--   · con el inquilino de la Secretaría Técnica (tipo operador) las tres altas
--     y los tres cambios siguen funcionando;
--   · postular desde cualquier organización sigue funcionando: las claves
--     foráneas contra el catálogo no pasan por RLS;
--   · operación (rol migrador) sigue sembrando y limpiando el catálogo, como
--     hacen `db/seed-dev.sql` y los fixtures de la suite del API;
--   · el runtime no puede quitar la barrera.
--
-- Datos del seed de desarrollo: organizaciones …001 (UnACh, universidad), …002
-- (Secretaría Técnica Ñuble, operador) y …004 (Agrícola, empresa); identidad
-- …031. El organismo del Estado es propio de la suite.
-- Para el juez de la puerta (#361): los casos que esta suite da hoy, como mínimo.
-- juez: al menos 18 PASA
\set ON_ERROR_STOP off
\set UNACH   '00000000-0000-4000-8000-000000000001'
\set ST      '00000000-0000-4000-8000-000000000002'
\set EMPRESA '00000000-0000-4000-8000-000000000004'
\set ESTADO  '34200000-0000-4000-8000-0000000000e1'
BEGIN;

-- Preparación, como superusuario.
INSERT INTO organization (id, legal_name, kind)
VALUES (:'ESTADO', 'Prueba 342 Organismo del Estado', 'estado');
INSERT INTO funding_source (id, name, kind, official_url, verified_on)
VALUES ('f1420000-0000-4000-8000-000000000001', 'T342 fuente sembrada', 'estado', 'https://ejemplo.cl', CURRENT_DATE);
INSERT INTO funding_instrument (id, source_id, name, official_url, verified_on)
VALUES ('f2420000-0000-4000-8000-000000000001', 'f1420000-0000-4000-8000-000000000001',
        'T342 instrumento sembrado', 'https://ejemplo.cl/instrumento', CURRENT_DATE);
INSERT INTO funding_call (id, instrument_id, name, opens_on, closes_on, official_url, verified_on)
VALUES ('f3420000-0000-4000-8000-000000000001', 'f2420000-0000-4000-8000-000000000001',
        'T342 convocatoria sembrada', '2026-08-01', '2026-12-31', 'https://ejemplo.cl/convocatoria', CURRENT_DATE);

SET LOCAL ROLE vt_app_runtime;

-- ───────────────────────────────────────────── quien NO mantiene el catálogo

\echo '=== (1) DEBE FALLAR: sin inquilino, el runtime no da de alta una fuente ==='
SELECT set_config('vt.organization_id', '', true);
SAVEPOINT a;
INSERT INTO funding_source (name, kind, official_url, verified_on)
VALUES ('T342 sin inquilino', 'estado', 'https://ejemplo.cl', CURRENT_DATE);
ROLLBACK TO a;

\echo '=== (2) DEBE FALLAR: con el inquilino de una universidad ==='
SELECT set_config('vt.organization_id', :'UNACH', true);
SAVEPOINT b;
INSERT INTO funding_source (name, kind, official_url, verified_on)
VALUES ('T342 desde una universidad', 'estado', 'https://ejemplo.cl', CURRENT_DATE);
ROLLBACK TO b;

\echo '=== (3) DEBE FALLAR: con el de una empresa ==='
SELECT set_config('vt.organization_id', :'EMPRESA', true);
SAVEPOINT c;
INSERT INTO funding_source (name, kind, official_url, verified_on)
VALUES ('T342 desde una empresa', 'estado', 'https://ejemplo.cl', CURRENT_DATE);
ROLLBACK TO c;

\echo '=== (4) DEBE FALLAR: con el de un organismo del Estado, donde el rol también es gestor regional (el caso de #342) ==='
SELECT set_config('vt.organization_id', :'ESTADO', true);
SAVEPOINT d;
INSERT INTO funding_source (name, kind, official_url, verified_on)
VALUES ('T342 desde el Estado', 'estado', 'https://ejemplo.cl', CURRENT_DATE);
ROLLBACK TO d;

\echo '=== (5) DEBE FALLAR: tampoco un instrumento ==='
SAVEPOINT e;
INSERT INTO funding_instrument (source_id, name, official_url, verified_on)
VALUES ('f1420000-0000-4000-8000-000000000001', 'T342 instrumento del Estado', 'https://ejemplo.cl', CURRENT_DATE);
ROLLBACK TO e;

\echo '=== (6) DEBE FALLAR: ni una convocatoria ==='
SAVEPOINT f;
INSERT INTO funding_call (instrument_id, name, official_url, verified_on)
VALUES ('f2420000-0000-4000-8000-000000000001', 'T342 convocatoria del Estado', 'https://ejemplo.cl', CURRENT_DATE);
ROLLBACK TO f;

\echo '=== (7) DEBE FALLAR EN SILENCIO: cambiar una fuente desde el organismo del Estado no encuentra la fila ==='
UPDATE funding_source SET official_url = 'https://cambiada.cl'
 WHERE id = 'f1420000-0000-4000-8000-000000000001';

\echo '=== (8) DEBE FALLAR EN SILENCIO: ni un instrumento ==='
UPDATE funding_instrument SET official_url = 'https://cambiada.cl'
 WHERE id = 'f2420000-0000-4000-8000-000000000001';

\echo '=== (9) DEBE FALLAR EN SILENCIO: ni el cierre de una convocatoria ==='
UPDATE funding_call SET closes_on = '2030-01-01'
 WHERE id = 'f3420000-0000-4000-8000-000000000001';

\echo '=== (10) DEBE FALLAR: un inquilino que no es ninguna organización tampoco escribe ==='
SELECT set_config('vt.organization_id', '34200000-0000-4000-8000-0000000000ff', true);
SAVEPOINT g;
INSERT INTO funding_source (name, kind, official_url, verified_on)
VALUES ('T342 desde nadie', 'estado', 'https://ejemplo.cl', CURRENT_DATE);
ROLLBACK TO g;

\echo '=== (11) DEBE PASAR: nada de lo anterior cambió el catálogo, y LEERLO sigue abierto a todos ==='
DO $$
DECLARE
  org   text;
  n     int;
  url   text;
  cierre date;
BEGIN
  FOREACH org IN ARRAY ARRAY['', '00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000004',
                             '34200000-0000-4000-8000-0000000000e1', '00000000-0000-4000-8000-000000000002'] LOOP
    PERFORM set_config('vt.organization_id', org, true);
    SELECT count(*) INTO n FROM funding_source s
      JOIN funding_instrument i ON i.source_id = s.id
      JOIN funding_call c ON c.instrument_id = i.id
     WHERE s.id = 'f1420000-0000-4000-8000-000000000001';
    IF n <> 1 THEN
      RAISE EXCEPTION 'con el inquilino «%» el catálogo sembrado no se lee entero (% filas)', org, n;
    END IF;
  END LOOP;
  SELECT count(*) INTO n FROM funding_source WHERE name LIKE 'T342 %';
  SELECT s.official_url INTO url FROM funding_source s WHERE s.id = 'f1420000-0000-4000-8000-000000000001';
  SELECT c.closes_on INTO cierre FROM funding_call c WHERE c.id = 'f3420000-0000-4000-8000-000000000001';
  IF n <> 1 OR url <> 'https://ejemplo.cl' OR cierre <> DATE '2026-12-31' THEN
    RAISE EXCEPTION 'algo de lo rechazado entró: % fuentes T342, url %, cierre %', n, url, cierre;
  END IF;
END $$;

-- ────────────────────────────────────────────── la Secretaría Técnica, sí

\echo '=== (12) EL LADO QUE DEBE PASAR: con el inquilino de la Secretaría Técnica, las tres altas y los tres cambios ==='
SELECT set_config('vt.organization_id', :'ST', true);
SAVEPOINT h;
DO $$
DECLARE
  fuente uuid;
  instrumento uuid;
  convocatoria uuid;
  n int;
BEGIN
  INSERT INTO funding_source (name, kind, official_url, verified_on)
  VALUES ('T342 desde la Secretaría Técnica', 'estado', 'https://ejemplo.cl', CURRENT_DATE)
  RETURNING id INTO fuente;
  INSERT INTO funding_instrument (source_id, name, official_url, verified_on)
  VALUES (fuente, 'T342 instrumento de la Secretaría', 'https://ejemplo.cl', CURRENT_DATE)
  RETURNING id INTO instrumento;
  INSERT INTO funding_call (instrument_id, name, official_url, verified_on)
  VALUES (instrumento, 'T342 convocatoria de la Secretaría', 'https://ejemplo.cl', CURRENT_DATE)
  RETURNING id INTO convocatoria;

  UPDATE funding_source SET official_url = 'https://corregida.cl' WHERE id = fuente;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN RAISE EXCEPTION 'la Secretaría Técnica no pudo corregir su fuente (% filas)', n; END IF;
  UPDATE funding_instrument SET official_url = 'https://corregida.cl' WHERE id = instrumento;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN RAISE EXCEPTION 'la Secretaría Técnica no pudo corregir su instrumento (% filas)', n; END IF;
  UPDATE funding_call SET closes_on = '2027-01-31' WHERE id = convocatoria;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN RAISE EXCEPTION 'la Secretaría Técnica no pudo corregir su convocatoria (% filas)', n; END IF;
  -- Y también las que sembró operación: el catálogo es uno solo.
  UPDATE funding_source SET official_url = 'https://corregida.cl'
   WHERE id = 'f1420000-0000-4000-8000-000000000001';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN RAISE EXCEPTION 'la Secretaría Técnica no pudo corregir una fuente sembrada (% filas)', n; END IF;
END $$;
ROLLBACK TO h;

\echo '=== (13) DEBE FALLAR: ni la Secretaría Técnica borra del catálogo (0023: sin DELETE desde runtime) ==='
SAVEPOINT i;
DELETE FROM funding_source WHERE id = 'f1420000-0000-4000-8000-000000000001';
ROLLBACK TO i;

-- ──────────────────────────────────────── lo que la barrera no puede romper

\echo '=== (14) DEBE PASAR: una universidad sigue pre-evaluando contra una convocatoria: la clave foránea no pasa por RLS ==='
SELECT set_config('vt.organization_id', :'UNACH', true);
SAVEPOINT j;
INSERT INTO funding_prescreen (organization_id, call_id, subject_type, subject_id, origin, outcome, rationale, created_by)
VALUES (:'UNACH', 'f3420000-0000-4000-8000-000000000001', 'organization', :'UNACH', 'manual', 'probable',
        'Tiene inicio de actividades y experiencia previa en el instrumento.', '00000000-0000-4000-8000-000000000031');
ROLLBACK TO j;

\echo '=== (15) DEBE FALLAR: el runtime no quita la barrera ==='
SAVEPOINT k;
ALTER TABLE funding_source DISABLE ROW LEVEL SECURITY;
ROLLBACK TO k;

\echo '=== (16) DEBE FALLAR: ni añade una política que le abra la escritura ==='
SAVEPOINT l;
CREATE POLICY t342_abierta ON funding_source FOR INSERT WITH CHECK (true);
ROLLBACK TO l;

-- ─────────────────────────────────────────────── operación sigue sembrando
SET LOCAL ROLE vt_migrator;
SELECT set_config('vt.organization_id', '', true);

\echo '=== (17) DEBE PASAR: operación (rol migrador) siembra, corrige y limpia el catálogo sin inquilino ==='
DO $$
DECLARE
  fuente uuid;
  n int;
BEGIN
  INSERT INTO funding_source (name, kind, official_url, verified_on)
  VALUES ('T342 sembrada por operación', 'estado', 'https://ejemplo.cl', CURRENT_DATE)
  RETURNING id INTO fuente;
  UPDATE funding_source SET official_url = 'https://corregida.cl' WHERE id = fuente;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN RAISE EXCEPTION 'el migrador no pudo corregir lo que sembró (% filas)', n; END IF;
  -- Un DELETE sin política no falla: borra cero filas. Por eso se cuenta.
  DELETE FROM funding_source WHERE id = fuente;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN RAISE EXCEPTION 'el migrador no pudo limpiar lo que sembró (% filas)', n; END IF;
END $$;

\echo '=== (18) DEBE PASAR: las tres tablas quedan con RLS forzada y sus cuatro políticas ==='
DO $$
DECLARE
  t text;
  n int;
BEGIN
  FOREACH t IN ARRAY ARRAY['funding_source', 'funding_instrument', 'funding_call'] LOOP
    IF NOT (SELECT c.relrowsecurity AND c.relforcerowsecurity FROM pg_class c
             WHERE c.oid = ('public.' || t)::regclass) THEN
      RAISE EXCEPTION '% no lleva RLS habilitada y forzada', t;
    END IF;
    SELECT count(*) INTO n FROM pg_policy p WHERE p.polrelid = ('public.' || t)::regclass;
    IF n <> 4 THEN
      RAISE EXCEPTION '% tiene % políticas y tienen que ser 4', t, n;
    END IF;
  END LOOP;
END $$;

ROLLBACK;
