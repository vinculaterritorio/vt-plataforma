-- m07-oferta-universitaria-aislamiento.sql — RLS de 0128/0129 (Oleada B, B1).
-- juez: al menos 8 PASA
\set ON_ERROR_STOP on
\set UNACH '00000000-0000-4000-8000-000000000001'
\set AGRI  '00000000-0000-4000-8000-000000000004'
\set UBB   '00000000-0000-4000-8000-000000000005'
\set IDENT '00000000-0000-4000-8000-000000000031'
\set PROG_U 'b1280000-0000-4000-8000-000000000011'
\set PROG_B 'b1280000-0000-4000-8000-0000000000b1'
\set SUP_U  'b1290000-0000-4000-8000-000000000021'
\set OPP_A  'b1290000-0000-4000-8000-0000000000a1'

BEGIN;

CREATE FUNCTION pg_temp.fijar(p_org uuid, p_identidad uuid) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('vt.organization_id', COALESCE(p_org::text, ''), true);
  PERFORM set_config('vt.identity_id', COALESCE(p_identidad::text, ''), true);
  PERFORM set_config('vt.alcance', '', true);
END
$$;

-- Partida: UnACh crea carrera y cupo en borrador; Agricola publica oportunidad.
SET LOCAL ROLE vt_app_runtime;
SELECT pg_temp.fijar(:'UNACH'::uuid, :'IDENT'::uuid);

INSERT INTO academic_program (id, organization_id, name, level, status, created_by)
VALUES (:'PROG_U', :'UNACH', 'Ingeniería en Alimentos', 'profesional', 'activa', :'IDENT');

INSERT INTO internship_supply (
  id, program_id, organization_id, period, kinds, students_min, students_max,
  visibility, status, created_by)
VALUES (
  :'SUP_U', :'PROG_U', :'UNACH', '2027-1', ARRAY['practica']::text[],
  3, 8, 'ecosistema', 'borrador', :'IDENT');

SELECT pg_temp.fijar(:'AGRI'::uuid, :'IDENT'::uuid);
INSERT INTO internship_opportunity (
  id, organization_id, kind, title, status, applications_close_on, created_by, host_area)
VALUES (
  :'OPP_A', :'AGRI', 'practica', 'Práctica packing B1', 'borrador',
  CURRENT_DATE + 60, :'IDENT', 'Packing frío');

\echo '=== (1) PASA: UnACh ve su carrera ==='
SELECT pg_temp.fijar(:'UNACH'::uuid, :'IDENT'::uuid);
SELECT count(*) = 1 AS pasa FROM academic_program WHERE id = :'PROG_U';

\echo '=== (2) PASA: Agricola lee la carrera ACTIVA de UnACh ==='
SELECT pg_temp.fijar(:'AGRI'::uuid, :'IDENT'::uuid);
SELECT count(*) = 1 AS pasa FROM academic_program WHERE id = :'PROG_U';

\echo '=== (3) PASA: Agricola NO ve el cupo en borrador (0 filas) ==='
SELECT count(*) = 0 AS pasa FROM internship_supply WHERE id = :'SUP_U';

\echo '=== (4) PASA: publicar cupo y Agricola ve el rango ==='
SELECT pg_temp.fijar(:'UNACH'::uuid, :'IDENT'::uuid);
UPDATE internship_supply
   SET status = 'publicada', published_by = :'IDENT', published_at = now()
 WHERE id = :'SUP_U';
SELECT pg_temp.fijar(:'AGRI'::uuid, :'IDENT'::uuid);
SELECT (students_min = 3 AND students_max = 8) AS pasa
  FROM internship_supply WHERE id = :'SUP_U';

\echo '=== (5) RECHAZA: empresa intenta crear carrera ==='
SELECT pg_temp.fijar(:'AGRI'::uuid, :'IDENT'::uuid);
DO $$
DECLARE
  ok boolean := false;
BEGIN
  BEGIN
    INSERT INTO academic_program (organization_id, name, level, created_by)
    VALUES ('00000000-0000-4000-8000-000000000004', 'Carrera ilegal', 'profesional',
            '00000000-0000-4000-8000-000000000031');
  EXCEPTION WHEN check_violation THEN
    IF SQLERRM LIKE '%universidad%' OR SQLSTATE = '23514' THEN
      ok := true;
    END IF;
  END;
  IF NOT ok THEN
    RAISE EXCEPTION 'FALLA: la empresa pudo crear una carrera';
  END IF;
  RAISE NOTICE 'pasa: empresa rechazada al crear carrera';
END $$;
SELECT true AS pasa;

\echo '=== (6) PASA: Agricola dirige oportunidad a carrera de UnACh ==='
SELECT pg_temp.fijar(:'AGRI'::uuid, :'IDENT'::uuid);
INSERT INTO internship_opportunity_program (opportunity_id, organization_id, program_id, added_by)
VALUES (:'OPP_A', :'AGRI', :'PROG_U', :'IDENT');
SELECT count(*) = 1 AS pasa FROM internship_opportunity_program WHERE opportunity_id = :'OPP_A';

\echo '=== (7) RECHAZA: cupo con carrera de otra universidad (FK) ==='
SELECT pg_temp.fijar(:'UBB'::uuid, :'IDENT'::uuid);
INSERT INTO academic_program (id, organization_id, name, level, created_by)
VALUES (:'PROG_B', :'UBB', 'Agronomía UBB', 'profesional', :'IDENT');
SELECT pg_temp.fijar(:'UNACH'::uuid, :'IDENT'::uuid);
DO $$
DECLARE ok boolean := false;
BEGIN
  BEGIN
    INSERT INTO internship_supply (
      program_id, organization_id, period, kinds, students_min, students_max, created_by)
    VALUES (
      'b1280000-0000-4000-8000-0000000000b1',
      '00000000-0000-4000-8000-000000000001',
      '2027-2', ARRAY['practica']::text[], 1, 2,
      '00000000-0000-4000-8000-000000000031');
  EXCEPTION WHEN foreign_key_violation THEN
    ok := true;
  END;
  IF NOT ok THEN
    RAISE EXCEPTION 'FALLA: se aceptó un cupo con carrera ajena';
  END IF;
  RAISE NOTICE 'pasa: FK cruzada rechazada';
END $$;
SELECT true AS pasa;

\echo '=== (8) PASA: UnACh encuentra oportunidad dirigida a su carrera ==='
SELECT pg_temp.fijar(:'UNACH'::uuid, :'IDENT'::uuid);
-- Publicar para que UnACh la vea (política de opportunity)
SELECT pg_temp.fijar(:'AGRI'::uuid, :'IDENT'::uuid);
UPDATE internship_opportunity SET status = 'publicada' WHERE id = :'OPP_A';
SELECT pg_temp.fijar(:'UNACH'::uuid, :'IDENT'::uuid);
SELECT count(*) = 1 AS pasa
  FROM internship_opportunity o
 WHERE EXISTS (
   SELECT 1 FROM internship_opportunity_program op
    WHERE op.opportunity_id = o.id AND op.program_id = :'PROG_U');

ROLLBACK;
