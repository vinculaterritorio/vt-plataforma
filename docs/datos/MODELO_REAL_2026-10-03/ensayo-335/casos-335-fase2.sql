-- Casos de motor del ensayo de la segunda barrera de la necesidad (#335, fase 2).
--
-- Qué mide: lo que el motor acepta y rechaza, por los dos lados, para cada uno
-- de los cinco pasos del diseño (`DISENO_335_SEGUNDA_BARRERA.md`, §4 y §7):
--   F1  clave compuesta de `challenge` y `need_id` inmutable
--   F2  un desafío vivo por necesidad (índice único parcial)
--   F3  clave compuesta de `file_asset`
--   F4  las cinco referencias por tipo + id, con los TRES casos del alcance
--   F5  privilegios de `need` por columna
--
-- Contra qué base: una DESECHABLE construida desde db/migrations, sin semillas.
-- Nunca `vt`, `vt_dev`, `vt_e2e`, `vt_ci*` ni producción. Se corre DOS veces y se
-- comparan las salidas: sobre la base tal cual (el «antes») y sobre una copia
-- con los borradores de `ensayo-335/ddl/` aplicados (el «después»).
-- Las bases se hacen con construir.sh y aplicar.sh, de esta carpeta (ver lib.sh).
--
--   docker exec -i vt_postgres psql -U postgres -d vt_335_<algo> -X -f - \
--     < docs/datos/MODELO_REAL_2026-10-03/ensayo-335/casos-335-fase2.sql
--
-- Va como superusuario porque siembra saltándose la RLS; lo que se mide corre
-- después como `vt_app_runtime` (o como `vt_migrator` donde el caso lo dice),
-- con el inquilino, la identidad y el alcance fijados como lo hace el API
-- (`packages/auth/src/db-context.ts`). Todo va en una transacción que termina en
-- ROLLBACK: no deja filas.
--
-- Cómo se lee: «→ ACEPTA (n)» y «→ RECHAZA (código restricción: mensaje)» son
-- del motor ante una sentencia; n es cuántas filas leyó o tocó (una política de
-- RLS no da error cuando no deja pasar: da cero filas).

\pset pager off
\pset format unaligned
\pset tuples_only on
\set QUIET on
\set ON_ERROR_STOP on
BEGIN;

-- ─── Siembra (superusuario) ────────────────────────────────────────────────
-- Personas: «uno» crea; «dos» revisa (nadie firma su propia admisibilidad).
INSERT INTO person (id, full_name) VALUES
  ('00000000-0000-4000-f200-000000000001', 'Ensayo 335 uno'),
  ('00000000-0000-4000-f200-000000000011', 'Ensayo 335 dos');
INSERT INTO vt_identity (id, person_id) VALUES
  ('00000000-0000-4000-f200-000000000002', '00000000-0000-4000-f200-000000000001'),
  ('00000000-0000-4000-f200-000000000012', '00000000-0000-4000-f200-000000000011');
INSERT INTO organization (id, legal_name, kind) VALUES
  ('00000000-0000-4000-f200-00000000000a', 'Empresa A 335',     'empresa'),
  ('00000000-0000-4000-f200-00000000000b', 'Universidad B 335', 'universidad'),
  ('00000000-0000-4000-f200-00000000000c', 'Empresa C 335',     'empresa'),
  ('00000000-0000-4000-f200-00000000000e', 'Operador E 335',    'operador');
-- Necesidades de A: a1 y a2 borradores; a3 convertida con desafío ENVIADO;
-- a5 convertida con desafío en BORRADOR; a6 borrador para la conversión;
-- a7 para el índice; a8 convertida sin desafío (el motor lo acepta: B-02); a9 con historia, para borrarla; ab y ac para F5. c1 es de la empresa C.
INSERT INTO need (id, organization_id, created_by, title, status) VALUES
  ('00000000-0000-4000-f200-0000000000a1', '00000000-0000-4000-f200-00000000000a', '00000000-0000-4000-f200-000000000002', 'A · borrador',                        'draft'),
  ('00000000-0000-4000-f200-0000000000a2', '00000000-0000-4000-f200-00000000000a', '00000000-0000-4000-f200-000000000002', 'A · otro borrador',                   'draft'),
  ('00000000-0000-4000-f200-0000000000a3', '00000000-0000-4000-f200-00000000000a', '00000000-0000-4000-f200-000000000002', 'A · convertida, desafío enviado',     'converted'),
  ('00000000-0000-4000-f200-0000000000a5', '00000000-0000-4000-f200-00000000000a', '00000000-0000-4000-f200-000000000002', 'A · convertida, desafío en borrador', 'converted'),
  ('00000000-0000-4000-f200-0000000000a6', '00000000-0000-4000-f200-00000000000a', '00000000-0000-4000-f200-000000000002', 'A · borrador que se va a convertir', 'draft'),
  ('00000000-0000-4000-f200-0000000000a7', '00000000-0000-4000-f200-00000000000a', '00000000-0000-4000-f200-000000000002', 'A · para el índice',                  'converted'),
  ('00000000-0000-4000-f200-0000000000a8', '00000000-0000-4000-f200-00000000000a', '00000000-0000-4000-f200-000000000002', 'A · convertida SIN desafío (B-02)',   'converted'),
  ('00000000-0000-4000-f200-0000000000a9', '00000000-0000-4000-f200-00000000000a', '00000000-0000-4000-f200-000000000002', 'A · con historia, se borrará',       'draft'),
  ('00000000-0000-4000-f200-0000000000ab', '00000000-0000-4000-f200-00000000000a', '00000000-0000-4000-f200-000000000002', 'A · sin hijas, la borra el propietario', 'draft'),
  ('00000000-0000-4000-f200-0000000000ac', '00000000-0000-4000-f200-00000000000a', '00000000-0000-4000-f200-000000000002', 'A · para reescribirle el id',        'draft'),
  ('00000000-0000-4000-f200-0000000000c1', '00000000-0000-4000-f200-00000000000c', '00000000-0000-4000-f200-000000000002', 'C · borrador',                        'draft');
INSERT INTO challenge (id, organization_id, need_id, created_by, title, objective, scope, status) VALUES
  ('00000000-0000-4000-f200-0000000000d3', '00000000-0000-4000-f200-00000000000a', '00000000-0000-4000-f200-0000000000a3', '00000000-0000-4000-f200-000000000002', 'Desafío de a3, enviado',  'Objetivo', 'Alcance', 'submitted'),
  ('00000000-0000-4000-f200-0000000000d5', '00000000-0000-4000-f200-00000000000a', '00000000-0000-4000-f200-0000000000a5', '00000000-0000-4000-f200-000000000002', 'Desafío de a5, borrador', 'Objetivo', 'Alcance', 'draft'),
  ('00000000-0000-4000-f200-0000000000d7', '00000000-0000-4000-f200-00000000000a', '00000000-0000-4000-f200-0000000000a7', '00000000-0000-4000-f200-000000000002', 'Desafío de a7, borrador', 'Objetivo', 'Alcance', 'draft'),
  ('00000000-0000-4000-f200-0000000000dd', '00000000-0000-4000-f200-00000000000a', NULL,                                   '00000000-0000-4000-f200-000000000002', 'Desafío directo',         'Objetivo', 'Alcance', 'draft');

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

-- Fija inquilino, alcance e identidad como el API. Devuelve una línea legible.
CREATE FUNCTION pg_temp.contexto(quien text, organizacion text, alcance text,
                                 identidad text DEFAULT '00000000-0000-4000-f200-000000000002')
RETURNS text LANGUAGE sql AS $$
  SELECT '-- ' || quien || ' · rol ' || current_user
      || ' · inquilino …' || COALESCE(NULLIF(right(set_config('vt.organization_id', organizacion, true), 1), ''), '(ninguno)')
      || ' · alcance «' || set_config('vt.alcance', alcance, true) || '»'
      || left(set_config('vt.identity_id', identidad, true), 0)
$$;

SET LOCAL ROLE vt_app_runtime;

-- ═══════════════════════════════════════════════════════════════════════════
\echo '== F1 · challenge: la clave lleva la organización y need_id es del alta'
SELECT pg_temp.contexto('dueña A', '00000000-0000-4000-f200-00000000000a', '');
SELECT pg_temp.caso('F1.a conversión como el API: SELECT … FOR UPDATE', $q$SELECT * FROM need WHERE id = '00000000-0000-4000-f200-0000000000a6' FOR UPDATE$q$);
SELECT pg_temp.caso('F1.b conversión como el API: INSERT del desafío', $q$INSERT INTO challenge (id, organization_id, need_id, created_by, title, objective, scope) VALUES ('00000000-0000-4000-f200-0000000000d6', '00000000-0000-4000-f200-00000000000a', '00000000-0000-4000-f200-0000000000a6', '00000000-0000-4000-f200-000000000002', 'Desafío de a6', NULL, NULL)$q$);
SELECT pg_temp.caso('F1.c conversión como el API: UPDATE need SET status', $q$UPDATE need SET status = 'converted', updated_at = now() WHERE id = '00000000-0000-4000-f200-0000000000a6'$q$);
SELECT pg_temp.caso('F1.d desafío directo (need_id nulo)', $q$INSERT INTO challenge (organization_id, need_id, created_by, title) VALUES ('00000000-0000-4000-f200-00000000000a', NULL, '00000000-0000-4000-f200-000000000002', 'Directo dos')$q$);
SELECT pg_temp.caso('F1.e desafío con need_id inexistente', $q$INSERT INTO challenge (organization_id, need_id, created_by, title) VALUES ('00000000-0000-4000-f200-00000000000a', '00000000-0000-4000-f200-00000000dead', '00000000-0000-4000-f200-000000000002', 'Huérfano')$q$);
SELECT pg_temp.caso('F1.f editar el desafío sin tocar need_id', $q$UPDATE challenge SET title = 'Directo, retitulado' WHERE id = '00000000-0000-4000-f200-0000000000dd'$q$);
SELECT pg_temp.caso('F1.g UPDATE que escribe need_id con el MISMO valor', $q$UPDATE challenge SET need_id = '00000000-0000-4000-f200-0000000000a5' WHERE id = '00000000-0000-4000-f200-0000000000d5'$q$);
SELECT pg_temp.caso('F1.h reapuntar el desafío ENVIADO d3 (de a3) al borrador a1', $q$UPDATE challenge SET need_id = '00000000-0000-4000-f200-0000000000a1' WHERE id = '00000000-0000-4000-f200-0000000000d3'$q$);
SELECT pg_temp.contexto('operador E', '00000000-0000-4000-f200-00000000000e', 'admisibilidad', '00000000-0000-4000-f200-000000000012');
SELECT pg_temp.caso('F1.i consecuencia: el operador lee el BORRADOR a1', $q$SELECT 1 FROM need WHERE id = '00000000-0000-4000-f200-0000000000a1'$q$);
SELECT pg_temp.contexto('dueña A', '00000000-0000-4000-f200-00000000000a', '');
SELECT pg_temp.caso('F1.j (deshace F1.h si entró) d3 vuelve a a3', $q$UPDATE challenge SET need_id = '00000000-0000-4000-f200-0000000000a3' WHERE id = '00000000-0000-4000-f200-0000000000d3' AND need_id <> '00000000-0000-4000-f200-0000000000a3'$q$);
SELECT pg_temp.caso('F1.k soltar el vínculo de d5 (need_id = NULL)', $q$UPDATE challenge SET need_id = NULL WHERE id = '00000000-0000-4000-f200-0000000000d5'$q$);
SELECT pg_temp.caso('F1.l (deshace F1.k si entró) d5 vuelve a a5', $q$UPDATE challenge SET need_id = '00000000-0000-4000-f200-0000000000a5' WHERE id = '00000000-0000-4000-f200-0000000000d5' AND need_id IS NULL$q$);
SELECT pg_temp.caso('F1.m colgar el desafío directo dd de a2 (de nulo a un valor)', $q$UPDATE challenge SET need_id = '00000000-0000-4000-f200-0000000000a2' WHERE id = '00000000-0000-4000-f200-0000000000dd'$q$);
SELECT pg_temp.caso('F1.n (deshace F1.m si entró) dd vuelve a nulo', $q$UPDATE challenge SET need_id = NULL WHERE id = '00000000-0000-4000-f200-0000000000dd' AND need_id IS NOT NULL$q$);
SELECT pg_temp.contexto('empresa C', '00000000-0000-4000-f200-00000000000c', '');
SELECT pg_temp.caso('F1.o desafío de C con need_id de A, sin alcance', $q$INSERT INTO challenge (organization_id, need_id, created_by, title) VALUES ('00000000-0000-4000-f200-00000000000c', '00000000-0000-4000-f200-0000000000a2', '00000000-0000-4000-f200-000000000002', 'Cruzado')$q$);
SELECT pg_temp.contexto('universidad B', '00000000-0000-4000-f200-00000000000b', 'admisibilidad');
SELECT pg_temp.caso('F1.p la universidad lee a8 (convertida de una empresa, sin desafío)', $q$SELECT 1 FROM need WHERE id = '00000000-0000-4000-f200-0000000000a8'$q$);
SELECT pg_temp.caso('F1.q …y crea un desafío PROPIO sobre a8', $q$INSERT INTO challenge (organization_id, need_id, created_by, title) VALUES ('00000000-0000-4000-f200-00000000000b', '00000000-0000-4000-f200-0000000000a8', '00000000-0000-4000-f200-000000000002', 'Propio sobre ajena')$q$);
SELECT pg_temp.contexto('operador E', '00000000-0000-4000-f200-00000000000e', 'admisibilidad', '00000000-0000-4000-f200-000000000012');
SELECT pg_temp.caso('F1.r el operador lee a3 (desafío enviado)', $q$SELECT 1 FROM need WHERE id = '00000000-0000-4000-f200-0000000000a3'$q$);
SELECT pg_temp.caso('F1.s el operador reapunta d3 al decidir', $q$UPDATE challenge SET need_id = '00000000-0000-4000-f200-0000000000a1' WHERE id = '00000000-0000-4000-f200-0000000000d3'$q$);
RESET ROLE; SET LOCAL ROLE vt_migrator;
SELECT pg_temp.contexto('propietario', '00000000-0000-4000-f200-00000000000a', '');
SELECT pg_temp.caso('F1.t el PROPIETARIO, con inquilino, reapunta d5 a a1', $q$UPDATE challenge SET need_id = '00000000-0000-4000-f200-0000000000a1' WHERE id = '00000000-0000-4000-f200-0000000000d5'$q$);
SELECT pg_temp.caso('F1.u (deshace F1.t si entró) d5 vuelve a a5', $q$UPDATE challenge SET need_id = '00000000-0000-4000-f200-0000000000a5' WHERE id = '00000000-0000-4000-f200-0000000000d5' AND need_id <> '00000000-0000-4000-f200-0000000000a5'$q$);
RESET ROLE; SET LOCAL ROLE vt_app_runtime;

-- ═══════════════════════════════════════════════════════════════════════════
\echo '== F2 · un desafío vivo por necesidad (forma provisional: pregunta 4 de §8)'
SELECT pg_temp.contexto('dueña A', '00000000-0000-4000-f200-00000000000a', '');
SELECT pg_temp.caso('F2.a segundo desafío VIVO sobre a7', $q$INSERT INTO challenge (id, organization_id, need_id, created_by, title) VALUES ('00000000-0000-4000-f200-0000000000e7', '00000000-0000-4000-f200-00000000000a', '00000000-0000-4000-f200-0000000000a7', '00000000-0000-4000-f200-000000000002', 'Segundo vivo')$q$);
SELECT pg_temp.caso('F2.b (limpia F2.a si entró)', $q$DELETE FROM challenge WHERE id = '00000000-0000-4000-f200-0000000000e7'$q$);
SELECT pg_temp.caso('F2.c se CIERRA el desafío d7 (abandono del borrador)', $q$UPDATE challenge SET status = 'closed', closed_at = now(), closed_by = '00000000-0000-4000-f200-000000000002', closure_reason = 'Se abandona el borrador', updated_at = now() WHERE id = '00000000-0000-4000-f200-0000000000d7'$q$);
SELECT pg_temp.caso('F2.d con d7 cerrado, desafío NUEVO sobre a7 [provisional: se acepta]', $q$INSERT INTO challenge (id, organization_id, need_id, created_by, title) VALUES ('00000000-0000-4000-f200-0000000000f7', '00000000-0000-4000-f200-00000000000a', '00000000-0000-4000-f200-0000000000a7', '00000000-0000-4000-f200-000000000002', 'Nuevo tras el cierre')$q$);
SELECT pg_temp.caso('F2.e …y con ése vivo, un tercero sobre a7', $q$INSERT INTO challenge (organization_id, need_id, created_by, title) VALUES ('00000000-0000-4000-f200-00000000000a', '00000000-0000-4000-f200-0000000000a7', '00000000-0000-4000-f200-000000000002', 'Tercero')$q$);
SELECT pg_temp.caso('F2.f dos desafíos directos más (need_id nulo no compite)', $q$INSERT INTO challenge (organization_id, need_id, created_by, title) VALUES ('00000000-0000-4000-f200-00000000000a', NULL, '00000000-0000-4000-f200-000000000002', 'Directo tres'), ('00000000-0000-4000-f200-00000000000a', NULL, '00000000-0000-4000-f200-000000000002', 'Directo cuatro')$q$);

-- ═══════════════════════════════════════════════════════════════════════════
\echo '== F3 · file_asset: la clave lleva la organización'
SELECT pg_temp.caso('F3.a la dueña sube un documento a su necesidad a1', $q$INSERT INTO file_asset (organization_id, need_id, uploaded_by, file_name, mime_type, size_bytes, content) VALUES ('00000000-0000-4000-f200-00000000000a', '00000000-0000-4000-f200-0000000000a1', '00000000-0000-4000-f200-000000000002', 'a1.txt', 'text/plain', 1, '\x00')$q$);
SELECT pg_temp.caso('F3.b documento de un desafío (need_id nulo)', $q$INSERT INTO file_asset (organization_id, uploaded_by, file_name, mime_type, size_bytes, content, subject_type, subject_id) VALUES ('00000000-0000-4000-f200-00000000000a', '00000000-0000-4000-f200-000000000002', 'd5.txt', 'text/plain', 1, '\x00', 'challenge', '00000000-0000-4000-f200-0000000000d5')$q$);
SELECT pg_temp.caso('F3.c documento con need_id inexistente', $q$INSERT INTO file_asset (organization_id, need_id, uploaded_by, file_name, mime_type, size_bytes, content) VALUES ('00000000-0000-4000-f200-00000000000a', '00000000-0000-4000-f200-00000000dead', '00000000-0000-4000-f200-000000000002', 'x.txt', 'text/plain', 1, '\x00')$q$);
SELECT pg_temp.contexto('empresa C', '00000000-0000-4000-f200-00000000000c', '');
SELECT pg_temp.caso('F3.d documento de C con need_id de A, sin alcance', $q$INSERT INTO file_asset (organization_id, need_id, uploaded_by, file_name, mime_type, size_bytes, content) VALUES ('00000000-0000-4000-f200-00000000000c', '00000000-0000-4000-f200-0000000000a1', '00000000-0000-4000-f200-000000000002', 'x.txt', 'text/plain', 1, '\x00')$q$);
SELECT pg_temp.contexto('universidad B', '00000000-0000-4000-f200-00000000000b', 'admisibilidad');
SELECT pg_temp.caso('F3.e la universidad, que lee a5, le sube un documento PROPIO', $q$INSERT INTO file_asset (organization_id, need_id, uploaded_by, file_name, mime_type, size_bytes, content) VALUES ('00000000-0000-4000-f200-00000000000b', '00000000-0000-4000-f200-0000000000a5', '00000000-0000-4000-f200-000000000002', 'x.txt', 'text/plain', 1, '\x00')$q$);

-- ═══════════════════════════════════════════════════════════════════════════
\echo '== F4 · referencias por tipo + id (audit_event, ai_interaction, field_origin, meeting, knowledge_asset)'
\echo '-- F4.1 válidas: la dueña escribe sobre su necesidad a9'
SELECT pg_temp.contexto('dueña A', '00000000-0000-4000-f200-00000000000a', '');
SELECT pg_temp.caso('F4.1a audit_event', $q$INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type, subject_id) VALUES ('00000000-0000-4000-f200-00000000000a', '00000000-0000-4000-f200-000000000002', 'NeedUpdated', 'need', '00000000-0000-4000-f200-0000000000a9')$q$);
SELECT pg_temp.caso('F4.1b ai_interaction', $q$INSERT INTO ai_interaction (organization_id, requested_by, purpose, subject_type, subject_id, provider, model, outcome) VALUES ('00000000-0000-4000-f200-00000000000a', '00000000-0000-4000-f200-000000000002', 'AI-01', 'need', '00000000-0000-4000-f200-0000000000a9', 'p', 'm', 'ok')$q$);
SELECT pg_temp.caso('F4.1c field_origin (alta)', $q$INSERT INTO field_origin (organization_id, subject_type, subject_id, field, origin) VALUES ('00000000-0000-4000-f200-00000000000a', 'need', '00000000-0000-4000-f200-0000000000a9', 'description', 'manual')$q$);
SELECT pg_temp.caso('F4.1d field_origin (reemplazo del API: ON CONFLICT DO UPDATE)', $q$INSERT INTO field_origin (organization_id, subject_type, subject_id, field, origin, decided_by) VALUES ('00000000-0000-4000-f200-00000000000a', 'need', '00000000-0000-4000-f200-0000000000a9', 'description', 'ia', '00000000-0000-4000-f200-000000000002') ON CONFLICT ON CONSTRAINT field_origin_pk DO UPDATE SET origin = EXCLUDED.origin, decided_by = EXCLUDED.decided_by, decided_at = now()$q$);
SELECT pg_temp.caso('F4.1e meeting', $q$INSERT INTO meeting (id, organization_id, title, held_at, modality, subject_type, subject_id, created_by) VALUES ('00000000-0000-4000-f200-0000000000b1', '00000000-0000-4000-f200-00000000000a', 'Reunión 335', now(), 'remota', 'need', '00000000-0000-4000-f200-0000000000a9', '00000000-0000-4000-f200-000000000002')$q$);
SELECT pg_temp.caso('F4.1f knowledge_asset', $q$INSERT INTO knowledge_asset (organization_id, kind, title, source_type, source_id, created_by) VALUES ('00000000-0000-4000-f200-00000000000a', 'informe', 'Activo 335', 'need', '00000000-0000-4000-f200-0000000000a9', '00000000-0000-4000-f200-000000000002')$q$);

\echo '-- F4.2 fuera del tipo need: no cambian'
SELECT pg_temp.caso('F4.2a audit_event sin sujeto', $q$INSERT INTO audit_event (organization_id, actor_identity, event_type) VALUES ('00000000-0000-4000-f200-00000000000a', '00000000-0000-4000-f200-000000000002', 'ContextSwitched')$q$);
SELECT pg_temp.caso('F4.2b audit_event con sujeto challenge e id inexistente', $q$INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type, subject_id) VALUES ('00000000-0000-4000-f200-00000000000a', '00000000-0000-4000-f200-000000000002', 'ChallengeUpdated', 'challenge', '00000000-0000-4000-f200-00000000dead')$q$);
SELECT pg_temp.caso('F4.2c ai_interaction de tipo need SIN id (nulable por diseño)', $q$INSERT INTO ai_interaction (organization_id, requested_by, purpose, subject_type, subject_id, provider, model, outcome) VALUES ('00000000-0000-4000-f200-00000000000a', '00000000-0000-4000-f200-000000000002', 'AI-01', 'need', NULL, 'p', 'm', 'ok')$q$);
SELECT pg_temp.caso('F4.2d knowledge_asset con procedencia externo', $q$INSERT INTO knowledge_asset (organization_id, kind, title, source_type, source_id, created_by) VALUES ('00000000-0000-4000-f200-00000000000a', 'informe', 'Externo 335', 'externo', gen_random_uuid(), '00000000-0000-4000-f200-000000000002')$q$);
SELECT pg_temp.caso('F4.2e audit_event de tipo need SIN id', $q$INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type, subject_id) VALUES ('00000000-0000-4000-f200-00000000000a', '00000000-0000-4000-f200-000000000002', 'NeedUpdated', 'need', NULL)$q$);

\echo '-- F4.3 huérfanas: la necesidad nombrada no existe'
SELECT pg_temp.caso('F4.3a audit_event', $q$INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type, subject_id) VALUES ('00000000-0000-4000-f200-00000000000a', '00000000-0000-4000-f200-000000000002', 'NeedUpdated', 'need', '00000000-0000-4000-f200-00000000dead')$q$);
SELECT pg_temp.caso('F4.3b ai_interaction', $q$INSERT INTO ai_interaction (organization_id, requested_by, purpose, subject_type, subject_id, provider, model, outcome) VALUES ('00000000-0000-4000-f200-00000000000a', '00000000-0000-4000-f200-000000000002', 'AI-01', 'need', '00000000-0000-4000-f200-00000000dead', 'p', 'm', 'ok')$q$);
SELECT pg_temp.caso('F4.3c field_origin', $q$INSERT INTO field_origin (organization_id, subject_type, subject_id, field, origin) VALUES ('00000000-0000-4000-f200-00000000000a', 'need', '00000000-0000-4000-f200-00000000dead', 'title', 'manual')$q$);
SELECT pg_temp.caso('F4.3d meeting', $q$INSERT INTO meeting (organization_id, title, held_at, modality, subject_type, subject_id, created_by) VALUES ('00000000-0000-4000-f200-00000000000a', 'Reunión huérfana', now(), 'remota', 'need', '00000000-0000-4000-f200-00000000dead', '00000000-0000-4000-f200-000000000002')$q$);
SELECT pg_temp.caso('F4.3e knowledge_asset', $q$INSERT INTO knowledge_asset (organization_id, kind, title, source_type, source_id, created_by) VALUES ('00000000-0000-4000-f200-00000000000a', 'informe', 'Activo huérfano', 'need', '00000000-0000-4000-f200-00000000dead', '00000000-0000-4000-f200-000000000002')$q$);

\echo '-- F4.4 CASO 1 · cruzada SIN alcance: el operador escribe filas PROPIAS sobre a3, de A'
SELECT pg_temp.contexto('operador E', '00000000-0000-4000-f200-00000000000e', '', '00000000-0000-4000-f200-000000000012');
SELECT pg_temp.caso('F4.4a audit_event', $q$INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type, subject_id) VALUES ('00000000-0000-4000-f200-00000000000e', '00000000-0000-4000-f200-000000000012', 'NeedViewed', 'need', '00000000-0000-4000-f200-0000000000a3')$q$);
SELECT pg_temp.caso('F4.4b ai_interaction', $q$INSERT INTO ai_interaction (organization_id, requested_by, purpose, subject_type, subject_id, provider, model, outcome) VALUES ('00000000-0000-4000-f200-00000000000e', '00000000-0000-4000-f200-000000000012', 'AI-01', 'need', '00000000-0000-4000-f200-0000000000a3', 'p', 'm', 'ok')$q$);
SELECT pg_temp.caso('F4.4c field_origin', $q$INSERT INTO field_origin (organization_id, subject_type, subject_id, field, origin) VALUES ('00000000-0000-4000-f200-00000000000e', 'need', '00000000-0000-4000-f200-0000000000a3', 'title', 'manual')$q$);
SELECT pg_temp.caso('F4.4d meeting', $q$INSERT INTO meeting (organization_id, title, held_at, modality, subject_type, subject_id, created_by) VALUES ('00000000-0000-4000-f200-00000000000e', 'Reunión cruzada', now(), 'remota', 'need', '00000000-0000-4000-f200-0000000000a3', '00000000-0000-4000-f200-000000000012')$q$);
SELECT pg_temp.caso('F4.4e knowledge_asset', $q$INSERT INTO knowledge_asset (organization_id, kind, title, source_type, source_id, created_by) VALUES ('00000000-0000-4000-f200-00000000000e', 'informe', 'Activo cruzado', 'need', '00000000-0000-4000-f200-0000000000a3', '00000000-0000-4000-f200-000000000012')$q$);

\echo '-- F4.5 CASO 2 · cruzada CON alcance sobre una necesidad NO legible: a1 es un borrador de A'
SELECT pg_temp.contexto('operador E', '00000000-0000-4000-f200-00000000000e', 'admisibilidad', '00000000-0000-4000-f200-000000000012');
SELECT pg_temp.caso('F4.5· control: el operador NO lee a1', $q$SELECT 1 FROM need WHERE id = '00000000-0000-4000-f200-0000000000a1'$q$);
SELECT pg_temp.caso('F4.5a audit_event', $q$INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type, subject_id) VALUES ('00000000-0000-4000-f200-00000000000e', '00000000-0000-4000-f200-000000000012', 'NeedViewed', 'need', '00000000-0000-4000-f200-0000000000a1')$q$);
SELECT pg_temp.caso('F4.5b ai_interaction', $q$INSERT INTO ai_interaction (organization_id, requested_by, purpose, subject_type, subject_id, provider, model, outcome) VALUES ('00000000-0000-4000-f200-00000000000e', '00000000-0000-4000-f200-000000000012', 'AI-01', 'need', '00000000-0000-4000-f200-0000000000a1', 'p', 'm', 'ok')$q$);
SELECT pg_temp.caso('F4.5c field_origin', $q$INSERT INTO field_origin (organization_id, subject_type, subject_id, field, origin) VALUES ('00000000-0000-4000-f200-00000000000e', 'need', '00000000-0000-4000-f200-0000000000a1', 'title', 'manual')$q$);
SELECT pg_temp.caso('F4.5d meeting', $q$INSERT INTO meeting (organization_id, title, held_at, modality, subject_type, subject_id, created_by) VALUES ('00000000-0000-4000-f200-00000000000e', 'Reunión cruzada', now(), 'remota', 'need', '00000000-0000-4000-f200-0000000000a1', '00000000-0000-4000-f200-000000000012')$q$);
SELECT pg_temp.caso('F4.5e knowledge_asset', $q$INSERT INTO knowledge_asset (organization_id, kind, title, source_type, source_id, created_by) VALUES ('00000000-0000-4000-f200-00000000000e', 'informe', 'Activo cruzado', 'need', '00000000-0000-4000-f200-0000000000a1', '00000000-0000-4000-f200-000000000012')$q$);

\echo '-- F4.6 CASO 3 · cruzada CON alcance sobre una necesidad LEGIBLE: a3, con desafío enviado'
\echo '--      SIGUE ACEPTÁNDOSE, PENDIENTE DE P-32 (pregunta 8 de §8)'
SELECT pg_temp.caso('F4.6· control: el operador SÍ lee a3', $q$SELECT 1 FROM need WHERE id = '00000000-0000-4000-f200-0000000000a3'$q$);
SELECT pg_temp.caso('F4.6a audit_event [sigue aceptándose, pendiente de P-32]', $q$INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type, subject_id) VALUES ('00000000-0000-4000-f200-00000000000e', '00000000-0000-4000-f200-000000000012', 'NeedViewed', 'need', '00000000-0000-4000-f200-0000000000a3')$q$);
SELECT pg_temp.caso('F4.6b ai_interaction [sigue aceptándose, pendiente de P-32]', $q$INSERT INTO ai_interaction (organization_id, requested_by, purpose, subject_type, subject_id, provider, model, outcome) VALUES ('00000000-0000-4000-f200-00000000000e', '00000000-0000-4000-f200-000000000012', 'AI-01', 'need', '00000000-0000-4000-f200-0000000000a3', 'p', 'm', 'ok')$q$);
SELECT pg_temp.caso('F4.6c field_origin [sigue aceptándose, pendiente de P-32]', $q$INSERT INTO field_origin (organization_id, subject_type, subject_id, field, origin) VALUES ('00000000-0000-4000-f200-00000000000e', 'need', '00000000-0000-4000-f200-0000000000a3', 'description', 'manual')$q$);
SELECT pg_temp.caso('F4.6d meeting [sigue aceptándose, pendiente de P-32]', $q$INSERT INTO meeting (id, organization_id, title, held_at, modality, subject_type, subject_id, created_by) VALUES ('00000000-0000-4000-f200-0000000000b6', '00000000-0000-4000-f200-00000000000e', 'Reunión de revisión', now(), 'remota', 'need', '00000000-0000-4000-f200-0000000000a3', '00000000-0000-4000-f200-000000000012')$q$);
SELECT pg_temp.caso('F4.6e knowledge_asset [sigue aceptándose, pendiente de P-32]', $q$INSERT INTO knowledge_asset (organization_id, kind, title, source_type, source_id, created_by) VALUES ('00000000-0000-4000-f200-00000000000e', 'informe', 'Activo de revisión', 'need', '00000000-0000-4000-f200-0000000000a3', '00000000-0000-4000-f200-000000000012')$q$);
SELECT pg_temp.caso('F4.6f lo que NO se abre: fila a nombre de la DUEÑA escrita por el operador', $q$INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type, subject_id) VALUES ('00000000-0000-4000-f200-00000000000a', '00000000-0000-4000-f200-000000000012', 'NeedUpdated', 'need', '00000000-0000-4000-f200-0000000000a3')$q$);
SELECT pg_temp.contexto('universidad B', '00000000-0000-4000-f200-00000000000b', 'admisibilidad');
SELECT pg_temp.caso('F4.6g la universidad, sobre la convertida a5 que lee [sigue aceptándose, pendiente de P-32]', $q$INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type, subject_id) VALUES ('00000000-0000-4000-f200-00000000000b', '00000000-0000-4000-f200-000000000002', 'NeedViewed', 'need', '00000000-0000-4000-f200-0000000000a5')$q$);
SELECT pg_temp.caso('F4.6h la universidad, sobre el borrador a1 que NO lee', $q$INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type, subject_id) VALUES ('00000000-0000-4000-f200-00000000000b', '00000000-0000-4000-f200-000000000002', 'NeedViewed', 'need', '00000000-0000-4000-f200-0000000000a1')$q$);

\echo '-- F4.7 cambiar el sujeto por UPDATE'
SELECT pg_temp.contexto('dueña A', '00000000-0000-4000-f200-00000000000a', '');
SELECT pg_temp.caso('F4.7a field_origin: subject_id hacia una necesidad inexistente', $q$UPDATE field_origin SET subject_id = '00000000-0000-4000-f200-000000000bad' WHERE subject_id = '00000000-0000-4000-f200-0000000000a9'$q$);
SELECT pg_temp.caso('F4.7b (deshace F4.7a si entró)', $q$UPDATE field_origin SET subject_id = '00000000-0000-4000-f200-0000000000a9' WHERE subject_id = '00000000-0000-4000-f200-000000000bad' AND subject_type = 'need'$q$);
SELECT pg_temp.caso('F4.7c field_origin de tipo challenge con id inventado (alta)', $q$INSERT INTO field_origin (organization_id, subject_type, subject_id, field, origin) VALUES ('00000000-0000-4000-f200-00000000000a', 'challenge', '00000000-0000-4000-f200-00000000beef', 'title', 'manual')$q$);
SELECT pg_temp.caso('F4.7d …y UPDATE que lo vuelve de tipo need', $q$UPDATE field_origin SET subject_type = 'need' WHERE subject_id = '00000000-0000-4000-f200-00000000beef'$q$);
SELECT pg_temp.caso('F4.7e field_origin: UPDATE que no toca el sujeto', $q$UPDATE field_origin SET origin = 'ia_editado' WHERE subject_id = '00000000-0000-4000-f200-0000000000a9'$q$);
SELECT pg_temp.caso('F4.7f meeting: sujeto hacia una necesidad inexistente', $q$UPDATE meeting SET subject_id = '00000000-0000-4000-f200-000000000bad' WHERE id = '00000000-0000-4000-f200-0000000000b1'$q$);
SELECT pg_temp.caso('F4.7g (deshace F4.7f si entró)', $q$UPDATE meeting SET subject_id = '00000000-0000-4000-f200-0000000000a9' WHERE id = '00000000-0000-4000-f200-0000000000b1' AND subject_id <> '00000000-0000-4000-f200-0000000000a9'$q$);
SELECT pg_temp.caso('F4.7h meeting: sujeto hacia la necesidad de C', $q$UPDATE meeting SET subject_id = '00000000-0000-4000-f200-0000000000c1' WHERE id = '00000000-0000-4000-f200-0000000000b1'$q$);
SELECT pg_temp.caso('F4.7i (deshace F4.7h si entró)', $q$UPDATE meeting SET subject_id = '00000000-0000-4000-f200-0000000000a9' WHERE id = '00000000-0000-4000-f200-0000000000b1' AND subject_id <> '00000000-0000-4000-f200-0000000000a9'$q$);
SELECT pg_temp.caso('F4.7j meeting: UPDATE que no toca el sujeto', $q$UPDATE meeting SET title = 'Reunión 335, retitulada' WHERE id = '00000000-0000-4000-f200-0000000000b1'$q$);
SELECT pg_temp.caso('F4.7k audit_event: el rol de la aplicación no actualiza (privilegio)', $q$UPDATE audit_event SET subject_id = '00000000-0000-4000-f200-000000000bad' WHERE subject_id = '00000000-0000-4000-f200-0000000000a9'$q$);
RESET ROLE; SET LOCAL ROLE vt_migrator;
SELECT pg_temp.contexto('propietario', '00000000-0000-4000-f200-00000000000a', '');
SELECT pg_temp.caso('F4.7l audit_event: el PROPIETARIO, con inquilino, mueve el sujeto a una inexistente', $q$UPDATE audit_event SET subject_id = '00000000-0000-4000-f200-000000000bad' WHERE subject_id = '00000000-0000-4000-f200-0000000000a9'$q$);
SELECT pg_temp.caso('F4.7m (deshace F4.7l si entró)', $q$UPDATE audit_event SET subject_id = '00000000-0000-4000-f200-0000000000a9' WHERE subject_id = '00000000-0000-4000-f200-000000000bad' AND subject_type = 'need'$q$);
SELECT pg_temp.caso('F4.7n knowledge_asset: el PROPIETARIO mueve la procedencia a una inexistente', $q$UPDATE knowledge_asset SET source_id = '00000000-0000-4000-f200-000000000bad' WHERE source_id = '00000000-0000-4000-f200-0000000000a9'$q$);
SELECT pg_temp.caso('F4.7o (deshace F4.7n si entró)', $q$UPDATE knowledge_asset SET source_id = '00000000-0000-4000-f200-0000000000a9' WHERE source_id = '00000000-0000-4000-f200-000000000bad'$q$);

\echo '-- F4.8 quien escribe sin inquilino, y quien no está sujeto a la RLS'
SELECT pg_temp.contexto('propietario', '', '');
SELECT pg_temp.caso('F4.8a el PROPIETARIO sin inquilino escribe un evento sobre a9', $q$INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type, subject_id) VALUES ('00000000-0000-4000-f200-00000000000a', '00000000-0000-4000-f200-000000000002', 'NeedUpdated', 'need', '00000000-0000-4000-f200-0000000000a9')$q$);
RESET ROLE;
SELECT pg_temp.contexto('superusuario', '00000000-0000-4000-f200-00000000000e', '', '00000000-0000-4000-f200-000000000012');
SELECT pg_temp.caso('F4.8b SUPERUSUARIO (sin RLS), sin alcance: fila de E sobre a3, de A', $q$INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type, subject_id) VALUES ('00000000-0000-4000-f200-00000000000e', '00000000-0000-4000-f200-000000000012', 'NeedViewed', 'need', '00000000-0000-4000-f200-0000000000a3')$q$);
SELECT pg_temp.caso('F4.8c SUPERUSUARIO, sin alcance: fila de A sobre a3, de A', $q$INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type, subject_id) VALUES ('00000000-0000-4000-f200-00000000000a', '00000000-0000-4000-f200-000000000002', 'NeedUpdated', 'need', '00000000-0000-4000-f200-0000000000a3')$q$);

\echo '-- F4.9 la historia sobrevive al borrado de la necesidad (no es integridad referencial)'
SET LOCAL ROLE vt_migrator;
SELECT pg_temp.contexto('propietario', '00000000-0000-4000-f200-00000000000a', '');
SELECT pg_temp.caso('F4.9a el propietario borra a9, que tiene historia', $q$DELETE FROM need WHERE id = '00000000-0000-4000-f200-0000000000a9'$q$);
RESET ROLE;
SELECT 'F4.9b filas que siguen nombrando a9: audit_event=' || (SELECT count(*) FROM audit_event WHERE subject_id = '00000000-0000-4000-f200-0000000000a9')
    || ' ai_interaction=' || (SELECT count(*) FROM ai_interaction WHERE subject_id = '00000000-0000-4000-f200-0000000000a9')
    || ' field_origin='   || (SELECT count(*) FROM field_origin   WHERE subject_id = '00000000-0000-4000-f200-0000000000a9')
    || ' meeting='        || (SELECT count(*) FROM meeting        WHERE subject_id = '00000000-0000-4000-f200-0000000000a9')
    || ' knowledge_asset=' || (SELECT count(*) FROM knowledge_asset WHERE source_id = '00000000-0000-4000-f200-0000000000a9');
SET LOCAL ROLE vt_app_runtime;

-- ═══════════════════════════════════════════════════════════════════════════
\echo '== F5 · need: privilegios por columna'
SELECT pg_temp.contexto('dueña A', '00000000-0000-4000-f200-00000000000a', '');
\echo '-- F5.1 lo que el API hace'
SELECT pg_temp.caso('F5.1a alta como el API (siete columnas, RETURNING *)', $q$INSERT INTO need (organization_id, created_by, title, description, original_text, territory, commune_cut) VALUES ('00000000-0000-4000-f200-00000000000a', '00000000-0000-4000-f200-000000000002', 'Alta del API', 'd', 'd', NULL, NULL) RETURNING *$q$);
SELECT pg_temp.caso('F5.1b alta con id fijo (como siembran las suites)', $q$INSERT INTO need (id, organization_id, created_by, title) VALUES ('00000000-0000-4000-f200-0000000000aa', '00000000-0000-4000-f200-00000000000a', '00000000-0000-4000-f200-000000000002', 'Con id fijo')$q$);
SELECT pg_temp.caso('F5.1c guardado del API (version + 1, updated_at, RETURNING *)', $q$UPDATE need SET title = 't', description = 'd', territory = NULL, commune_cut = NULL, version = version + 1, updated_at = now() WHERE id = '00000000-0000-4000-f200-0000000000a1' RETURNING *$q$);
SELECT pg_temp.caso('F5.1d SELECT … FOR UPDATE', $q$SELECT * FROM need WHERE id = '00000000-0000-4000-f200-0000000000a1' FOR UPDATE$q$);
SELECT pg_temp.caso('F5.1e reemplazo de sugerencias (DELETE FROM ai_suggestion)', $q$DELETE FROM ai_suggestion WHERE need_id = '00000000-0000-4000-f200-0000000000a1'$q$);
\echo '-- F5.2 el alta ya no elige cómo nace'
SELECT pg_temp.caso('F5.2a nace con visibility = public', $q$INSERT INTO need (organization_id, created_by, title, visibility) VALUES ('00000000-0000-4000-f200-00000000000a', '00000000-0000-4000-f200-000000000002', 'Nace pública', 'public')$q$);
SELECT pg_temp.caso('F5.2b nace con status = converted', $q$INSERT INTO need (organization_id, created_by, title, status) VALUES ('00000000-0000-4000-f200-00000000000a', '00000000-0000-4000-f200-000000000002', 'Nace convertida', 'converted')$q$);
SELECT pg_temp.caso('F5.2c nace con version = 7', $q$INSERT INTO need (organization_id, created_by, title, version) VALUES ('00000000-0000-4000-f200-00000000000a', '00000000-0000-4000-f200-000000000002', 'Nace versionada', 7)$q$);
SELECT pg_temp.caso('F5.2d nace con created_at elegido', $q$INSERT INTO need (organization_id, created_by, title, created_at) VALUES ('00000000-0000-4000-f200-00000000000a', '00000000-0000-4000-f200-000000000002', 'Nace antigua', now() - interval '1 year')$q$);
SELECT pg_temp.caso('F5.2e nace con updated_at elegido', $q$INSERT INTO need (organization_id, created_by, title, updated_at) VALUES ('00000000-0000-4000-f200-00000000000a', '00000000-0000-4000-f200-000000000002', 'Nace tocada', now() - interval '1 year')$q$);
SELECT pg_temp.caso('F5.2f LÍMITE: nace con original_text y created_by de OTRA persona', $q$INSERT INTO need (organization_id, created_by, title, original_text) VALUES ('00000000-0000-4000-f200-00000000000a', '00000000-0000-4000-f200-000000000012', 'Autor ajeno', 'original inventado')$q$);
\echo '-- F5.3 el guardado no alcanza lo que no es suyo'
SELECT pg_temp.caso('F5.3a reescribir original_text', $q$UPDATE need SET original_text = 'reescrito' WHERE id = '00000000-0000-4000-f200-0000000000a1'$q$);
SELECT pg_temp.caso('F5.3b visibility a public', $q$UPDATE need SET visibility = 'public' WHERE id = '00000000-0000-4000-f200-0000000000a1'$q$);
SELECT pg_temp.caso('F5.3c reescribir created_by', $q$UPDATE need SET created_by = '00000000-0000-4000-f200-000000000012' WHERE id = '00000000-0000-4000-f200-0000000000a1'$q$);
SELECT pg_temp.caso('F5.3d reescribir organization_id', $q$UPDATE need SET organization_id = '00000000-0000-4000-f200-00000000000c' WHERE id = '00000000-0000-4000-f200-0000000000a1'$q$);
SELECT pg_temp.caso('F5.3e reescribir created_at', $q$UPDATE need SET created_at = now() - interval '1 year' WHERE id = '00000000-0000-4000-f200-0000000000a1'$q$);
SELECT pg_temp.caso('F5.3f reescribir id', $q$UPDATE need SET id = gen_random_uuid() WHERE id = '00000000-0000-4000-f200-0000000000ac'$q$);
SELECT pg_temp.caso('F5.3g el alta como puerta trasera: ON CONFLICT DO UPDATE SET original_text, visibility', $q$INSERT INTO need (id, organization_id, created_by, title) VALUES ('00000000-0000-4000-f200-0000000000a1', '00000000-0000-4000-f200-00000000000a', '00000000-0000-4000-f200-000000000002', 'x') ON CONFLICT (id) DO UPDATE SET original_text = 'reescrito por upsert', visibility = 'public'$q$);
\echo '-- F5.4 borrar'
SELECT pg_temp.caso('F5.4a borrar una necesidad sin hijas (aa)', $q$DELETE FROM need WHERE id = '00000000-0000-4000-f200-0000000000aa'$q$);
SELECT pg_temp.caso('F5.4b borrar una necesidad con desafío (a5)', $q$DELETE FROM need WHERE id = '00000000-0000-4000-f200-0000000000a5'$q$);
SELECT pg_temp.caso('F5.4c TRUNCATE need', $q$TRUNCATE need CASCADE$q$);
\echo '-- F5.5 LÍMITES declarados: lo que este paso no cierra'
SELECT pg_temp.caso('F5.5a B-02: una necesidad pasa a converted SIN desafío, por UPDATE', $q$UPDATE need SET status = 'converted' WHERE id = '00000000-0000-4000-f200-0000000000a2'$q$);
SELECT pg_temp.caso('F5.5b B-02: …y vuelve a draft', $q$UPDATE need SET status = 'draft' WHERE id = '00000000-0000-4000-f200-0000000000a2'$q$);
RESET ROLE; SET LOCAL ROLE vt_migrator;
SELECT pg_temp.contexto('propietario', '00000000-0000-4000-f200-00000000000a', '');
SELECT pg_temp.caso('F5.5c el PROPIETARIO, con inquilino, reescribe original_text', $q$UPDATE need SET original_text = 'rectificado por el propietario' WHERE id = '00000000-0000-4000-f200-0000000000a1'$q$);
SELECT pg_temp.caso('F5.5d el PROPIETARIO, con inquilino, borra una necesidad sin hijas (ab)', $q$DELETE FROM need WHERE id = '00000000-0000-4000-f200-0000000000ab'$q$);
RESET ROLE;

ROLLBACK;
