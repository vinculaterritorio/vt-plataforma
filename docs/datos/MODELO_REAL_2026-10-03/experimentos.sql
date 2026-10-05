-- Qué acepta EL MOTOR alrededor de la necesidad, sin el API delante (#298).
--
-- Se corre sobre la base desechable construida desde db/migrations, nunca sobre
-- `vt` ni producción. Todo va en una transacción que termina en ROLLBACK: no deja
-- filas. Cada caso dice ACEPTA o RECHAZA; «ACEPTA» significa que la regla, si
-- existe, vive sólo en el API.
--
--   docker exec -i vt_postgres psql -U postgres -d vt_modelo_298 -X -f - \
--     < docs/datos/MODELO_REAL_2026-10-03/experimentos.sql

\pset pager off
\set ON_ERROR_STOP on
BEGIN;

-- Dos organizaciones, una identidad y una necesidad de A, sembradas como
-- superusuario (la RLS no aplica al superusuario; lo que se mide va después,
-- como vt_app_runtime).
INSERT INTO person (id, full_name) VALUES ('00000000-0000-4000-a000-000000000001', 'Persona de prueba 298');
INSERT INTO vt_identity (id, person_id) VALUES ('00000000-0000-4000-a000-000000000002', '00000000-0000-4000-a000-000000000001');
INSERT INTO organization (id, legal_name, kind) VALUES
  ('00000000-0000-4000-a000-00000000000a', 'Org A 298', 'empresa'),
  ('00000000-0000-4000-a000-00000000000b', 'Org B 298', 'universidad');
INSERT INTO need (id, organization_id, created_by, title) VALUES
  ('00000000-0000-4000-a000-0000000000a1', '00000000-0000-4000-a000-00000000000a', '00000000-0000-4000-a000-000000000002', 'Necesidad de A');

SET LOCAL ROLE vt_app_runtime;

CREATE FUNCTION pg_temp.caso(etiqueta text, sentencia text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE sentencia;
  RETURN etiqueta || ' → ACEPTA';
EXCEPTION WHEN OTHERS THEN
  RETURN etiqueta || ' → RECHAZA (' || SQLSTATE || ': ' || left(SQLERRM, 90) || ')';
END $$;

\echo '== E0 control: con el tenant B fijado, la necesidad de A no se ve (la RLS funciona)'
SELECT set_config('vt.organization_id', '00000000-0000-4000-a000-00000000000b', true) IS NOT NULL AS tenant_b_fijado;
SELECT count(*) AS necesidades_de_a_visibles_desde_b FROM need WHERE id = '00000000-0000-4000-a000-0000000000a1';

\echo '== E1 desafío de B que apunta a la necesidad de A (FK simple, sin tenant)'
SELECT pg_temp.caso('E1 challenge de B con need_id de A',
  $q$INSERT INTO challenge (id, organization_id, need_id, created_by, title)
     VALUES ('00000000-0000-4000-a000-0000000000c1', '00000000-0000-4000-a000-00000000000b',
             '00000000-0000-4000-a000-0000000000a1', '00000000-0000-4000-a000-000000000002', 'Desafío de B')$q$);

\echo '== E1c contraste: sugerencia de IA de B sobre la necesidad de A (FK compuesta con el tenant)'
SELECT pg_temp.caso('E1c ai_suggestion de B con need_id de A',
  $q$INSERT INTO ai_suggestion (organization_id, need_id, ref, kind, text)
     VALUES ('00000000-0000-4000-a000-00000000000b', '00000000-0000-4000-a000-0000000000a1', 's-298', 'title', 'x')$q$);

SELECT set_config('vt.organization_id', '00000000-0000-4000-a000-00000000000a', true) IS NOT NULL AS tenant_a_fijado;

\echo '== E2 dos desafíos para la misma necesidad (sin UNIQUE sobre challenge.need_id)'
SELECT pg_temp.caso('E2a primer desafío de la necesidad',
  $q$INSERT INTO challenge (organization_id, need_id, created_by, title)
     VALUES ('00000000-0000-4000-a000-00000000000a', '00000000-0000-4000-a000-0000000000a1', '00000000-0000-4000-a000-000000000002', 'Uno')$q$);
SELECT pg_temp.caso('E2b segundo desafío de la misma necesidad',
  $q$INSERT INTO challenge (organization_id, need_id, created_by, title)
     VALUES ('00000000-0000-4000-a000-00000000000a', '00000000-0000-4000-a000-0000000000a1', '00000000-0000-4000-a000-000000000002', 'Dos')$q$);

\echo '== E3 ciclo de estados: el motor sólo conoce la lista, no las transiciones'
SELECT pg_temp.caso('E3a necesidad nueva que nace converted sin desafío',
  $q$INSERT INTO need (organization_id, created_by, title, status)
     VALUES ('00000000-0000-4000-a000-00000000000a', '00000000-0000-4000-a000-000000000002', 'Convertida sin desafío', 'converted')$q$);
SELECT pg_temp.caso('E3b la necesidad con desafíos vuelve a draft',
  $q$UPDATE need SET status = 'draft' WHERE id = '00000000-0000-4000-a000-0000000000a1'$q$);
SELECT pg_temp.caso('E3c original_text se sobrescribe',
  $q$UPDATE need SET original_text = 'otro texto' WHERE id = '00000000-0000-4000-a000-0000000000a1'$q$);
SELECT pg_temp.caso('E3d visibility pasa a public por UPDATE directo',
  $q$UPDATE need SET visibility = 'public' WHERE id = '00000000-0000-4000-a000-0000000000a1'$q$);

\echo '== E4 referencias polimórficas: sujeto que no existe'
SELECT pg_temp.caso('E4a audit_event sobre una necesidad inexistente',
  $q$INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type, subject_id)
     VALUES ('00000000-0000-4000-a000-00000000000a', '00000000-0000-4000-a000-000000000002', 'NeedUpdated', 'need', gen_random_uuid())$q$);
SELECT pg_temp.caso('E4b field_origin sobre una necesidad inexistente',
  $q$INSERT INTO field_origin (organization_id, subject_type, subject_id, field, origin)
     VALUES ('00000000-0000-4000-a000-00000000000a', 'need', gen_random_uuid(), 'description', 'manual')$q$);

\echo '== E5 borrado: el runtime tiene DELETE sobre need'
SELECT pg_temp.caso('E5a borrar una necesidad sin hijas',
  $q$DELETE FROM need WHERE title = 'Convertida sin desafío'$q$);
SELECT pg_temp.caso('E5b borrar la necesidad que tiene desafíos',
  $q$DELETE FROM need WHERE id = '00000000-0000-4000-a000-0000000000a1'$q$);

\echo '== E6 territorio: texto que contradice el código de comuna'
SELECT pg_temp.caso('E6 commune_cut de una comuna y territory con otro nombre',
  $q$UPDATE need SET commune_cut = (SELECT cut FROM comuna ORDER BY cut LIMIT 1), territory = 'Texto que no es esa comuna'
      WHERE id = '00000000-0000-4000-a000-0000000000a1'$q$);

RESET ROLE;
ROLLBACK;
