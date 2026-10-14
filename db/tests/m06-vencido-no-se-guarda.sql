-- Para el juez de la puerta (#361): los casos que esta suite da hoy, como mínimo.
-- juez: al menos 7 PASA
\set ON_ERROR_STOP off
\set UNACH '00000000-0000-4000-8000-000000000001'
\set AGRI  '00000000-0000-4000-8000-000000000004'
\set IDENT '00000000-0000-4000-8000-000000000031'
BEGIN;
SET LOCAL ROLE vt_app_runtime;
SELECT set_config('vt.organization_id', :'UNACH', true);

\echo '=== (1) DEBE FALLAR: guardar el estado «vencido» ==='
SAVEPOINT s1;
INSERT INTO agreement (organization_id, title, status) VALUES (:'UNACH', 'Convenio', 'vencido');
\echo '     ^ vencido no es un estado, es una comparacion con hoy'
ROLLBACK TO s1;

\echo ''
\echo '=== (2) DEBE FALLAR: vigente sin fechas ==='
SAVEPOINT s2;
INSERT INTO agreement (organization_id, title, status) VALUES (:'UNACH', 'Convenio', 'vigente');
\echo '     ^ sin fechas no se puede medir ni alertar (RF-006, RF-007)'
ROLLBACK TO s2;

\echo ''
\echo '=== (3) DEBE FALLAR: vigencia al reves ==='
SAVEPOINT s3;
INSERT INTO agreement (organization_id, title, status, valid_from, valid_until)
VALUES (:'UNACH', 'Convenio', 'vigente', '2027-01-01', '2026-01-01');
ROLLBACK TO s3;

\echo ''
\echo '=== (4) EL LADO QUE DEBE PASAR: vigente con fechas ==='
INSERT INTO agreement (id, organization_id, title, status, signed_on, valid_from, valid_until, created_by)
VALUES ('d0000000-0000-4000-8000-000000000001', :'UNACH', 'Convenio marco UnACh-Agricola',
        'vigente', '2026-01-10', '2026-02-01', '2026-08-31', :'IDENT');
SELECT title, status, valid_until < current_date AS vencido_derivado FROM agreement;

\echo ''
\echo '=== (5) DEBE FALLAR: terminar sin fecha ni motivo ==='
SAVEPOINT s5;
UPDATE agreement SET status = 'terminado' WHERE id = 'd0000000-0000-4000-8000-000000000001';
ROLLBACK TO s5;

\echo ''
\echo '=== (6) EL LADO QUE DEBE PASAR: terminar con fecha y motivo ==='
SAVEPOINT s6;
UPDATE agreement SET status='terminado', terminated_on=current_date,
       termination_note='Termino anticipado por acuerdo de las partes.'
 WHERE id = 'd0000000-0000-4000-8000-000000000001';
SELECT status FROM agreement;
ROLLBACK TO s6;

\echo ''
\echo '=== (7) partes y proyectos ==='
INSERT INTO agreement_organization (agreement_id, organization_id, role)
VALUES ('d0000000-0000-4000-8000-000000000001', :'AGRI', 'firmante');
INSERT INTO project (id, organization_id, created_by, title)
VALUES ('e0000000-0000-4000-8000-000000000001', :'UNACH', :'IDENT', 'Proyecto amparado');
INSERT INTO agreement_project (agreement_id, project_id)
VALUES ('d0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000001');
SELECT (SELECT count(*) FROM agreement_organization) AS partes,
       (SELECT count(*) FROM agreement_project) AS proyectos;

\echo ''
\echo '=== (8) un documento del convenio, sin necesidad detras ==='
INSERT INTO file_asset (organization_id, subject_type, subject_id, uploaded_by, file_name, mime_type, size_bytes, content)
VALUES (:'UNACH', 'agreement', 'd0000000-0000-4000-8000-000000000001', :'IDENT', 'convenio-firmado.pdf', 'application/pdf', 3, '\x616263');
SELECT count(*) AS documentos FROM file_asset WHERE subject_type = 'agreement';

\echo ''
\echo '=== (9) DEBE FALLAR: borrar un convenio ==='
SAVEPOINT s9;
DELETE FROM agreement WHERE id = 'd0000000-0000-4000-8000-000000000001';
\echo '     ^ un convenio no se borra, se termina'
ROLLBACK TO s9;

\echo ''
\echo '=== (10) pero SI se puede desligar un proyecto mal relacionado ==='
DELETE FROM agreement_project WHERE agreement_id = 'd0000000-0000-4000-8000-000000000001';
SELECT count(*) AS proyectos_tras_borrar FROM agreement_project;

\echo ''
\echo '=== (11) RLS: desde Agricola no se ve, aunque sea parte firmante ==='
SELECT set_config('vt.organization_id', :'AGRI', true);
SELECT (SELECT count(*) FROM agreement) AS convenios,
       (SELECT count(*) FROM agreement_organization) AS partes;
ROLLBACK;
