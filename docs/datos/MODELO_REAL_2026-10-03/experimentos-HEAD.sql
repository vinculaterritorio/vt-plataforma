-- Casos AÑADIDOS para la reconciliación de B-01…B-10 contra HEAD (#306).
--
-- No sustituye a `experimentos.sql`, que es el registro de la auditoría del
-- 03-10 (#298) y no se edita. Aquí va lo que aquel fichero no ejercía y hoy hace
-- falta para decir dónde está cada brecha:
--
--   H0  B-01  quién lee una necesidad ajena desde las migraciones 0081, 0082 y
--             0083, por los dos lados: lo que se abre y lo que no.
--   H1  B-03  `file_asset.need_id` entre organizaciones (RECIBO.md lo dejó NO MEDIDO).
--   H4  B-04  las referencias a una necesidad sin clave foránea que E4 no probó.
--   H5  B-05  qué impone la base sobre `commune_cut` y `territory`.
--   H8  B-08  `organization.ecosystem_id` sin tabla detrás.
--   R1…R3     catálogo, sólo lectura: toda referencia a `need` que no es clave
--             foránea, y los privilegios que dicen si la tabla es append-only.
--
-- Se corre sobre una base DESECHABLE construida desde db/migrations, nunca sobre
-- `vt`, `vt_dev`, `vt_e2e` ni producción. Todo va en una transacción que termina
-- en ROLLBACK: no deja filas.
--
--   docker exec -i vt_postgres psql -U postgres -d vt_reconc_306 -X -f - \
--     < docs/datos/MODELO_REAL_2026-10-03/experimentos-HEAD.sql
--
-- Cómo se lee: «→ ACEPTA» y «→ RECHAZA» son del motor ante una sentencia;
-- «→ N filas» es cuántas filas leyó o tocó (una política de RLS no da error
-- cuando no deja pasar: da cero filas).

\pset pager off
\pset format unaligned
\pset tuples_only on
\set QUIET on
\set ON_ERROR_STOP on
BEGIN;

-- Sembrado como superusuario (la RLS no le aplica). Lo que se mide va después,
-- como `vt_app_runtime`.
INSERT INTO person (id, full_name) VALUES ('00000000-0000-4000-b000-000000000001', 'Persona de prueba 306');
INSERT INTO vt_identity (id, person_id) VALUES ('00000000-0000-4000-b000-000000000002', '00000000-0000-4000-b000-000000000001');
INSERT INTO organization (id, legal_name, kind) VALUES
  ('00000000-0000-4000-b000-00000000000a', 'Empresa A 306',          'empresa'),
  ('00000000-0000-4000-b000-00000000000b', 'Universidad B 306',      'universidad'),
  ('00000000-0000-4000-b000-00000000000c', 'Empresa C 306',          'empresa'),
  ('00000000-0000-4000-b000-00000000000d', 'Organismo público D 306', 'estado'),
  ('00000000-0000-4000-b000-00000000000e', 'Operador E 306',         'operador'),
  ('00000000-0000-4000-b000-00000000000f', 'Universidad F 306',      'universidad');

-- Necesidades de la empresa A, una por estado, más una segunda convertida cuyo
-- desafío SÍ está enviado. Y una convertida de la universidad F, para ver que la
-- 0083 sólo abre lo de una EMPRESA.
INSERT INTO need (id, organization_id, created_by, title, status) VALUES
  ('00000000-0000-4000-b000-0000000000a1', '00000000-0000-4000-b000-00000000000a', '00000000-0000-4000-b000-000000000002', 'A · borrador',                          'draft'),
  ('00000000-0000-4000-b000-0000000000a2', '00000000-0000-4000-b000-00000000000a', '00000000-0000-4000-b000-000000000002', 'A · convertida, desafío en borrador',   'converted'),
  ('00000000-0000-4000-b000-0000000000a3', '00000000-0000-4000-b000-00000000000a', '00000000-0000-4000-b000-000000000002', 'A · convertida, desafío enviado',       'converted'),
  ('00000000-0000-4000-b000-0000000000a4', '00000000-0000-4000-b000-00000000000a', '00000000-0000-4000-b000-000000000002', 'A · estructurada',                      'structured'),
  ('00000000-0000-4000-b000-0000000000a5', '00000000-0000-4000-b000-00000000000a', '00000000-0000-4000-b000-000000000002', 'A · archivada',                         'archived'),
  ('00000000-0000-4000-b000-0000000000f1', '00000000-0000-4000-b000-00000000000f', '00000000-0000-4000-b000-000000000002', 'F · convertida, de una universidad',    'converted');
INSERT INTO challenge (id, organization_id, need_id, created_by, title, status) VALUES
  ('00000000-0000-4000-b000-0000000000c2', '00000000-0000-4000-b000-00000000000a', '00000000-0000-4000-b000-0000000000a2', '00000000-0000-4000-b000-000000000002', 'Desafío de a2, borrador', 'draft'),
  ('00000000-0000-4000-b000-0000000000c3', '00000000-0000-4000-b000-00000000000a', '00000000-0000-4000-b000-0000000000a3', '00000000-0000-4000-b000-000000000002', 'Desafío de a3, enviado',  'submitted');
INSERT INTO file_asset (id, organization_id, need_id, uploaded_by, file_name, mime_type, size_bytes, content) VALUES
  ('00000000-0000-4000-b000-0000000000d1', '00000000-0000-4000-b000-00000000000a', '00000000-0000-4000-b000-0000000000a1', '00000000-0000-4000-b000-000000000002', 'de-a1.txt', 'text/plain', 1, '\x00'),
  ('00000000-0000-4000-b000-0000000000d2', '00000000-0000-4000-b000-00000000000a', '00000000-0000-4000-b000-0000000000a2', '00000000-0000-4000-b000-000000000002', 'de-a2.txt', 'text/plain', 1, '\x00');

SET LOCAL ROLE vt_app_runtime;

CREATE FUNCTION pg_temp.caso(etiqueta text, sentencia text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE sentencia;
  RETURN etiqueta || ' → ACEPTA';
EXCEPTION WHEN OTHERS THEN
  RETURN etiqueta || ' → RECHAZA (' || SQLSTATE || ': ' || left(SQLERRM, 90) || ')';
END $$;

-- Cuántas filas lee o toca la sentencia. Para un SELECT, la sentencia se
-- escribe como `SELECT … FROM …` y cuenta las filas que devuelve.
CREATE FUNCTION pg_temp.filas(etiqueta text, sentencia text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE n bigint;
BEGIN
  EXECUTE sentencia;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN etiqueta || ' → ' || n || ' filas';
EXCEPTION WHEN OTHERS THEN
  RETURN etiqueta || ' → RECHAZA (' || SQLSTATE || ': ' || left(SQLERRM, 90) || ')';
END $$;

-- Fija inquilino, identidad y alcance como lo hace el API (`packages/auth/src/db-context.ts`).
CREATE FUNCTION pg_temp.contexto(organizacion text, alcance text) RETURNS text LANGUAGE sql AS $$
  SELECT 'contexto: organización …' || right(set_config('vt.organization_id', organizacion, true), 1)
      || ', alcance «' || set_config('vt.alcance', alcance, true) || '»'
      || left(set_config('vt.identity_id', '00000000-0000-4000-b000-000000000002', true), 0)
$$;

\echo '== H0 (B-01) quién lee una necesidad ajena, y quién no'

\echo '-- H0.1 universidad B SIN alcance declarado (listados, búsqueda, exportación, indicadores)'
SELECT pg_temp.contexto('00000000-0000-4000-b000-00000000000b', '');
SELECT pg_temp.filas('H0.1 universidad sin alcance lee las necesidades de la empresa A', $q$SELECT 1 FROM need WHERE organization_id = '00000000-0000-4000-b000-00000000000a'$q$);

\echo '-- H0.2 universidad B CON alcance «admisibilidad» (leer una necesidad por id, listar y descargar sus documentos)'
SELECT pg_temp.contexto('00000000-0000-4000-b000-00000000000b', 'admisibilidad');
SELECT pg_temp.filas('H0.2a lee a2 (converted, desafío en borrador)', $q$SELECT 1 FROM need WHERE id = '00000000-0000-4000-b000-0000000000a2'$q$);
SELECT pg_temp.filas('H0.2b lee a3 (converted, desafío enviado)',     $q$SELECT 1 FROM need WHERE id = '00000000-0000-4000-b000-0000000000a3'$q$);
SELECT pg_temp.filas('H0.2c lee a1 (draft)',                          $q$SELECT 1 FROM need WHERE id = '00000000-0000-4000-b000-0000000000a1'$q$);
SELECT pg_temp.filas('H0.2d lee a4 (structured)',                     $q$SELECT 1 FROM need WHERE id = '00000000-0000-4000-b000-0000000000a4'$q$);
SELECT pg_temp.filas('H0.2e lee a5 (archived)',                       $q$SELECT 1 FROM need WHERE id = '00000000-0000-4000-b000-0000000000a5'$q$);
SELECT pg_temp.filas('H0.2f lee f1 (converted, pero de otra UNIVERSIDAD)', $q$SELECT 1 FROM need WHERE id = '00000000-0000-4000-b000-0000000000f1'$q$);
SELECT pg_temp.filas('H0.2g lee el documento de a2 (convertida)',     $q$SELECT 1 FROM file_asset WHERE id = '00000000-0000-4000-b000-0000000000d2'$q$);
SELECT pg_temp.filas('H0.2h lee el documento de a1 (borrador)',       $q$SELECT 1 FROM file_asset WHERE id = '00000000-0000-4000-b000-0000000000d1'$q$);
SELECT pg_temp.filas('H0.2i lee los desafíos de A (borrador o enviado)', $q$SELECT 1 FROM challenge WHERE organization_id = '00000000-0000-4000-b000-00000000000a'$q$);

\echo '-- H0.3 la misma universidad, con el mismo alcance, NO escribe'
SELECT pg_temp.filas('H0.3a UPDATE de a2 (la que sí lee)',   $q$UPDATE need SET title = 'tocada por B' WHERE id = '00000000-0000-4000-b000-0000000000a2'$q$);
SELECT pg_temp.filas('H0.3b UPDATE de status de a2 a draft', $q$UPDATE need SET status = 'draft' WHERE id = '00000000-0000-4000-b000-0000000000a2'$q$);
SELECT pg_temp.filas('H0.3c DELETE de a2',                   $q$DELETE FROM need WHERE id = '00000000-0000-4000-b000-0000000000a2'$q$);
SELECT pg_temp.caso('H0.3d INSERT de una necesidad a nombre de A',
  $q$INSERT INTO need (organization_id, created_by, title) VALUES ('00000000-0000-4000-b000-00000000000a', '00000000-0000-4000-b000-000000000002', 'creada por B en A')$q$);
SELECT pg_temp.caso('H0.3e INSERT en la bitácora de A sobre a2',
  $q$INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type, subject_id)
     VALUES ('00000000-0000-4000-b000-00000000000a', '00000000-0000-4000-b000-000000000002', 'NeedUpdated', 'need', '00000000-0000-4000-b000-0000000000a2')$q$);
SELECT pg_temp.caso('H0.3f INSERT de origen de campo de A sobre a2',
  $q$INSERT INTO field_origin (organization_id, subject_type, subject_id, field, origin)
     VALUES ('00000000-0000-4000-b000-00000000000a', 'need', '00000000-0000-4000-b000-0000000000a2', 'description', 'manual')$q$);
SELECT pg_temp.filas('H0.3g lee la bitácora de A', $q$SELECT 1 FROM audit_event WHERE organization_id = '00000000-0000-4000-b000-00000000000a'$q$);

\echo '-- H0.4 otra EMPRESA (C), con y sin alcance'
SELECT pg_temp.contexto('00000000-0000-4000-b000-00000000000c', 'admisibilidad');
SELECT pg_temp.filas('H0.4a empresa C con alcance lee las necesidades de A', $q$SELECT 1 FROM need WHERE organization_id = '00000000-0000-4000-b000-00000000000a'$q$);
SELECT pg_temp.contexto('00000000-0000-4000-b000-00000000000c', '');
SELECT pg_temp.filas('H0.4b empresa C sin alcance lee las necesidades de A', $q$SELECT 1 FROM need WHERE organization_id = '00000000-0000-4000-b000-00000000000a'$q$);

\echo '-- H0.5 organismo público (kind = estado), con alcance'
SELECT pg_temp.contexto('00000000-0000-4000-b000-00000000000d', 'admisibilidad');
SELECT pg_temp.filas('H0.5 organización kind=estado con alcance lee las necesidades de A', $q$SELECT 1 FROM need WHERE organization_id = '00000000-0000-4000-b000-00000000000a'$q$);

\echo '-- H0.6 operador (kind = operador; hoy, la Secretaría Técnica), con alcance: sólo la de un desafío con envío vigente'
SELECT pg_temp.contexto('00000000-0000-4000-b000-00000000000e', 'admisibilidad');
SELECT pg_temp.filas('H0.6a operador lee a3 (desafío enviado)',              $q$SELECT 1 FROM need WHERE id = '00000000-0000-4000-b000-0000000000a3'$q$);
SELECT pg_temp.filas('H0.6b operador lee a2 (convertida, desafío en borrador)', $q$SELECT 1 FROM need WHERE id = '00000000-0000-4000-b000-0000000000a2'$q$);
SELECT pg_temp.filas('H0.6c operador lee a1 (draft)',                        $q$SELECT 1 FROM need WHERE id = '00000000-0000-4000-b000-0000000000a1'$q$);
SELECT pg_temp.filas('H0.6d operador UPDATE de a3 (la que sí lee)',          $q$UPDATE need SET title = 'tocada por E' WHERE id = '00000000-0000-4000-b000-0000000000a3'$q$);
SELECT pg_temp.contexto('00000000-0000-4000-b000-00000000000e', '');
SELECT pg_temp.filas('H0.6e operador SIN alcance lee las necesidades de A',  $q$SELECT 1 FROM need WHERE organization_id = '00000000-0000-4000-b000-00000000000a'$q$);

\echo '-- H0.7 territorio: sólo restringe cuando las DOS organizaciones declaran region'
SELECT pg_temp.contexto('00000000-0000-4000-b000-00000000000a', '');
SELECT pg_temp.filas('H0.7 (preparación) A declara region = Ñuble', $q$UPDATE organization SET region = 'Ñuble' WHERE id = '00000000-0000-4000-b000-00000000000a'$q$);
SELECT pg_temp.filas('H0.7 (preparación) B declara region = Biobío', $q$UPDATE organization SET region = 'Biobío' WHERE id = '00000000-0000-4000-b000-00000000000b'$q$);
SELECT pg_temp.contexto('00000000-0000-4000-b000-00000000000b', 'admisibilidad');
SELECT pg_temp.filas('H0.7a universidad de OTRA región lee a2', $q$SELECT 1 FROM need WHERE id = '00000000-0000-4000-b000-0000000000a2'$q$);
SELECT pg_temp.filas('H0.7 (preparación) B declara region = « ñuble »', $q$UPDATE organization SET region = ' ñuble ' WHERE id = '00000000-0000-4000-b000-00000000000b'$q$);
SELECT pg_temp.filas('H0.7b universidad de la MISMA región (sin mirar mayúsculas ni espacios) lee a2', $q$SELECT 1 FROM need WHERE id = '00000000-0000-4000-b000-0000000000a2'$q$);

\echo '-- H0.8 control: la dueña sigue leyendo y escribiendo lo suyo'
SELECT pg_temp.contexto('00000000-0000-4000-b000-00000000000a', '');
SELECT pg_temp.filas('H0.8a empresa A lee sus necesidades', $q$SELECT 1 FROM need WHERE organization_id = '00000000-0000-4000-b000-00000000000a'$q$);
SELECT pg_temp.filas('H0.8b a2 conserva su título tras los intentos de B', $q$SELECT 1 FROM need WHERE id = '00000000-0000-4000-b000-0000000000a2' AND title = 'A · convertida, desafío en borrador' AND status = 'converted'$q$);

\echo '== H1 (B-03) documento de B que apunta a una necesidad de A (FK simple, sin tenant)'
SELECT pg_temp.contexto('00000000-0000-4000-b000-00000000000b', '');
SELECT pg_temp.caso('H1a file_asset de B con need_id de A',
  $q$INSERT INTO file_asset (organization_id, need_id, uploaded_by, file_name, mime_type, size_bytes, content)
     VALUES ('00000000-0000-4000-b000-00000000000b', '00000000-0000-4000-b000-0000000000a1', '00000000-0000-4000-b000-000000000002', 'x.txt', 'text/plain', 1, '\x00')$q$);
SELECT pg_temp.caso('H1b challenge de B con need_id de A (repite E1)',
  $q$INSERT INTO challenge (organization_id, need_id, created_by, title)
     VALUES ('00000000-0000-4000-b000-00000000000b', '00000000-0000-4000-b000-0000000000a1', '00000000-0000-4000-b000-000000000002', 'Desafío de B')$q$);

\echo '== H4 (B-04) referencias a una necesidad que no existe, tabla por tabla'
SELECT pg_temp.contexto('00000000-0000-4000-b000-00000000000a', '');
SELECT pg_temp.caso('H4a audit_event con subject_type need e id inexistente (repite E4a)',
  $q$INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type, subject_id)
     VALUES ('00000000-0000-4000-b000-00000000000a', '00000000-0000-4000-b000-000000000002', 'NeedUpdated', 'need', gen_random_uuid())$q$);
SELECT pg_temp.caso('H4b audit_event con un subject_type que no es ninguna tabla',
  $q$INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type, subject_id)
     VALUES ('00000000-0000-4000-b000-00000000000a', '00000000-0000-4000-b000-000000000002', 'NeedUpdated', 'esto_no_es_una_tabla', gen_random_uuid())$q$);
SELECT pg_temp.caso('H4c field_origin sobre una necesidad inexistente (repite E4b)',
  $q$INSERT INTO field_origin (organization_id, subject_type, subject_id, field, origin)
     VALUES ('00000000-0000-4000-b000-00000000000a', 'need', gen_random_uuid(), 'description', 'manual')$q$);
SELECT pg_temp.caso('H4d field_origin con un subject_type fuera del CHECK',
  $q$INSERT INTO field_origin (organization_id, subject_type, subject_id, field, origin)
     VALUES ('00000000-0000-4000-b000-00000000000a', 'project', gen_random_uuid(), 'description', 'manual')$q$);
SELECT pg_temp.caso('H4e ai_interaction sobre una necesidad inexistente',
  $q$INSERT INTO ai_interaction (organization_id, requested_by, purpose, subject_type, subject_id, provider, model, outcome)
     VALUES ('00000000-0000-4000-b000-00000000000a', '00000000-0000-4000-b000-000000000002', 'AI-01', 'need', gen_random_uuid(), 'p', 'm', 'ok')$q$);
SELECT pg_temp.caso('H4f ai_interaction con un subject_type que no es ninguna tabla',
  $q$INSERT INTO ai_interaction (organization_id, requested_by, purpose, subject_type, subject_id, provider, model, outcome)
     VALUES ('00000000-0000-4000-b000-00000000000a', '00000000-0000-4000-b000-000000000002', 'AI-01', 'esto_no_es_una_tabla', gen_random_uuid(), 'p', 'm', 'ok')$q$);
SELECT pg_temp.caso('H4g meeting sobre una necesidad inexistente',
  $q$INSERT INTO meeting (organization_id, title, held_at, modality, subject_type, subject_id, created_by)
     VALUES ('00000000-0000-4000-b000-00000000000a', 'Reunión 306', now(), 'remota', 'need', gen_random_uuid(), '00000000-0000-4000-b000-000000000002')$q$);
SELECT pg_temp.caso('H4h knowledge_asset con procedencia need e id inexistente',
  $q$INSERT INTO knowledge_asset (organization_id, kind, title, source_type, source_id, created_by)
     VALUES ('00000000-0000-4000-b000-00000000000a', 'informe', 'Activo 306', 'need', gen_random_uuid(), '00000000-0000-4000-b000-000000000002')$q$);
SELECT pg_temp.caso('H4i file_asset con need_id inexistente (contraste: aquí SÍ hay clave foránea)',
  $q$INSERT INTO file_asset (organization_id, need_id, uploaded_by, file_name, mime_type, size_bytes, content)
     VALUES ('00000000-0000-4000-b000-00000000000a', gen_random_uuid(), '00000000-0000-4000-b000-000000000002', 'x.txt', 'text/plain', 1, '\x00')$q$);
SELECT pg_temp.caso('H4j file_asset con subject_type need (el CHECK del tipo no lo admite: la necesidad va por need_id)',
  $q$INSERT INTO file_asset (organization_id, subject_type, subject_id, uploaded_by, file_name, mime_type, size_bytes, content)
     VALUES ('00000000-0000-4000-b000-00000000000a', 'need', '00000000-0000-4000-b000-0000000000a1', '00000000-0000-4000-b000-000000000002', 'x.txt', 'text/plain', 1, '\x00')$q$);

\echo '== H5 (B-05) qué impone la base sobre commune_cut y territory'
SELECT pg_temp.caso('H5a commune_cut con un código que no está en el catálogo',
  $q$UPDATE need SET commune_cut = '99999' WHERE id = '00000000-0000-4000-b000-0000000000a1'$q$);
SELECT pg_temp.caso('H5b commune_cut de una comuna y territory con otro nombre (repite E6)',
  $q$UPDATE need SET commune_cut = (SELECT cut FROM comuna ORDER BY cut LIMIT 1), territory = 'Texto que no es esa comuna'
      WHERE id = '00000000-0000-4000-b000-0000000000a1'$q$);
SELECT pg_temp.caso('H5c territory con texto libre y commune_cut nulo',
  $q$UPDATE need SET commune_cut = NULL, territory = 'Cualquier texto' WHERE id = '00000000-0000-4000-b000-0000000000a1'$q$);
SELECT pg_temp.caso('H5d commune_cut con código válido y territory nulo',
  $q$UPDATE need SET commune_cut = (SELECT cut FROM comuna ORDER BY cut LIMIT 1), territory = NULL WHERE id = '00000000-0000-4000-b000-0000000000a1'$q$);

\echo '== H8 (B-08) ecosistema: un valor sin entidad'
SELECT 'H8a existe una tabla «ecosystem» → ' || coalesce(to_regclass('public.ecosystem')::text, 'no');
SELECT pg_temp.caso('H8b organization.ecosystem_id con un uuid que no nombra nada',
  $q$UPDATE organization SET ecosystem_id = gen_random_uuid() WHERE id = '00000000-0000-4000-b000-00000000000a'$q$);
SELECT pg_temp.caso('H8c need.visibility = ecosystem por UPDATE directo',
  $q$UPDATE need SET visibility = 'ecosystem' WHERE id = '00000000-0000-4000-b000-0000000000a1'$q$);
SELECT pg_temp.contexto('00000000-0000-4000-b000-00000000000c', 'admisibilidad');
SELECT pg_temp.filas('H8d otra empresa lee la necesidad de A con visibility = ecosystem', $q$SELECT 1 FROM need WHERE id = '00000000-0000-4000-b000-0000000000a1'$q$);
SELECT pg_temp.contexto('00000000-0000-4000-b000-00000000000b', 'admisibilidad');
SELECT pg_temp.filas('H8e la universidad lee la necesidad draft de A con visibility = ecosystem', $q$SELECT 1 FROM need WHERE id = '00000000-0000-4000-b000-0000000000a1'$q$);

RESET ROLE;

-- ---------------------------------------------------------------------------
-- Catálogo, sólo lectura. Insumo del diseño de #335.
-- ---------------------------------------------------------------------------
\pset tuples_only off

\echo '== R1 claves foráneas que llegan a need: ¿llevan el tenant?'
SELECT k.conrelid::regclass AS tabla, k.conname, pg_get_constraintdef(k.oid) AS definicion,
       CASE WHEN cardinality(k.conkey) > 1 THEN 'compuesta' ELSE 'simple' END AS forma
  FROM pg_constraint k WHERE k.contype = 'f' AND k.confrelid = 'public.need'::regclass ORDER BY 1;

\echo '== R2 pares (tipo, id) sin clave foránea: ¿el tipo admite «need»?'
-- Más ancho que Q10: incluye los prefijos source_ y scope_, que Q10 no miraba.
SELECT c.relname AS tabla, t.attname AS col_tipo, i.attname AS col_id,
       CASE WHEN i.attnotnull THEN 'NOT NULL' ELSE 'nulable' END AS id_nulable,
       CASE
         WHEN chk.def IS NULL THEN 'sin CHECK: cualquier texto'
         WHEN chk.def ~ '''need''' THEN 'CHECK que admite need'
         ELSE 'CHECK que NO admite need'
       END AS admite_need,
       coalesce(chk.def, '—') AS check_del_tipo
  FROM pg_class c
  JOIN pg_attribute t ON t.attrelid = c.oid AND t.attnum > 0 AND NOT t.attisdropped
                     AND t.attname ~ '^(subject|entity|target|owner|object|source|scope|resource)_type$'
  JOIN pg_attribute i ON i.attrelid = c.oid AND i.attnum > 0 AND NOT i.attisdropped
                     AND i.attname = regexp_replace(t.attname, '_type$', '_id') AND i.atttypid = 'uuid'::regtype
  LEFT JOIN LATERAL (
    SELECT string_agg(pg_get_constraintdef(k.oid), ' | ') AS def
      FROM pg_constraint k
     WHERE k.conrelid = c.oid AND k.contype = 'c'
       AND pg_get_constraintdef(k.oid) ~ (t.attname || ' = ')
  ) chk ON true
 WHERE c.relkind = 'r' AND c.relnamespace = 'public'::regnamespace
   AND NOT EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conrelid = c.oid AND k.contype = 'f' AND i.attnum = ANY (k.conkey))
 ORDER BY 5, 1;

\echo '== R3 ¿append-only? privilegios de vt_app_runtime sobre las tablas que nombran una necesidad'
SELECT c.relname AS tabla,
       (SELECT string_agg(p, ', ' ORDER BY p) FROM unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE']) p
         WHERE has_table_privilege('vt_app_runtime', c.oid, p)) AS de_tabla,
       coalesce((SELECT string_agg(a.attname, ', ' ORDER BY a.attnum) FROM pg_attribute a
                  WHERE a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
                    AND NOT has_table_privilege('vt_app_runtime', c.oid, 'UPDATE')
                    AND has_column_privilege('vt_app_runtime', c.oid, a.attnum, 'UPDATE')), '—') AS update_solo_por_columna,
       (SELECT count(*) FROM pg_trigger g WHERE g.tgrelid = c.oid AND NOT g.tgisinternal) AS triggers,
       (SELECT count(*) FROM pg_policies p WHERE p.schemaname = 'public' AND p.tablename = c.relname) AS politicas
  FROM pg_class c
 WHERE c.relnamespace = 'public'::regnamespace
   AND c.relname IN ('need', 'challenge', 'ai_suggestion', 'file_asset', 'audit_event', 'ai_interaction', 'field_origin',
                     'meeting', 'meeting_participant', 'meeting_agreement', 'meeting_minutes', 'knowledge_asset')
 ORDER BY 1;

\echo '== R4 columnas jsonb (un id de necesidad dentro de un documento no lo ve el catálogo)'
SELECT c.relname AS tabla, a.attname AS columna
  FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid
 WHERE c.relkind = 'r' AND c.relnamespace = 'public'::regnamespace AND a.attnum > 0 AND NOT a.attisdropped
   AND a.atttypid IN ('jsonb'::regtype, 'json'::regtype)
 ORDER BY 1, 2;

ROLLBACK;

\echo '== Z control: tras el ROLLBACK no queda nada de lo sembrado'
SELECT (SELECT count(*) FROM need) AS need, (SELECT count(*) FROM organization) AS organization,
       (SELECT count(*) FROM challenge) AS challenge, (SELECT count(*) FROM audit_event) AS audit_event,
       (SELECT count(*) FROM file_asset) AS file_asset;
