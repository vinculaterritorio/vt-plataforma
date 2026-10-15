-- Para el juez de la puerta (#361): los casos que esta suite da hoy, como mínimo.
-- juez: al menos 7 PASA
\set ON_ERROR_STOP off
\set UNACH '00000000-0000-4000-8000-000000000001'
\set AGRI  '00000000-0000-4000-8000-000000000004'
\set UBB   '00000000-0000-4000-8000-000000000005'
\set IDENT '00000000-0000-4000-8000-000000000031'
BEGIN;
SET LOCAL ROLE vt_app_runtime;
-- Desde la 0111 (#314 g2) el alta y la selección los firma la identidad de la
-- sesión, como la fija el API: registered_by y selected_by son :'IDENT'.
SELECT set_config('vt.identity_id', :'IDENT', true);
-- Agricola publica la oportunidad; UnACh registra a la postulante.
SELECT set_config('vt.organization_id', :'AGRI', true);
INSERT INTO internship_opportunity (id, organization_id, kind, title, status, applications_close_on, created_by)
VALUES ('b1000000-0000-4000-8000-000000000001', :'AGRI', 'practica', 'Practica en packing', 'publicada', CURRENT_DATE + 30, :'IDENT');

\echo '=== (1) DEBE FALLAR: publicar sin plazo de postulacion ==='
SAVEPOINT s1;
INSERT INTO internship_opportunity (organization_id, kind, title, status)
VALUES (:'AGRI', 'tesis', 'Sin plazo', 'publicada');
\echo '     ^ publicar sin decir hasta cuando deja a la gente esperando'
ROLLBACK TO s1;

\echo ''
\echo '=== (2) UnACh VE la oportunidad publicada de Agricola ==='
SELECT set_config('vt.organization_id', :'UNACH', true);
SELECT count(*) AS oportunidades_visibles FROM internship_opportunity;

\echo ''
\echo '=== (3) pero NO la puede editar ==='
SAVEPOINT s3;
UPDATE internship_opportunity SET title = 'Secuestrada' WHERE id = 'b1000000-0000-4000-8000-000000000001';
\echo '     ^ debe decir UPDATE 0'
ROLLBACK TO s3;

\echo ''
\echo '=== (4) UnACh registra a una postulante ==='
INSERT INTO internship_application (id, opportunity_id, applicant_person_id, applicant_organization_id, registered_by, motivation)
SELECT 'b2000000-0000-4000-8000-000000000001', 'b1000000-0000-4000-8000-000000000001', p.id, :'UNACH', :'IDENT', 'Quiere trabajar en cadena de frio.'
  FROM person p LIMIT 1;
SELECT status, assignable FROM internship_application;

\echo ''
\echo '=== (5) P0-equivalente RF-006: seleccionar SIN decir quien ==='
SELECT set_config('vt.organization_id', :'AGRI', true);
SAVEPOINT s5;
UPDATE internship_application SET status = 'seleccionada' WHERE id = 'b2000000-0000-4000-8000-000000000001';
\echo '     ^ debe fallar: no hay seleccion sin una persona y una hora'
ROLLBACK TO s5;

\echo ''
\echo '=== (6) ATAQUE: asignar a quien NO fue seleccionado ==='
SAVEPOINT s6;
INSERT INTO internship_assignment (application_id, starts_on)
VALUES ('b2000000-0000-4000-8000-000000000001', CURRENT_DATE);
\echo '     ^ debe fallar: la clave foranea compuesta lo impide'
ROLLBACK TO s6;

\echo ''
\echo '=== (7) EL LADO QUE DEBE PASAR: seleccionar con sello, luego asignar ==='
UPDATE internship_application
   SET status='seleccionada', selected_by=:'IDENT', selected_at=now()
 WHERE id='b2000000-0000-4000-8000-000000000001';
SELECT status, assignable FROM internship_application;
INSERT INTO internship_assignment (id, application_id, starts_on)
VALUES ('b3000000-0000-4000-8000-000000000001','b2000000-0000-4000-8000-000000000001', CURRENT_DATE);
SELECT status FROM internship_assignment;

\echo ''
\echo '=== (8) DEBE FALLAR: descartar sin motivo ==='
SAVEPOINT s8;
UPDATE internship_application SET status='descartada', selected_by=NULL, selected_at=NULL
 WHERE id='b2000000-0000-4000-8000-000000000001';
ROLLBACK TO s8;

\echo ''
\echo '=== (9) DEBE FALLAR: cerrar una asignacion sin decir como termino ==='
SAVEPOINT s9;
UPDATE internship_assignment SET status='completada' WHERE id='b3000000-0000-4000-8000-000000000001';
ROLLBACK TO s9;

\echo ''
\echo '=== (10) una evaluacion, y no se puede reescribir ==='
INSERT INTO internship_checkpoint (assignment_id, occurred_on, kind, summary, score, author)
VALUES ('b3000000-0000-4000-8000-000000000001', CURRENT_DATE, 'evaluacion_intermedia', 'Buen desempeno en terreno, falta informe.', 6, :'IDENT');
SAVEPOINT s10;
UPDATE internship_checkpoint SET summary = 'reescrita';
\echo '     ^ debe fallar por permisos: se corrige emitiendo otro'
ROLLBACK TO s10;

\echo ''
\echo '=== (11) RF-009: una TERCERA organizacion no ve nada de esto ==='
SELECT set_config('vt.organization_id', :'UBB', true);
SELECT (SELECT count(*) FROM internship_application) AS postulaciones,
       (SELECT count(*) FROM internship_assignment) AS asignaciones,
       (SELECT count(*) FROM internship_checkpoint) AS evaluaciones,
       (SELECT count(*) FROM internship_opportunity) AS oportunidades;
\echo '     ^ oportunidades 1 (es publica), el resto 0'

\echo ''
\echo '=== (12) y las DOS partes si: la que publica y la que registro ==='
SELECT set_config('vt.organization_id', :'UNACH', true);
SELECT count(*) AS ve_unach FROM internship_application;
SELECT set_config('vt.organization_id', :'AGRI', true);
SELECT count(*) AS ve_agricola FROM internship_application;
ROLLBACK;
