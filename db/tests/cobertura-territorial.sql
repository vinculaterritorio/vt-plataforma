-- Cobertura territorial (ADR-075, migracion 0062) atacada en SQL, sin pasar por
-- la aplicacion. Lo que se fija aqui es la postura de la tabla, no la pantalla.
--
-- El caso (2) es el motivo de que esta suite exista. La cobertura es la unica
-- tabla de organizacion cuya LECTURA tiene que cruzar inquilinos: «quien opera
-- en mi comuna» son organizaciones AJENAS. Con la politica de aislamiento de
-- siempre ese SELECT devolveria cero filas y ningun error, y eso se lee como
-- «no hay nadie» en vez de como «no puedo verlo».
-- Para el juez de la puerta (#361): los casos que esta suite da hoy, como mínimo.
--
-- Desde la 0115 (#391, I-32) la cobertura la DECLARA y la RETIRA sólo la
-- administración de la plataforma (`vt_alcance_de_plataforma()`): los casos que
-- escriben llevan ese alcance con una identidad que administra, sembrada aquí
-- como superusuario. Lo que la propia organización ya no puede hacer lo mide
-- `la-comuna-y-la-cobertura-las-escribe-la-plataforma.sql`.
-- juez: al menos 10 PASA
\set ON_ERROR_STOP off
BEGIN;
INSERT INTO person (id, full_name) VALUES ('b3910000-0000-4000-8000-0000000000e2', 'Administración de la suite de cobertura');
INSERT INTO vt_identity (id, person_id) VALUES ('b3910000-0000-4000-8000-0000000000e3', 'b3910000-0000-4000-8000-0000000000e2');
INSERT INTO platform_admin (vt_identity_id) VALUES ('b3910000-0000-4000-8000-0000000000e3') ON CONFLICT DO NOTHING;
SET LOCAL ROLE vt_app_runtime;

\echo '=== (1) EL LADO QUE DEBE PASAR: la plataforma declara la cobertura de una organizacion ==='
SELECT set_config('vt.organization_id', '00000000-0000-4000-8000-000000000001', true);
SELECT set_config('vt.alcance', 'plataforma', true);
SELECT set_config('vt.identity_id', 'b3910000-0000-4000-8000-0000000000e3', true);
INSERT INTO organization_cobertura (organization_id, region_codigo, comuna_cut)
VALUES ('00000000-0000-4000-8000-000000000001', '16', '16101'),
       ('00000000-0000-4000-8000-000000000001', '08', NULL);
SELECT count(*) AS filas_propias FROM organization_cobertura
 WHERE organization_id = '00000000-0000-4000-8000-000000000001';

\echo ''
\echo '=== (2) EL LADO QUE DEBE PASAR: otra organizacion LEE esa cobertura ==='
SELECT set_config('vt.alcance', '', true);
SELECT set_config('vt.identity_id', '', true);
SELECT set_config('vt.organization_id', '00000000-0000-4000-8000-000000000005', true);
SELECT CASE WHEN count(*) = 2 THEN 'PASA ADR-075-lectura-cruzada'
            ELSE 'FALLA ADR-075-lectura-cruzada: se ven ' || count(*)::text || ' de 2' END AS veredicto
  FROM organization_cobertura WHERE organization_id = '00000000-0000-4000-8000-000000000001';
\echo '     ^ tienen que ser 2: si sale 0, la politica de inquilino volvio y'
\echo '       la busqueda territorial esta ciega sin decirlo'

\echo ''
\echo '=== (3) DEBE FALLAR: declarar cobertura POR OTRA organizacion ==='
SAVEPOINT a;
INSERT INTO organization_cobertura (organization_id, region_codigo, comuna_cut)
VALUES ('00000000-0000-4000-8000-000000000001', '05', '05101');
\echo '     ^ debe fallar por cobertura_la_declara_la_plataforma (0115; antes, cobertura_solo_la_propia_se_escribe)'
ROLLBACK TO a;

\echo ''
\echo '=== (4) DEBE FALLAR EN SILENCIO: borrar la cobertura ajena ==='
DELETE FROM organization_cobertura
 WHERE organization_id = '00000000-0000-4000-8000-000000000001';
SELECT CASE WHEN count(*) = 2 THEN 'PASA ADR-075-borrado-ajeno-no-borra'
            ELSE 'FALLA ADR-075-borrado-ajeno-no-borra: quedan ' || count(*)::text END AS veredicto
  FROM organization_cobertura WHERE organization_id = '00000000-0000-4000-8000-000000000001';
\echo '     ^ RLS no rechaza un DELETE: no borra y calla. Tienen que seguir 2.'

\echo ''
\echo '=== (5) DEBE FALLAR: una comuna que no es de la region declarada ==='
SELECT set_config('vt.organization_id', '00000000-0000-4000-8000-000000000001', true);
SELECT set_config('vt.alcance', 'plataforma', true);
SELECT set_config('vt.identity_id', 'b3910000-0000-4000-8000-0000000000e3', true);
SAVEPOINT b;
INSERT INTO organization_cobertura (organization_id, region_codigo, comuna_cut)
VALUES ('00000000-0000-4000-8000-000000000001', '16', '15101');
\echo '     ^ Arica declarada como Nuble: debe fallar por cobertura_comuna_es_de_su_region'
ROLLBACK TO b;

\echo ''
\echo '=== (6) DEBE FALLAR: la misma region entera dos veces ==='
SAVEPOINT c;
INSERT INTO organization_cobertura (organization_id, region_codigo, comuna_cut)
VALUES ('00000000-0000-4000-8000-000000000001', '08', NULL);
\echo '     ^ dos NULL son el MISMO dato aqui: debe fallar por el indice'
\echo '       organization_cobertura_unica, que es NULLS NOT DISTINCT'
ROLLBACK TO c;

\echo ''
\echo '=== (7) EL LADO QUE DEBE PASAR: la vista expande la region a sus comunas ==='
SELECT CASE WHEN (SELECT count(*) FROM organization_cobertura_comuna
                   WHERE organization_id = '00000000-0000-4000-8000-000000000001')
               = (SELECT count(*) FROM comuna WHERE region_codigo = '08') + 1
            THEN 'PASA ADR-075-la-vista-expande'
            ELSE 'FALLA ADR-075-la-vista-expande' END AS veredicto;
\echo '     ^ una fila de comuna mas una region entera = 1 + todas las de esa region'

ROLLBACK;
