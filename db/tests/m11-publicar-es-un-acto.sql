-- =============================================================================
-- M11 — El repositorio de conocimiento, atacado por los dos lados.
--
-- El P0 del módulo es VT-M11-RF-003: **no publicar automáticamente al cerrar
-- proyecto**. Lo que protege es concreto: los entregables de un proyecto suelen
-- llevar dentro información de la empresa, y publicarlos por el hecho de que el
-- proyecto terminó la filtra sin que nadie lo haya decidido.
--
-- Aquí se comprueba de dos maneras distintas, porque una sola no basta:
--
--   (a) Estructural: publicar EQUIVALE a que haya una persona, una hora y una
--       razón escrita. Un proceso automático tendría que inventar las tres.
--   (b) Estructural también, y más directa: no hay ningún disparador sobre
--       `project`. Cerrar un proyecto no puede propagar nada porque no hay por
--       dónde. Eso se mide contra `pg_trigger`, no se afirma.
--
-- Y la procedencia (RF-008) no se puede reescribir: el permiso de UPDATE es por
-- columna y `source_type`/`source_id` no están en la lista.
-- =============================================================================
-- Para el juez de la puerta (#361): los casos que esta suite da hoy, como mínimo.
-- juez: al menos 11 PASA
\set ON_ERROR_STOP off
\set UNACH '00000000-0000-4000-8000-000000000001'
\set AGRI  '00000000-0000-4000-8000-000000000004'
\set IDENT '00000000-0000-4000-8000-000000000031'
\set A1    'e0000000-0000-4000-8000-000000000001'
\set A2    'e0000000-0000-4000-8000-000000000002'

BEGIN;
SET LOCAL ROLE vt_app_runtime;
SELECT set_config('vt.organization_id', :'UNACH', true);

\echo '=== (0) EL LADO QUE DEBE PASAR: crear un borrador con procedencia ==='
INSERT INTO knowledge_asset (id, organization_id, kind, title, summary,
                             source_type, source_id, topics, created_by)
VALUES (:'A1', :'UNACH', 'informe', 'Cadena de frio en packing de arandanos',
        'Lo aprendido en el proyecto con la agricola.',
        'externo', '00000000-0000-4000-8000-0000000000ff',
        ARRAY['frio','packing'], :'IDENT');
SELECT title, status, visibility FROM knowledge_asset WHERE id = :'A1';

\echo ''
\echo '=== (1) DEBE FALLAR: publicar sin persona, hora ni razon ==='
SAVEPOINT s1;
UPDATE knowledge_asset SET status = 'publicado' WHERE id = :'A1';
\echo '     ^ publicar es un acto de alguien, no un cambio de columna'
ROLLBACK TO s1;

\echo ''
\echo '=== (2) DEBE FALLAR: publicar con una razon de tramite ==='
SAVEPOINT s2;
UPDATE knowledge_asset
   SET status = 'publicado', published_at = now(), published_by = :'IDENT',
       publication_rationale = 'ok'
 WHERE id = :'A1';
\echo '     ^ «ok» no es una razon; el minimo son 20 caracteres'
ROLLBACK TO s2;

\echo ''
\echo '=== (3) EL LADO QUE DEBE PASAR: publicar con las tres cosas ==='
UPDATE knowledge_asset
   SET status = 'publicado', visibility = 'ecosistema', published_at = now(),
       published_by = :'IDENT',
       publication_rationale = 'La agricola autorizo por correo el 02-09-2026; sin datos de clientes.'
 WHERE id = :'A1';
SELECT status, visibility, published_by IS NOT NULL AS con_persona FROM knowledge_asset WHERE id = :'A1';

\echo ''
\echo '=== (4) DEBE FALLAR: reescribir la procedencia ==='
SAVEPOINT s4;
UPDATE knowledge_asset SET source_id = '00000000-0000-4000-8000-0000000000aa' WHERE id = :'A1';
\echo '     ^ permiso denegado: el UPDATE es por columna y esta no esta (RF-008)'
ROLLBACK TO s4;

\echo ''
\echo '=== (5) EL LADO QUE DEBE PASAR: corregir el titulo si se puede ==='
SAVEPOINT s5;
UPDATE knowledge_asset SET title = 'Cadena de frio en packing' WHERE id = :'A1';
SELECT title FROM knowledge_asset WHERE id = :'A1';
ROLLBACK TO s5;

\echo ''
\echo '=== (6) DEBE FALLAR: devolver a borrador algo ya publicado ==='
SAVEPOINT s6;
UPDATE knowledge_asset SET status = 'borrador' WHERE id = :'A1';
\echo '     ^ lo que se publico se retira, no se finge que nunca salio'
ROLLBACK TO s6;

\echo ''
\echo '=== (7) EL LADO QUE DEBE PASAR: retirar con motivo, sin borrar el historial ==='
SAVEPOINT s7;
UPDATE knowledge_asset
   SET status = 'retirado', retired_at = now(),
       retired_reason = 'La agricola pidio retirarlo mientras revisa el anexo 3.'
 WHERE id = :'A1';
SELECT status, published_at IS NOT NULL AS conserva_publicacion FROM knowledge_asset WHERE id = :'A1';
ROLLBACK TO s7;

\echo ''
\echo '=== (8) EL P0: no hay disparador sobre project que pueda publicar nada ==='
SELECT count(*) AS disparadores_en_project
  FROM pg_trigger
 WHERE tgrelid = 'project'::regclass AND NOT tgisinternal;
\echo '     ^ tiene que ser 0: cerrar un proyecto no propaga nada (RF-003)'

\echo ''
\echo '=== (9) EL LADO QUE DEBE PASAR: un aprendizaje se registra ==='
INSERT INTO knowledge_lesson (asset_id, statement, recorded_by)
VALUES (:'A1', 'Medir la temperatura al recibir, no al despachar, cambia el resultado.', :'IDENT');
SELECT count(*) AS aprendizajes FROM knowledge_lesson WHERE asset_id = :'A1';

\echo ''
\echo '=== (10) DEBE FALLAR: corregir un aprendizaje ya registrado ==='
SAVEPOINT s10;
UPDATE knowledge_lesson SET statement = 'otra cosa' WHERE asset_id = :'A1';
\echo '     ^ sin permiso de UPDATE: se anade uno nuevo, no se reescribe'
ROLLBACK TO s10;

\echo ''
\echo '=== (11) La otra organizacion: ve lo publicado en ecosistema ==='
SELECT set_config('vt.organization_id', :'AGRI', true);
SELECT count(*) AS ve_el_publicado FROM knowledge_asset WHERE id = :'A1';
\echo '     ^ 1: esta publicado y es de ecosistema'

\echo ''
\echo '=== (12) DEBE FALLAR EN SILENCIO: la otra no puede retirar lo ajeno ==='
UPDATE knowledge_asset SET status = 'retirado', retired_at = now(),
       retired_reason = 'Porque si, y con motivo suficientemente largo.' WHERE id = :'A1';
\echo '     ^ UPDATE 0: la politica de lectura no trae WITH CHECK'

\echo ''
\echo '=== (13) La otra organizacion NO ve un borrador ajeno ==='
SELECT set_config('vt.organization_id', :'UNACH', true);
INSERT INTO knowledge_asset (id, organization_id, kind, title, created_by)
VALUES (:'A2', :'UNACH', 'leccion', 'Notas internas sin revisar', :'IDENT');
SELECT set_config('vt.organization_id', :'AGRI', true);
SELECT count(*) AS ve_el_borrador FROM knowledge_asset WHERE id = :'A2';
\echo '     ^ 0: un borrador es de su organizacion y de nadie mas'

ROLLBACK;
