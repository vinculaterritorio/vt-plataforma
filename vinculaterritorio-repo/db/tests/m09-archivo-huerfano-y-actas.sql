\set ON_ERROR_STOP off
\set UNACH '00000000-0000-4000-8000-000000000001'
\set IDENT '00000000-0000-4000-8000-000000000031'
\set MEMB  '00000000-0000-4000-8000-000000000011'
\set AGMEM '00000000-0000-4000-8000-000000000014'
BEGIN;
SET LOCAL ROLE vt_app_runtime;
SELECT set_config('vt.organization_id', :'UNACH', true);

INSERT INTO need (id, organization_id, created_by, title, original_text)
VALUES ('a9990000-0000-4000-8000-000000000001', :'UNACH', :'IDENT', 'n', 't');

\echo '=== (1) LO DE SIEMPRE: un archivo colgado de una necesidad sigue valiendo ==='
INSERT INTO file_asset (organization_id, need_id, uploaded_by, file_name, mime_type, size_bytes, content)
VALUES (:'UNACH', 'a9990000-0000-4000-8000-000000000001', :'IDENT', 'viejo.md', 'text/markdown', 3, '\x616263');

\echo ''
\echo '=== (2) una reunion ==='
INSERT INTO meeting (id, organization_id, title, held_at, created_by)
VALUES ('b9990000-0000-4000-8000-000000000001', :'UNACH', 'Kickoff con la cooperativa', now() - interval '2 days', :'IDENT');
SELECT title, modality, visibility FROM meeting WHERE id = 'b9990000-0000-4000-8000-000000000001';

\echo ''
\echo '=== (3) LO NUEVO: un archivo colgado de la reunion, sin necesidad ==='
INSERT INTO file_asset (organization_id, subject_type, subject_id, uploaded_by, file_name, mime_type, size_bytes, content)
VALUES (:'UNACH', 'meeting', 'b9990000-0000-4000-8000-000000000001', :'IDENT', 'acta.pdf', 'application/pdf', 3, '\x616263');

\echo ''
\echo '=== (4) DEBE FALLAR: un archivo sin dueno ==='
SAVEPOINT s4;
INSERT INTO file_asset (organization_id, uploaded_by, file_name, mime_type, size_bytes, content)
VALUES (:'UNACH', :'IDENT', 'huerfano.pdf', 'application/pdf', 3, '\x616263');
\echo '     ^ file_asset_un_solo_dueno'
ROLLBACK TO s4;

\echo ''
\echo '=== (5) DEBE FALLAR: un archivo con DOS duenos ==='
SAVEPOINT s5;
INSERT INTO file_asset (organization_id, need_id, subject_type, subject_id, uploaded_by, file_name, mime_type, size_bytes, content)
VALUES (:'UNACH', 'a9990000-0000-4000-8000-000000000001', 'meeting', 'b9990000-0000-4000-8000-000000000001', :'IDENT', 'dos.pdf', 'application/pdf', 3, '\x616263');
\echo '     ^ con dos duenos no se sabe a quien sigue'
ROLLBACK TO s5;

\echo ''
\echo '=== (6) participantes: uno con cuenta y otro sin ella ==='
INSERT INTO meeting_participant (meeting_id, membership_id, role)
VALUES ('b9990000-0000-4000-8000-000000000001', :'MEMB', 'convoca');
INSERT INTO meeting_participant (meeting_id, external_label, role)
VALUES ('b9990000-0000-4000-8000-000000000001', 'Presidenta de la cooperativa', 'contraparte');
SELECT count(*) AS participantes FROM meeting_participant;

\echo ''
\echo '=== (7) DEBE FALLAR: participante con membresia Y nombre ==='
SAVEPOINT s7;
INSERT INTO meeting_participant (meeting_id, membership_id, external_label)
VALUES ('b9990000-0000-4000-8000-000000000001', :'AGMEM', 'Rodrigo');
\echo '     ^ dos nombres para la misma persona duplican registros'
ROLLBACK TO s7;

\echo ''
\echo '=== (8) DEBE FALLAR: participante sin identificar de ninguna forma ==='
SAVEPOINT s8;
INSERT INTO meeting_participant (meeting_id, role) VALUES ('b9990000-0000-4000-8000-000000000001', 'asistente');
\echo '     ^ un acta que no dice quien estuvo no sirve de acta'
ROLLBACK TO s8;

\echo ''
\echo '=== (9) DEBE FALLAR: el mismo miembro dos veces ==='
SAVEPOINT s9;
INSERT INTO meeting_participant (meeting_id, membership_id) VALUES ('b9990000-0000-4000-8000-000000000001', :'MEMB');
\echo '     ^ meeting_participant_unico'
ROLLBACK TO s9;

\echo ''
\echo '=== (10) un acuerdo, y su version cumplida ==='
INSERT INTO meeting_agreement (id, organization_id, meeting_id, description, due_on, created_by)
VALUES ('c9990000-0000-4000-8000-000000000001', :'UNACH', 'b9990000-0000-4000-8000-000000000001',
        'La cooperativa entrega el listado de socios antes del 15.', '2026-09-15', :'IDENT');
SELECT status, completed_at IS NULL AS sin_fecha FROM meeting_agreement;

\echo ''
\echo '=== (11) DEBE FALLAR: cumplir sin fecha de cierre ==='
SAVEPOINT s11;
UPDATE meeting_agreement SET status = 'cumplido' WHERE id = 'c9990000-0000-4000-8000-000000000001';
\echo '     ^ meeting_agreement_cierre_coherente'
ROLLBACK TO s11;

\echo ''
\echo '=== (12) EL LADO QUE DEBE PASAR: cumplir CON fecha ==='
UPDATE meeting_agreement SET status = 'cumplido', completed_at = now()
 WHERE id = 'c9990000-0000-4000-8000-000000000001';
SELECT status FROM meeting_agreement;

\echo ''
\echo '=== (13) DEBE FALLAR: un acuerdo de dos palabras ==='
SAVEPOINT s13;
INSERT INTO meeting_agreement (organization_id, meeting_id, description)
VALUES (:'UNACH', 'b9990000-0000-4000-8000-000000000001', 'hablar');
\echo '     ^ un acuerdo sin enunciar no se puede exigir'
ROLLBACK TO s13;

\echo ''
\echo '=== (14) actas versionadas, y la version repetida se rechaza ==='
INSERT INTO meeting_minutes (meeting_id, version, content, author)
VALUES ('b9990000-0000-4000-8000-000000000001', 1, 'Acta de la primera sesion, version inicial.', :'IDENT');
SAVEPOINT s14;
INSERT INTO meeting_minutes (meeting_id, version, content, author)
VALUES ('b9990000-0000-4000-8000-000000000001', 1, 'Otro contenido para la misma version.', :'IDENT');
\echo '     ^ meeting_minutes_unica'
ROLLBACK TO s14;
INSERT INTO meeting_minutes (meeting_id, version, content, author)
VALUES ('b9990000-0000-4000-8000-000000000001', 2, 'Acta corregida tras revision de la contraparte.', :'IDENT');
SELECT version FROM meeting_minutes ORDER BY version;

\echo ''
\echo '=== (15) un acta emitida NO se puede reescribir: no hay UPDATE concedido ==='
SAVEPOINT s15;
UPDATE meeting_minutes SET content = 'reescrita' WHERE version = 1;
\echo '     ^ debe fallar por permisos'
ROLLBACK TO s15;

\echo ''
\echo '=== (16) RLS: desde Agricola no se ve nada de esto ==='
SELECT set_config('vt.organization_id', '00000000-0000-4000-8000-000000000004', true);
SELECT (SELECT count(*) FROM meeting) AS reuniones,
       (SELECT count(*) FROM meeting_participant) AS participantes,
       (SELECT count(*) FROM meeting_agreement) AS acuerdos,
       (SELECT count(*) FROM meeting_minutes) AS actas;

ROLLBACK;
