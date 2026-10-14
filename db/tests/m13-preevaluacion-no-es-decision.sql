-- Para el juez de la puerta (#361): los casos que esta suite da hoy, como mínimo.
-- juez: al menos 12 PASA
\set ON_ERROR_STOP off
\set UNACH '00000000-0000-4000-8000-000000000001'
\set IDENT '00000000-0000-4000-8000-000000000031'
BEGIN;
-- El catalogo lo mantiene plataforma; se siembra como migrador.
INSERT INTO funding_source (id, name, kind, official_url, verified_on)
VALUES ('f1000000-0000-4000-8000-000000000001','CORFO','estado','https://www.corfo.cl', CURRENT_DATE);
INSERT INTO funding_instrument (id, source_id, name, official_url, verified_on)
VALUES ('f2000000-0000-4000-8000-000000000001','f1000000-0000-4000-8000-000000000001','Voucher de Innovacion','https://www.corfo.cl/voucher', CURRENT_DATE);
INSERT INTO funding_call (id, instrument_id, name, opens_on, closes_on, official_url, verified_on)
VALUES ('f3000000-0000-4000-8000-000000000001','f2000000-0000-4000-8000-000000000001','Voucher 2026 - segunda apertura','2026-08-01','2026-10-31','https://www.corfo.cl/voucher/2026-2', CURRENT_DATE);

SET LOCAL ROLE vt_app_runtime;
SELECT set_config('vt.organization_id', :'UNACH', true);

\echo '=== (1) P0 RF-006: una pre-evaluacion NO puede decir «aprobado» ==='
SAVEPOINT s1;
INSERT INTO funding_prescreen (organization_id, call_id, subject_type, subject_id, origin, outcome, rationale)
VALUES (:'UNACH','f3000000-0000-4000-8000-000000000001','organization',:'UNACH','ia','aprobado','Cumple los criterios principales del instrumento.');
\echo '     ^ debe fallar: la palabra de una decision no existe en su vocabulario'
ROLLBACK TO s1;

\echo ''
\echo '=== (2) ni «rechazado» ==='
SAVEPOINT s2;
INSERT INTO funding_prescreen (organization_id, call_id, subject_type, subject_id, origin, outcome, rationale)
VALUES (:'UNACH','f3000000-0000-4000-8000-000000000001','organization',:'UNACH','manual','rechazado','No cumple los criterios principales del instrumento.');
\echo '     ^ debe fallar: tampoco esa palabra es de una pre-evaluacion'
ROLLBACK TO s2;

\echo ''
\echo '=== (3) EL LADO QUE DEBE PASAR: «probable», con fundamento ==='
INSERT INTO funding_prescreen (id, organization_id, call_id, subject_type, subject_id, origin, outcome, rationale, created_by)
VALUES ('f4000000-0000-4000-8000-000000000001',:'UNACH','f3000000-0000-4000-8000-000000000001','organization',:'UNACH','ia','probable','Tiene inicio de actividades y experiencia previa en el instrumento.',:'IDENT');
SELECT origin, outcome FROM funding_prescreen;

\echo ''
\echo '=== (4) los tres estados de criterio, incluido «dudoso» ==='
INSERT INTO funding_prescreen_criterion (prescreen_id, label, status) VALUES
 ('f4000000-0000-4000-8000-000000000001','Inicio de actividades','cumplido'),
 ('f4000000-0000-4000-8000-000000000001','Carta de compromiso','faltante'),
 ('f4000000-0000-4000-8000-000000000001','Tamano de empresa','dudoso');
SELECT status, count(*) FROM funding_prescreen_criterion GROUP BY status ORDER BY status;

\echo ''
\echo '=== (5) P0 RF-011/012: un resultado oficial SIN fuente ni fecha ==='
INSERT INTO funding_application (id, organization_id, call_id, title, status, submitted_on)
VALUES ('f5000000-0000-4000-8000-000000000001',:'UNACH','f3000000-0000-4000-8000-000000000001','Postulacion Voucher','presentada','2026-09-01');
SAVEPOINT s5;
UPDATE funding_application SET official_result='adjudicado' WHERE id='f5000000-0000-4000-8000-000000000001';
\echo '     ^ debe fallar: una recomendacion de IA no puede inventar una URL y una fecha de verificacion'
ROLLBACK TO s5;

\echo ''
\echo '=== (6) ni con la palabra de una pre-evaluacion ==='
SAVEPOINT s6;
UPDATE funding_application SET official_result='probable', result_source_url='https://www.corfo.cl/r', result_verified_on=CURRENT_DATE
 WHERE id='f5000000-0000-4000-8000-000000000001';
\echo '     ^ debe fallar: los dos vocabularios son disjuntos'
ROLLBACK TO s6;

\echo ''
\echo '=== (7) EL LADO QUE DEBE PASAR: resultado con fuente y fecha ==='
UPDATE funding_application
   SET official_result='adjudicado', result_source_url='https://www.corfo.cl/resultados/2026-2',
       result_verified_on=CURRENT_DATE, status='cerrada'
 WHERE id='f5000000-0000-4000-8000-000000000001';
SELECT official_result, result_verified_on IS NOT NULL AS verificado FROM funding_application;

\echo ''
\echo '=== (8) DEBE FALLAR: presentada sin fecha de presentacion ==='
SAVEPOINT s8;
INSERT INTO funding_application (organization_id, call_id, title, status)
VALUES (:'UNACH','f3000000-0000-4000-8000-000000000001','Sin fecha','presentada');
ROLLBACK TO s8;

\echo ''
\echo '=== (9) DEBE FALLAR: borrar una pre-evaluacion ==='
SAVEPOINT s9;
DELETE FROM funding_prescreen WHERE id='f4000000-0000-4000-8000-000000000001';
\echo '     ^ si se estimo algo y luego se fallo, eso es lo que hay que revisar'
ROLLBACK TO s9;

\echo ''
-- Este bloque decia «DEBE FALLAR: una organizacion escribe en el catalogo comun»
-- y dejo de ser cierto el 05-09-2026, cuando la migracion 0023 concedio INSERT y
-- UPDATE a vt_app_runtime para que VT-M13-RF-001 exista en el producto: hasta
-- entonces el catalogo solo podia nacer dentro de un archivo de test y once de
-- los trece requisitos del modulo eran inalcanzables.
--
-- Quien puede escribirlo es ahora una decision de ROL —`gestor_regional`, que es
-- el «Product / Fomento Lead» al que ANX-08 asigna RF-001— y eso vive en el
-- servicio, no en el motor: el rol no llega hasta aqui. Lo comprueban por los dos
-- lados las pruebas HTTP de financiamiento con las tres personas del seed.
--
-- Desde la 0088 (#342) el motor SI impone la otra mitad: el TIPO de la
-- organizacion. El catalogo solo se escribe con el inquilino de la Secretaria
-- Tecnica (operador), y eso lo mide por los dos lados
-- `m13-el-catalogo-lo-escribe-la-secretaria-tecnica.sql`.
--
-- Lo que el motor ya imponia, y es lo que se mide aqui, son las tres cosas que
-- ningun rol puede saltarse.
\echo '=== (10) DEBE FALLAR: la aplicacion BORRA del catalogo comun ==='
SAVEPOINT s10;
DELETE FROM funding_source WHERE name = 'CORFO';
\echo '     ^ 0023 concede INSERT y UPDATE, nunca DELETE: de una convocatoria'
\echo '       cuelgan postulaciones, y borrarla se lleva por delante su historia'
ROLLBACK TO s10;

-- Los dos bloques siguientes escriben el catalogo, y desde la 0088 (#342) eso
-- solo pasa con el inquilino de la Secretaria Tecnica de Nuble (…002, operador).
-- Con el de UnACh, que es el del resto de esta suite, el (10b) seguiria
-- «fallando» pero por la politica de RLS y no por la fecha —mediria otra cosa—
-- y el (10c), el lado que debe pasar, dejaria de pasar.
SELECT set_config('vt.organization_id', '00000000-0000-4000-8000-000000000002', true);

\echo ''
\echo '=== (10b) DEBE FALLAR: verificado manana ==='
SAVEPOINT s10b;
INSERT INTO funding_source (name, kind, official_url, verified_on)
VALUES ('Fuente del futuro','estado','https://ejemplo.cl', CURRENT_DATE + 1);
\echo '     ^ nadie comprobo manana (RF-003)'
ROLLBACK TO s10b;

\echo ''
\echo '=== (10c) EL LADO QUE DEBE PASAR: la aplicacion da de alta una fuente ==='
SAVEPOINT s10c;
INSERT INTO funding_source (name, kind, official_url, verified_on)
VALUES ('Fuente recien comprobada','estado','https://ejemplo.cl', CURRENT_DATE);
\echo '     ^ sin este lado, un permiso retirado de mas se veria igual de verde'
ROLLBACK TO s10c;

\echo ''
\echo '=== (11) DEBE FALLAR: una convocatoria sin URL oficial ==='
SET LOCAL ROLE vt_migrator;
SAVEPOINT s11;
INSERT INTO funding_call (instrument_id, name, official_url, verified_on)
VALUES ('f2000000-0000-4000-8000-000000000001','Rumor','no-es-una-url', CURRENT_DATE);
\echo '     ^ una convocatoria sin fuente verificable es un rumor (RF-003)'
ROLLBACK TO s11;

\echo ''
\echo '=== (12) RLS: desde Agricola no se ve la pre-evaluacion de UnACh ==='
SET LOCAL ROLE vt_app_runtime;
SELECT set_config('vt.organization_id', '00000000-0000-4000-8000-000000000004', true);
SELECT (SELECT count(*) FROM funding_prescreen) AS preeval,
       (SELECT count(*) FROM funding_application) AS postulaciones,
       (SELECT count(*) FROM funding_call) AS catalogo_visible;
ROLLBACK;
