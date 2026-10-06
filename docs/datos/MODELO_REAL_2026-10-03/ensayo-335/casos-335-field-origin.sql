-- Casos de motor de la PROPUESTA APLAZADA: clave real de `field_origin` por
-- columna generada (#335; pendiente de la pregunta 1 de §8 del diseño).
--
-- Qué mide: lo que cambia, y lo que cuesta, con cada una de las dos variantes de
-- `ensayo-335/ddl/aplazada_field_origin_clave_real_*.sql`:
--   A  ON DELETE CASCADE    B  sin acción al borrar
-- Las líneas G3.* son las que distinguen una variante de la otra.
--
-- Contra qué base: una DESECHABLE (vt_335_*) con los cinco borradores del ensayo
-- aplicados y, además, UNA de las dos variantes. Sobre una base sin la variante
-- también corre (sirve de «antes»): las líneas que nombran la columna generada
-- salen entonces como RECHAZA 42703. Las bases se hacen con construir.sh y
-- aplicar.sh, de esta carpeta (ver lib.sh).
--
--   docker exec -i vt_postgres psql -U postgres -d vt_335_<algo> -X -f - \
--     < docs/datos/MODELO_REAL_2026-10-03/ensayo-335/casos-335-field-origin.sql
--
-- Todo va en una transacción que termina en ROLLBACK: no deja filas.

\pset pager off
\pset format unaligned
\pset tuples_only on
\set QUIET on
\set ON_ERROR_STOP on
BEGIN;

INSERT INTO person (id, full_name) VALUES
  ('00000000-0000-4000-f400-000000000001', 'Ensayo 335 origen uno'),
  ('00000000-0000-4000-f400-000000000011', 'Ensayo 335 origen dos');
INSERT INTO vt_identity (id, person_id) VALUES
  ('00000000-0000-4000-f400-000000000002', '00000000-0000-4000-f400-000000000001'),
  ('00000000-0000-4000-f400-000000000012', '00000000-0000-4000-f400-000000000011');
INSERT INTO organization (id, legal_name, kind) VALUES
  ('00000000-0000-4000-f400-00000000000a', 'Empresa A 335 origen',  'empresa'),
  ('00000000-0000-4000-f400-00000000000e', 'Operador E 335 origen', 'operador');
-- a1: borrador con orígenes, se borrará. a3: convertida con desafío enviado, la
-- lee el operador. a4: borrador sin orígenes. a5: convertida, enviada, para G3.d.
INSERT INTO need (id, organization_id, created_by, title, status) VALUES
  ('00000000-0000-4000-f400-0000000000a1', '00000000-0000-4000-f400-00000000000a', '00000000-0000-4000-f400-000000000002', 'A · borrador con orígenes', 'draft'),
  ('00000000-0000-4000-f400-0000000000a3', '00000000-0000-4000-f400-00000000000a', '00000000-0000-4000-f400-000000000002', 'A · convertida, enviada',   'converted'),
  ('00000000-0000-4000-f400-0000000000a4', '00000000-0000-4000-f400-00000000000a', '00000000-0000-4000-f400-000000000002', 'A · borrador sin orígenes', 'draft'),
  ('00000000-0000-4000-f400-0000000000a5', '00000000-0000-4000-f400-00000000000a', '00000000-0000-4000-f400-000000000002', 'A · otra convertida, enviada', 'converted');
INSERT INTO challenge (id, organization_id, need_id, created_by, title, objective, scope, status) VALUES
  ('00000000-0000-4000-f400-0000000000d3', '00000000-0000-4000-f400-00000000000a', '00000000-0000-4000-f400-0000000000a3', '00000000-0000-4000-f400-000000000002', 'Desafío de a3', 'Objetivo', 'Alcance', 'submitted'),
  ('00000000-0000-4000-f400-0000000000d5', '00000000-0000-4000-f400-00000000000a', '00000000-0000-4000-f400-0000000000a5', '00000000-0000-4000-f400-000000000002', 'Desafío de a5', 'Objetivo', 'Alcance', 'submitted');

CREATE FUNCTION pg_temp.caso(etiqueta text, sentencia text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE n bigint; r text;
BEGIN
  EXECUTE sentencia;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN etiqueta || ' → ACEPTA (' || n || ')';
EXCEPTION WHEN OTHERS THEN
  GET STACKED DIAGNOSTICS r = CONSTRAINT_NAME;
  RETURN etiqueta || ' → RECHAZA (' || SQLSTATE || COALESCE(' ' || NULLIF(r, ''), '') || ': ' || left(SQLERRM, 70) || ')';
END $$;
CREATE FUNCTION pg_temp.contexto(quien text, organizacion text, alcance text,
                                 identidad text DEFAULT '00000000-0000-4000-f400-000000000002')
RETURNS text LANGUAGE sql AS $$
  SELECT '-- ' || quien || ' · rol ' || current_user
      || ' · inquilino …' || COALESCE(NULLIF(right(set_config('vt.organization_id', organizacion, true), 1), ''), '(ninguno)')
      || ' · alcance «' || set_config('vt.alcance', alcance, true) || '»'
      || left(set_config('vt.identity_id', identidad, true), 0)
$$;

SET LOCAL ROLE vt_app_runtime;

\echo '== G1 · lo que el API hace sigue igual'
SELECT pg_temp.contexto('dueña A', '00000000-0000-4000-f400-00000000000a', '');
SELECT pg_temp.caso('G1.a alta del origen de un campo de a1', $q$INSERT INTO field_origin (organization_id, subject_type, subject_id, field, origin, decided_by) VALUES ('00000000-0000-4000-f400-00000000000a', 'need', '00000000-0000-4000-f400-0000000000a1', 'title', 'manual', '00000000-0000-4000-f400-000000000002')$q$);
SELECT pg_temp.caso('G1.b reemplazo del API (ON CONFLICT ON CONSTRAINT field_origin_pk DO UPDATE)', $q$INSERT INTO field_origin (organization_id, subject_type, subject_id, field, origin, decided_by) VALUES ('00000000-0000-4000-f400-00000000000a', 'need', '00000000-0000-4000-f400-0000000000a1', 'title', 'ia', '00000000-0000-4000-f400-000000000002') ON CONFLICT ON CONSTRAINT field_origin_pk DO UPDATE SET origin = EXCLUDED.origin, decided_by = EXCLUDED.decided_by, decided_at = now()$q$);
SELECT pg_temp.caso('G1.c origen de un campo de un DESAFÍO (fuera de la clave: need_id nulo)', $q$INSERT INTO field_origin (organization_id, subject_type, subject_id, field, origin) VALUES ('00000000-0000-4000-f400-00000000000a', 'challenge', '00000000-0000-4000-f400-0000000000d3', 'title', 'manual')$q$);
SELECT pg_temp.caso('G1.d lectura del API (origenesDe)', $q$SELECT field, origin FROM field_origin WHERE subject_type = 'need' AND subject_id = '00000000-0000-4000-f400-0000000000a1'$q$);
SELECT pg_temp.caso('G1.e la columna generada vale el id de la necesidad cuando el tipo es need', $q$SELECT 1 FROM field_origin WHERE subject_type = 'need' AND need_id = subject_id AND subject_id = '00000000-0000-4000-f400-0000000000a1'$q$);
SELECT pg_temp.caso('G1.f …y es nula cuando el tipo es challenge', $q$SELECT 1 FROM field_origin WHERE subject_type = 'challenge' AND need_id IS NULL$q$);
SELECT pg_temp.caso('G1.g la exportación de portabilidad (SELECT o.*) trae la columna nueva', $q$SELECT o.need_id FROM (SELECT o.* FROM field_origin o WHERE o.organization_id = '00000000-0000-4000-f400-00000000000a' ORDER BY o.subject_type, o.subject_id, o.field) o$q$);
SELECT pg_temp.caso('G1.h nadie escribe la columna generada', $q$INSERT INTO field_origin (organization_id, subject_type, subject_id, field, origin, need_id) VALUES ('00000000-0000-4000-f400-00000000000a', 'need', '00000000-0000-4000-f400-0000000000a4', 'title', 'manual', '00000000-0000-4000-f400-0000000000a4')$q$);

\echo '== G2 · quién rechaza qué: el disparador de la 0087 va primero; la clave, detrás'
SELECT pg_temp.caso('G2.a alta sobre una necesidad inexistente', $q$INSERT INTO field_origin (organization_id, subject_type, subject_id, field, origin) VALUES ('00000000-0000-4000-f400-00000000000a', 'need', '00000000-0000-4000-f400-00000000dead', 'title', 'manual')$q$);
SELECT pg_temp.caso('G2.b UPDATE del sujeto hacia una necesidad inexistente', $q$UPDATE field_origin SET subject_id = '00000000-0000-4000-f400-00000000dead' WHERE subject_id = '00000000-0000-4000-f400-0000000000a1'$q$);
SELECT pg_temp.contexto('operador E', '00000000-0000-4000-f400-00000000000e', 'admisibilidad', '00000000-0000-4000-f400-000000000012');
SELECT pg_temp.caso('G2.c el operador, con alcance, escribe un origen PROPIO sobre a3, que lee [sigue aceptándose, pendiente de P-32]', $q$INSERT INTO field_origin (organization_id, subject_type, subject_id, field, origin) VALUES ('00000000-0000-4000-f400-00000000000e', 'need', '00000000-0000-4000-f400-0000000000a3', 'title', 'manual')$q$);
SELECT pg_temp.caso('G2.d …y otro sobre a5', $q$INSERT INTO field_origin (organization_id, subject_type, subject_id, field, origin) VALUES ('00000000-0000-4000-f400-00000000000e', 'need', '00000000-0000-4000-f400-0000000000a5', 'title', 'manual')$q$);

\echo '== G3 · borrar la necesidad: lo que cada variante contesta de la pregunta 1'
RESET ROLE; SET LOCAL ROLE vt_migrator;
SELECT pg_temp.contexto('propietario', '00000000-0000-4000-f400-00000000000a', '');
SELECT pg_temp.caso('G3.a el propietario, con el inquilino de A, borra a4 (sin orígenes)', $q$DELETE FROM need WHERE id = '00000000-0000-4000-f400-0000000000a4'$q$);
SELECT pg_temp.caso('G3.b el propietario, con el inquilino de A, borra a1 (con un origen de A)', $q$DELETE FROM need WHERE id = '00000000-0000-4000-f400-0000000000a1'$q$);
RESET ROLE;
SELECT 'G3.c orígenes que siguen nombrando a1 (superusuario): ' || count(*) FROM field_origin WHERE subject_type = 'need' AND subject_id = '00000000-0000-4000-f400-0000000000a1';
SET LOCAL ROLE vt_migrator;
SELECT pg_temp.contexto('propietario', '00000000-0000-4000-f400-00000000000a', '');
SELECT pg_temp.caso('G3.d el propietario, con el inquilino de A, borra los orígenes de A sobre a1 (lo que la variante B exige antes)', $q$DELETE FROM field_origin WHERE subject_type = 'need' AND subject_id = '00000000-0000-4000-f400-0000000000a1'$q$);
SELECT pg_temp.caso('G3.e …y entonces borra a1', $q$DELETE FROM need WHERE id = '00000000-0000-4000-f400-0000000000a1'$q$);
\echo '-- a5 tiene un origen escrito por OTRA organización (el operador, G2.d)'
SELECT pg_temp.caso('G3.f se retira el desafío de a5 para poder borrarla', $q$DELETE FROM challenge WHERE id = '00000000-0000-4000-f400-0000000000d5'$q$);
SELECT pg_temp.caso('G3.g el propietario, con el inquilino de A, borra los orígenes sobre a5 que VE', $q$DELETE FROM field_origin WHERE subject_type = 'need' AND subject_id = '00000000-0000-4000-f400-0000000000a5'$q$);
SELECT pg_temp.caso('G3.h …y borra a5', $q$DELETE FROM need WHERE id = '00000000-0000-4000-f400-0000000000a5'$q$);
RESET ROLE;
SELECT 'G3.i orígenes del OPERADOR que siguen nombrando a5 (superusuario): ' || count(*) FROM field_origin WHERE organization_id = '00000000-0000-4000-f400-00000000000e' AND subject_id = '00000000-0000-4000-f400-0000000000a5';
SELECT 'G3.j ¿sigue existiendo a5? ' || count(*) FROM need WHERE id = '00000000-0000-4000-f400-0000000000a5';

ROLLBACK;
