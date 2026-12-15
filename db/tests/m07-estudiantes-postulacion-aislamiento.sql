-- m07-estudiantes-postulacion-aislamiento.sql — RLS 0130/0131 (Oleada B, B2).
-- juez: al menos 8 PASA
\set ON_ERROR_STOP on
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

\echo '=== (1) PASA: UnACh ve su inscripción ==='
SELECT pg_temp.fijar(:'UNACH'::uuid, :'IDENT'::uuid);
SELECT count(*) = 1 AS pasa FROM student_enrollment WHERE id = :'ENROLL';

\echo '=== (2) PASA: Agricola NO ve la inscripción antes de postular (0 filas) ==='
SELECT pg_temp.fijar(:'AGRI'::uuid, :'IDENT'::uuid);
SELECT count(*) = 0 AS pasa FROM student_enrollment WHERE id = :'ENROLL';

\echo '=== (3) PASA: UBB no ve la inscripción de UnACh ==='
SELECT pg_temp.fijar(:'UBB'::uuid, :'IDENT'::uuid);
SELECT count(*) = 0 AS pasa FROM student_enrollment WHERE id = :'ENROLL';

\echo '=== (4) RECHAZA: empresa intenta crear inscripción ==='
SELECT pg_temp.fijar(:'AGRI'::uuid, :'IDENT'::uuid);
DO $$
DECLARE
  ok boolean := false;
BEGIN
  BEGIN
    INSERT INTO student_enrollment (
      organization_id, person_id, program_id, period, status,
      consent_recorded_by, consent_recorded_at, created_by)
    VALUES (
      '00000000-0000-4000-8000-000000000004',
      'b1300000-0000-4000-8000-0000000000c1',
      'b1300000-0000-4000-8000-000000000011',
      '2027-2', 'disponible',
      '00000000-0000-4000-8000-000000000031', now(),
      '00000000-0000-4000-8000-000000000031');
  EXCEPTION WHEN check_violation OR foreign_key_violation OR insufficient_privilege THEN
    ok := true;
  END;
  IF NOT ok THEN
    RAISE EXCEPTION 'FALLA: la empresa pudo crear inscripción';
  END IF;
  RAISE NOTICE 'pasa: empresa no crea inscripción';
END $$;

\echo '=== (5) PASA: UnACh postula con inscripción disponible ==='
SELECT pg_temp.fijar(:'UNACH'::uuid, :'IDENT'::uuid);
INSERT INTO internship_application (
  id, opportunity_id, applicant_person_id, applicant_organization_id,
  registered_by, status, created_at)
VALUES (
  :'APP_A', :'OPP_A', :'PERSONA', :'UNACH',
  :'IDENT', 'postulada', now());
SELECT count(*) = 1 AS pasa FROM internship_application WHERE id = :'APP_A';

\echo '=== (6) PASA: tras postular, Agricola lee la inscripción (contraparte) ==='
SELECT pg_temp.fijar(:'AGRI'::uuid, :'IDENT'::uuid);
SELECT count(*) = 1 AS pasa FROM student_enrollment WHERE id = :'ENROLL';

\echo '=== (7) RECHAZA: postular sin consentimiento (status retirada) ==='
SELECT pg_temp.fijar(:'UNACH'::uuid, :'IDENT'::uuid);
UPDATE student_enrollment
   SET status = 'retirada', withdrawn_at = now()
 WHERE id = :'ENROLL';
DO $$
DECLARE
  ok boolean := false;
BEGIN
  BEGIN
    INSERT INTO internship_application (
      opportunity_id, applicant_person_id, applicant_organization_id,
      registered_by, status, created_at)
    VALUES (
      'b1300000-0000-4000-8000-0000000000a1',
      'b1300000-0000-4000-8000-0000000000c1',
      '00000000-0000-4000-8000-000000000001',
      '00000000-0000-4000-8000-000000000031',
      'postulada', now());
  EXCEPTION WHEN insufficient_privilege OR check_violation THEN
    ok := true;
  END;
  IF NOT ok THEN
    RAISE EXCEPTION 'FALLA: postuló sin estudiante disponible';
  END IF;
  RAISE NOTICE 'pasa: sin consentimiento no postula';
END $$;

\echo '=== (8) PASA: cable 0111 — un solo disparador de usuario en application ==='
RESET ROLE;
SELECT count(*) = 1 AS pasa
  FROM pg_trigger t
  JOIN pg_class c ON c.oid = t.tgrelid
 WHERE c.relname = 'internship_application'
   AND NOT t.tgisinternal
   AND t.tgname = 'internship_application_cada_parte_su_transicion';

ROLLBACK;
