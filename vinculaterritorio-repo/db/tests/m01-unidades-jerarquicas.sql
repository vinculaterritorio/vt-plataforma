-- VT-M01-RF-002 (P0) / VT-US-0013 — las cinco reglas de la jerarquía, atacadas.
--
-- Cada una se prueba por los DOS lados: el que debe pasar y el que debe fallar.
-- Un CHECK probado sólo por el lado que pasa puede estar roto y se ve igual.
\set ON_ERROR_STOP off
\set UNACH    '00000000-0000-4000-8000-000000000001'
\set AGRICOLA '00000000-0000-4000-8000-000000000004'
\set IDENT    '00000000-0000-4000-8000-000000000031'

BEGIN;
SET LOCAL ROLE vt_app_runtime;
SELECT set_config('vt.organization_id', :'UNACH', true);

\echo '=== (a) EL LADO QUE DEBE PASAR: facultad -> departamento -> laboratorio ==='
INSERT INTO unit (organization_id, parent_id, name, created_by)
VALUES (:'UNACH', NULL, 'Facultad de Ingenieria', :'IDENT');
SELECT id AS facultad FROM unit WHERE organization_id = :'UNACH' AND name = 'Facultad de Ingenieria' \gset

INSERT INTO unit (organization_id, parent_id, name, created_by)
VALUES (:'UNACH', :'facultad', 'Departamento de Alimentos', :'IDENT');
SELECT id AS depto FROM unit WHERE organization_id = :'UNACH' AND name = 'Departamento de Alimentos' \gset

INSERT INTO unit (organization_id, parent_id, name, created_by)
VALUES (:'UNACH', :'depto', 'Laboratorio de Frambuesa', :'IDENT');

SELECT name, depth FROM unit WHERE organization_id = :'UNACH' ORDER BY depth;

\echo ''
\echo '=== (b) la profundidad la calcula el motor, no el cliente ==='
-- Se manda 4 a proposito sobre una raiz: si el trigger no estuviera, entraria.
INSERT INTO unit (organization_id, parent_id, name, depth, created_by)
VALUES (:'UNACH', NULL, 'Raiz con profundidad mentida', 4, :'IDENT');
SELECT name, depth AS profundidad_real FROM unit WHERE name = 'Raiz con profundidad mentida';

\echo ''
\echo '=== (c) nombre vacio ==='
SAVEPOINT c;
INSERT INTO unit (organization_id, parent_id, name) VALUES (:'UNACH', NULL, '   ');
\echo '     ^ debe fallar por unit_nombre_no_vacio'
ROLLBACK TO c;

\echo ''
\echo '=== (d) dos hermanas con el mismo nombre ==='
SAVEPOINT d;
INSERT INTO unit (organization_id, parent_id, name)
VALUES (:'UNACH', :'facultad', '  departamento de ALIMENTOS ');
\echo '     ^ debe fallar: mismo nombre bajo el mismo padre, sin importar mayusculas ni espacios'
ROLLBACK TO d;

\echo ''
\echo '=== (e) el sexto nivel ==='
INSERT INTO unit (organization_id, parent_id, name) VALUES (:'UNACH', NULL, 'N1');
SELECT id AS n1 FROM unit WHERE organization_id = :'UNACH' AND name = 'N1' \gset
INSERT INTO unit (organization_id, parent_id, name) VALUES (:'UNACH', :'n1', 'N2');
SELECT id AS n2 FROM unit WHERE organization_id = :'UNACH' AND name = 'N2' \gset
INSERT INTO unit (organization_id, parent_id, name) VALUES (:'UNACH', :'n2', 'N3');
SELECT id AS n3 FROM unit WHERE organization_id = :'UNACH' AND name = 'N3' \gset
INSERT INTO unit (organization_id, parent_id, name) VALUES (:'UNACH', :'n3', 'N4');
SELECT id AS n4 FROM unit WHERE organization_id = :'UNACH' AND name = 'N4' \gset
INSERT INTO unit (organization_id, parent_id, name) VALUES (:'UNACH', :'n4', 'N5');
SELECT id AS n5 FROM unit WHERE organization_id = :'UNACH' AND name = 'N5' \gset
\echo '     (cinco niveles entran; el quinto es el ultimo que debe entrar)'
SELECT name, depth FROM unit WHERE name = 'N5';

SAVEPOINT e;
INSERT INTO unit (organization_id, parent_id, name) VALUES (:'UNACH', :'n5', 'N6');
\echo '     ^ debe fallar por unit_profundidad_controlada: el sexto nivel no entra'
ROLLBACK TO e;

\echo ''
\echo '=== (f) la jerarquia no se mueve ==='
SAVEPOINT f;
UPDATE unit SET parent_id = :'n1' WHERE id = :'depto';
\echo '     ^ debe fallar: cambiar parent_id esta prohibido, y sin movimiento no hay ciclo'
ROLLBACK TO f;

\echo ''
\echo '=== (g) la profundidad tampoco se reescribe despues ==='
SAVEPOINT g;
UPDATE unit SET depth = 1 WHERE id = :'depto';
\echo '     ^ debe fallar: la profundidad la calcula el motor'
ROLLBACK TO g;

\echo ''
\echo '=== (h) desactivar una unidad con hijas activas ==='
SAVEPOINT h;
UPDATE unit SET status = 'inactive' WHERE id = :'facultad';
\echo '     ^ debe fallar, y el mensaje debe NOMBRAR a Departamento de Alimentos'
ROLLBACK TO h;

\echo ''
\echo '=== (i) EL LADO QUE DEBE PASAR: desactivar de abajo arriba ==='
UPDATE unit SET status = 'inactive' WHERE id = :'n5';
UPDATE unit SET status = 'inactive' WHERE id = :'n4';
SELECT name, status FROM unit WHERE id IN (:'n4', :'n5') ORDER BY name;

\echo ''
\echo '=== (j) un padre de OTRA organizacion ==='
SELECT set_config('vt.organization_id', :'AGRICOLA', true);
INSERT INTO unit (organization_id, parent_id, name) VALUES (:'AGRICOLA', NULL, 'Planta Quillon');
SELECT id AS planta FROM unit WHERE organization_id = :'AGRICOLA' AND name = 'Planta Quillon' \gset

SELECT set_config('vt.organization_id', :'UNACH', true);
SAVEPOINT j;
INSERT INTO unit (organization_id, parent_id, name) VALUES (:'UNACH', :'planta', 'Colada por la puerta de atras');
\echo '     ^ debe fallar: el padre esta en otra organizacion, y la FK compuesta lo impide'
ROLLBACK TO j;

\echo ''
\echo '=== (k) EL LADO QUE DEBE PASAR: cada organizacion ve la suya y solo la suya ==='
SELECT count(*) AS unidades_que_ve_unach FROM unit;
SELECT set_config('vt.organization_id', :'AGRICOLA', true);
SELECT count(*) AS unidades_que_ve_agricola FROM unit;
SELECT name AS la_unica_de_agricola FROM unit;

\echo ''
\echo '=== (l) una unidad no cambia de organizacion ==='
SAVEPOINT l;
UPDATE unit SET organization_id = :'UNACH' WHERE id = :'planta';
\echo '     ^ debe fallar: ni por el trigger ni por la politica de RLS'
ROLLBACK TO l;

ROLLBACK;
