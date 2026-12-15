-- m07-estudiantes-postulacion-aislamiento.sql — RLS 0130/0131 (Oleada B, B2).
-- Los DEBE FALLAR no emiten veredicto; hay 6 positivos.
-- juez: al menos 6 PASA
\set ON_ERROR_STOP off
\set UNACH '00000000-0000-4000-8000-000000000001'
\set AGRI  '00000000-0000-4000-8000-000000000004'
\set UBB   '00000000-0000-4000-8000-000000000005'
\set IDENT '00000000-0000-4000-8000-000000000031'
\set PROG_U 'b1300000-0000-4000-8000-000000000011'
\set PROG_B 'b1300000-0000-4000-8000-0000000000b1'
\set PERSONA 'b1300000-0000-4000-8000-0000000000c1'
\set ENROLL 'b1300000-0000-4000-8000-0000000000d1'
\set OPP_A  'b1300000-0000-4000-8000-0000000000a1'
\set APP_A  'b1300000-0000-4000-8000-0000000000f1'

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
VALUES (:'PROG_U', :'UNACH', 'Carrera B2 aislamiento', 'profesional', 'activa', :'IDENT');

-- person no tiene RLS: insert directo.
RESET ROLE;
INSERT INTO person (id, full_name) VALUES (:'PERSONA', 'Estudiante Aislamiento B2')
ON CONFLICT (id) DO NOTHING;
SET LOCAL ROLE vt_app_runtime;
SELECT pg_temp.fijar(:'UNACH'::uuid, :'IDENT'::uuid);

INSERT INTO student_enrollment (
  id, organization_id, person_id, program_id, period, status,
  consent_recorded_by, consent_recorded_at, created_by)
VALUES (
  :'ENROLL', :'UNACH', :'PERSONA', :'PROG_U', '2027-1', 'disponible',
  :'IDENT', now(), :'IDENT');

SELECT pg_temp.fijar(:'AGRI'::uuid, :'IDENT'::uuid);
INSERT INTO internship_opportunity (
  id, organization_id, kind, title, status, applications_close_on, created_by)
VALUES (
  :'OPP_A', :'AGRI', 'practica', 'Opp B2 aislamiento', 'publicada',
  CURRENT_DATE + 60, :'IDENT');

\echo '=== (1) EL LADO QUE DEBE PASAR: UnACh ve su inscripción ==='
SELECT pg_temp.fijar(:'UNACH'::uuid, :'IDENT'::uuid);
SELECT CASE WHEN count(*) = 1 THEN 'PASA B2-1-unach-ve-inscripcion'
            ELSE 'FALLA B2-1-unach-ve-inscripcion' END AS veredicto
  FROM student_enrollment WHERE id = :'ENROLL';

\echo '=== (2) EL LADO QUE DEBE PASAR: Agricola NO ve la inscripción antes de postular ==='
SELECT pg_temp.fijar(:'AGRI'::uuid, :'IDENT'::uuid);
SELECT CASE WHEN count(*) = 0 THEN 'PASA B2-2-agri-no-ve-antes'
            ELSE 'FALLA B2-2-agri-no-ve-antes' END AS veredicto
  FROM student_enrollment WHERE id = :'ENROLL';

\echo '=== (3) EL LADO QUE DEBE PASAR: UBB no ve la inscripción de UnACh ==='
SELECT pg_temp.fijar(:'UBB'::uuid, :'IDENT'::uuid);
SELECT CASE WHEN count(*) = 0 THEN 'PASA B2-3-ubb-no-ve'
            ELSE 'FALLA B2-3-ubb-no-ve' END AS veredicto
  FROM student_enrollment WHERE id = :'ENROLL';

\echo '=== (4) DEBE FALLAR: empresa intenta crear inscripción ==='
SELECT pg_temp.fijar(:'AGRI'::uuid, :'IDENT'::uuid);
SAVEPOINT s4;
INSERT INTO student_enrollment (
  organization_id, person_id, program_id, period, status,
  consent_recorded_by, consent_recorded_at, created_by)
VALUES (
  :'AGRI', :'PERSONA', :'PROG_U', '2027-2', 'disponible',
  :'IDENT', now(), :'IDENT');
ROLLBACK TO s4;

\echo '=== (5) EL LADO QUE DEBE PASAR: UnACh postula con inscripción disponible ==='
SELECT pg_temp.fijar(:'UNACH'::uuid, :'IDENT'::uuid);
INSERT INTO internship_application (
  id, opportunity_id, applicant_person_id, applicant_organization_id,
  registered_by, status, created_at)
VALUES (
  :'APP_A', :'OPP_A', :'PERSONA', :'UNACH',
  :'IDENT', 'postulada', now());
SELECT CASE WHEN count(*) = 1 THEN 'PASA B2-5-unach-postula'
            ELSE 'FALLA B2-5-unach-postula' END AS veredicto
  FROM internship_application WHERE id = :'APP_A';

\echo '=== (6) EL LADO QUE DEBE PASAR: tras postular, Agricola lee la inscripción (contraparte) ==='
SELECT pg_temp.fijar(:'AGRI'::uuid, :'IDENT'::uuid);
SELECT CASE WHEN count(*) = 1 THEN 'PASA B2-6-agri-lee-contraparte'
            ELSE 'FALLA B2-6-agri-lee-contraparte' END AS veredicto
  FROM student_enrollment WHERE id = :'ENROLL';

\echo '=== (7) DEBE FALLAR: postular sin estudiante disponible (retirada) ==='
SELECT pg_temp.fijar(:'UNACH'::uuid, :'IDENT'::uuid);
UPDATE student_enrollment
   SET status = 'retirada', withdrawn_at = now()
 WHERE id = :'ENROLL';
SAVEPOINT s7;
INSERT INTO internship_application (
  opportunity_id, applicant_person_id, applicant_organization_id,
  registered_by, status, created_at)
VALUES (
  :'OPP_A', :'PERSONA', :'UNACH',
  :'IDENT', 'postulada', now());
ROLLBACK TO s7;

\echo '=== (8) EL LADO QUE DEBE PASAR: cable 0111 — un solo disparador de usuario en application ==='
RESET ROLE;
SELECT CASE WHEN count(*) = 1 THEN 'PASA B2-8-un-solo-disparador'
            ELSE 'FALLA B2-8-un-solo-disparador' END AS veredicto
  FROM pg_trigger t
  JOIN pg_class c ON c.oid = t.tgrelid
 WHERE c.relname = 'internship_application'
   AND NOT t.tgisinternal
   AND t.tgname = 'internship_application_cada_parte_su_transicion';

ROLLBACK;
