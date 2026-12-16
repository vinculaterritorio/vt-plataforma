-- m07-puente-invitada-aislamiento.sql — B5 / D24-a (0136).
-- juez: al menos 4 PASA
-- Corre como superusuario (puerta). Fixture sin ROLE; aserciones bajo
-- vt_app_runtime. La invitada fija vt.alcance='invitacion' (0089).
\set ON_ERROR_STOP off
\set UNACH '00000000-0000-4000-8000-000000000001'
\set AGRI  '00000000-0000-4000-8000-000000000004'
\set UBB   '00000000-0000-4000-8000-000000000005'
\set IDENT_U '00000000-0000-4000-8000-000000000031'
\set IDENT_E '00000000-0000-4000-8000-000000000032'
\set CHAL  'b1360000-0000-4000-8000-000000000001'
\set CAP   'b1360000-0000-4000-8000-000000000002'
\set CAND  'b1360000-0000-4000-8000-000000000003'
\set INV   'b1360000-0000-4000-8000-000000000004'

BEGIN;

CREATE FUNCTION pg_temp.fijar(p_org uuid, p_identidad uuid, p_alcance text DEFAULT '') RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('vt.organization_id', COALESCE(p_org::text, ''), true);
  PERFORM set_config('vt.identity_id', COALESCE(p_identidad::text, ''), true);
  PERFORM set_config('vt.alcance', COALESCE(p_alcance, ''), true);
END
$$;

INSERT INTO challenge (
  id, organization_id, created_by, title, objective, scope,
  status, visibility, reviewed_by, reviewed_at, submitted_at, sent_to_matching_at, version)
VALUES (
  :'CHAL', :'AGRI', :'IDENT_E', 'Desafío B5 puente',
  'objetivo suficiente para el puente B5 de prácticas',
  'alcance regional de prueba B5',
  'published', 'ecosystem', :'IDENT_U', now(), now(), now(), 1);

INSERT INTO capability (
  id, organization_id, subject_type, title, validation_status, visibility, created_by)
VALUES (
  :'CAP', :'UNACH', 'organizacion', 'Capacidad B5 puente', 'declarada', 'ecosistema', :'IDENT_U');

INSERT INTO match_candidate (
  id, organization_id, challenge_id, capability_id, origin, rationale,
  status, shortlisted_by, shortlisted_at, desafio_en_matching, created_by)
VALUES (
  :'CAND', :'AGRI', :'CHAL', :'CAP', 'manual',
  'Fundamento suficiente para shortlist de B5 puente.',
  'en_shortlist', :'IDENT_U', now(), true, :'IDENT_U');

INSERT INTO collaboration_invitation (
  id, organization_id, candidate_id, candidate_invitable, status,
  sent_by, sent_at, expires_at, invited_organization_id, challenge_id, capability_id)
VALUES (
  :'INV', :'AGRI', :'CAND', true, 'enviada',
  :'IDENT_E', now(), now() + interval '30 days', :'UNACH', :'CHAL', :'CAP');

SET LOCAL ROLE vt_app_runtime;

\echo '=== (1) Dueña AGRI puede anclar (sin alcance de invitación) ==='
SELECT pg_temp.fijar(:'AGRI'::uuid, :'IDENT_E'::uuid, '');
SELECT CASE WHEN vt_puede_anclar_oportunidad_a_desafio(:'CHAL'::uuid)
            THEN 'PASA B5-1-agri-dueña-ancla'
            ELSE 'FALLA B5-1-agri-dueña-ancla' END AS veredicto;

\echo '=== (2) Invitada UNACH puede anclar CON alcance invitacion ==='
SELECT pg_temp.fijar(:'UNACH'::uuid, :'IDENT_U'::uuid, 'invitacion');
SELECT CASE WHEN vt_puede_anclar_oportunidad_a_desafio(:'CHAL'::uuid)
            THEN 'PASA B5-2-unach-invitada-ancla'
            ELSE 'FALLA B5-2-unach-invitada-ancla' END AS veredicto;

\echo '=== (3) UBB ajena NO puede anclar ni con alcance ==='
SELECT pg_temp.fijar(:'UBB'::uuid, :'IDENT_U'::uuid, 'invitacion');
SELECT CASE WHEN NOT vt_puede_anclar_oportunidad_a_desafio(:'CHAL'::uuid)
            THEN 'PASA B5-3-ubb-ajena-no-ancla'
            ELSE 'FALLA B5-3-ubb-ajena-no-ancla' END AS veredicto;

\echo '=== (4) Sin alcance, la invitada tampoco ancla (el API debe fijarlo) ==='
SELECT pg_temp.fijar(:'UNACH'::uuid, :'IDENT_U'::uuid, '');
SELECT CASE WHEN NOT vt_puede_anclar_oportunidad_a_desafio(:'CHAL'::uuid)
            THEN 'PASA B5-4-sin-alcance-no-ancla'
            ELSE 'FALLA B5-4-sin-alcance-no-ancla' END AS veredicto;

ROLLBACK;
