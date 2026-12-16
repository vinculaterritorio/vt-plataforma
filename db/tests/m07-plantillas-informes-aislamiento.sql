-- m07-plantillas-informes-aislamiento.sql — RLS de 0133/0134 (Oleada B, B3).
-- juez: al menos 6 PASA
\set ON_ERROR_STOP off
\set UNACH '00000000-0000-4000-8000-000000000001'
\set AGRI  '00000000-0000-4000-8000-000000000004'
\set UBB   '00000000-0000-4000-8000-000000000005'
\set IDENT '00000000-0000-4000-8000-000000000031'
\set PROG  'b1330000-0000-4000-8000-000000000011'
\set TPL   'b1330000-0000-4000-8000-000000000021'
\set CRIT  'b1330000-0000-4000-8000-000000000031'
\set OPP   'b1330000-0000-4000-8000-000000000041'
\set APP   'b1330000-0000-4000-8000-000000000051'
\set ASG   'b1330000-0000-4000-8000-000000000061'
\set PERSON 'b1330000-0000-4000-8000-000000000071'
\set ENROLL 'b1330000-0000-4000-8000-000000000081'

BEGIN;

CREATE FUNCTION pg_temp.fijar(p_org uuid, p_identidad uuid) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('vt.organization_id', COALESCE(p_org::text, ''), true);
  PERFORM set_config('vt.identity_id', COALESCE(p_identidad::text, ''), true);
  PERFORM set_config('vt.alcance', '', true);
END
$$;

SET LOCAL ROLE vt_app_runtime;
SELECT pg_temp.fijar(:'UNACH'::uuid, :'IDENT'::uuid);

INSERT INTO academic_program (id, organization_id, name, level, status, created_by)
VALUES (:'PROG', :'UNACH', 'Carrera B3 informes', 'profesional', 'activa', :'IDENT');

INSERT INTO internship_report_template (
  id, organization_id, code, version, title, audience, report_kind,
  sections, includes_attendance, status, created_by)
VALUES (
  :'TPL', :'UNACH', 'inf-final-b3', 1, 'Informe final univ.', 'universidad', 'final',
  '[{"code":"resumen","title":"Resumen"},{"code":"asistencia","title":"Asistencia"}]'::jsonb,
  true, 'borrador', :'IDENT');

INSERT INTO internship_rubric_criterion (
  id, template_id, organization_id, code, label, weight, position)
VALUES (:'CRIT', :'TPL', :'UNACH', 'desempeno', 'Desempeño general', 100, 1);

\echo '=== (1) EL LADO QUE DEBE PASAR: UnACh ve su plantilla en borrador ==='
SELECT CASE WHEN count(*) = 1 THEN 'PASA B3-1-unach-ve-borrador'
            ELSE 'FALLA B3-1-unach-ve-borrador' END AS veredicto
  FROM internship_report_template WHERE id = :'TPL';

\echo '=== (2) EL LADO QUE DEBE PASAR: Agricola NO ve el borrador ==='
SELECT pg_temp.fijar(:'AGRI'::uuid, :'IDENT'::uuid);
SELECT CASE WHEN count(*) = 0 THEN 'PASA B3-2-agri-no-ve-borrador'
            ELSE 'FALLA B3-2-agri-no-ve-borrador' END AS veredicto
  FROM internship_report_template WHERE id = :'TPL';

\echo '=== (3) EL LADO QUE DEBE PASAR: UBB no ve la plantilla vigente (sin vínculo) ==='
SELECT pg_temp.fijar(:'UNACH'::uuid, :'IDENT'::uuid);
UPDATE internship_report_template
   SET status = 'vigente', published_by = :'IDENT', published_at = now()
 WHERE id = :'TPL';
SELECT pg_temp.fijar(:'UBB'::uuid, :'IDENT'::uuid);
SELECT CASE WHEN count(*) = 0 THEN 'PASA B3-3-ubb-no-ve-vigente'
            ELSE 'FALLA B3-3-ubb-no-ve-vigente' END AS veredicto
  FROM internship_report_template WHERE id = :'TPL';

\echo '=== (4) EL LADO QUE DEBE PASAR: con postulación, Agricola ve la vigente ==='
RESET ROLE;
INSERT INTO person (id, full_name) VALUES (:'PERSON', 'Estudiante B3')
ON CONFLICT (id) DO NOTHING;
SET LOCAL ROLE vt_app_runtime;
SELECT pg_temp.fijar(:'UNACH'::uuid, :'IDENT'::uuid);
INSERT INTO student_enrollment (
  id, organization_id, person_id, program_id, period, status,
  consent_recorded_by, consent_recorded_at, created_by)
VALUES (
  :'ENROLL', :'UNACH', :'PERSON', :'PROG', '2027-1', 'disponible',
  :'IDENT', now(), :'IDENT');
SELECT pg_temp.fijar(:'AGRI'::uuid, :'IDENT'::uuid);
INSERT INTO internship_opportunity (
  id, organization_id, kind, title, status, applications_close_on, created_by, vacancies)
VALUES (
  :'OPP', :'AGRI', 'practica', 'Práctica B3', 'publicada',
  CURRENT_DATE + 60, :'IDENT', 1);
SELECT pg_temp.fijar(:'UNACH'::uuid, :'IDENT'::uuid);
INSERT INTO internship_application (
  id, opportunity_id, applicant_person_id, applicant_organization_id,
  registered_by, status, created_at)
VALUES (
  :'APP', :'OPP', :'PERSON', :'UNACH',
  :'IDENT', 'postulada', now());
SELECT pg_temp.fijar(:'AGRI'::uuid, :'IDENT'::uuid);
UPDATE internship_application
   SET status = 'seleccionada', selected_by = :'IDENT', selected_at = now()
 WHERE id = :'APP';
SELECT CASE WHEN count(*) = 1 THEN 'PASA B3-4-agri-ve-vigente-con-postulacion'
            ELSE 'FALLA B3-4-agri-ve-vigente-con-postulacion' END AS veredicto
  FROM internship_report_template WHERE id = :'TPL';

\echo '=== (5) DEBE FALLAR: empresa intenta crear plantilla ==='
SAVEPOINT s5;
INSERT INTO internship_report_template (
  organization_id, code, title, audience, report_kind, sections, created_by)
VALUES (
  :'AGRI', 'ilegal', 'Plantilla ilegal', 'empresa', 'final',
  '[{"code":"x","title":"X"}]'::jsonb, :'IDENT');
ROLLBACK TO s5;

\echo '=== (6) DEBE FALLAR: vigente no se edita (D21) ==='
SELECT pg_temp.fijar(:'UNACH'::uuid, :'IDENT'::uuid);
SAVEPOINT s6;
UPDATE internship_report_template SET title = 'Hackeada' WHERE id = :'TPL';
ROLLBACK TO s6;

\echo '=== (6b) EL LADO QUE DEBE PASAR: tras el intento, el título sigue ==='
SELECT CASE WHEN title = 'Informe final univ.' THEN 'PASA B3-6-vigente-inmutable'
            ELSE 'FALLA B3-6-vigente-inmutable' END AS veredicto
  FROM internship_report_template WHERE id = :'TPL';

\echo '=== (7) EL LADO QUE DEBE PASAR: universidad escribe informe con nota y firma ==='
SELECT pg_temp.fijar(:'AGRI'::uuid, :'IDENT'::uuid);
INSERT INTO internship_assignment (id, application_id, starts_on, status)
VALUES (:'ASG', :'APP', CURRENT_DATE, 'en_curso');
SELECT pg_temp.fijar(:'UNACH'::uuid, :'IDENT'::uuid);
INSERT INTO internship_report (
  assignment_id, template_id, author_organization_id, period_label,
  content, attended_hours, final_grade, created_by)
VALUES (
  :'ASG', :'TPL', :'UNACH', 'final',
  '{"resumen":"ok"}'::jsonb, 120, 6.0, :'IDENT');
UPDATE internship_report
   SET status = 'firmado', signed_by = :'IDENT', signed_at = now(), human_reviewed = true
 WHERE assignment_id = :'ASG';
SELECT CASE WHEN status = 'firmado' AND final_grade = 6.0
            THEN 'PASA B3-7-univ-firma-con-nota'
            ELSE 'FALLA B3-7-univ-firma-con-nota' END AS veredicto
  FROM internship_report WHERE assignment_id = :'ASG';

\echo '=== (8) EL LADO QUE DEBE PASAR: org ajena (UBB) no ve el informe ==='
SELECT pg_temp.fijar(:'UBB'::uuid, :'IDENT'::uuid);
SELECT CASE WHEN count(*) = 0 THEN 'PASA B3-8-ajena-no-ve-informe'
            ELSE 'FALLA B3-8-ajena-no-ve-informe' END AS veredicto
  FROM internship_report WHERE assignment_id = :'ASG';

ROLLBACK;
