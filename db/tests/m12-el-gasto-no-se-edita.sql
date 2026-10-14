-- =============================================================================
-- M12 — El registro de uso de IA y el catálogo de agentes, atacados por los dos
-- lados.
--
-- Un registro de gasto que se puede editar no es un registro de gasto. Y un
-- consumo desconocido no es un consumo cero: la diferencia entre NULL y 0 es la
-- diferencia entre «no lo sabemos» y «no costo nada», y solo una de las dos se
-- puede sumar.
--
-- Desde la migracion 0024 hay una tercera cosa que comprobar: que el codigo del
-- agente sea uno de los once de ANX-09 y no cualquier cadena. La tabla no admite
-- UPDATE, asi que un error de tecleo se quedaba escrito para siempre.
-- =============================================================================
-- Para el juez de la puerta (#361): los casos que esta suite da hoy, como mínimo.
-- juez: al menos 10 PASA
\set ON_ERROR_STOP off
\set UNACH '00000000-0000-4000-8000-000000000001'
\set AGRI  '00000000-0000-4000-8000-000000000004'
\set IDENT '00000000-0000-4000-8000-000000000031'
\set I1    'a1000000-0000-4000-8000-000000000001'

BEGIN;
SET LOCAL ROLE vt_app_runtime;
SELECT set_config('vt.organization_id', :'UNACH', true);

\echo '=== (1) EL LADO QUE DEBE PASAR: una llamada con su consumo ==='
INSERT INTO ai_interaction (id, organization_id, requested_by, purpose, agent_code,
                            prompt_version, subject_type,
                            provider, model, outcome,
                            prompt_tokens, output_tokens, total_tokens, latency_ms)
VALUES (:'I1', :'UNACH', :'IDENT', 'AI-01', 'AI-01', 'v1', 'need',
        'gemini', 'gemini-2.5-flash-lite', 'ok', 812, 143, 955, 1840);
SELECT provider, model, total_tokens, agent_code FROM ai_interaction WHERE id = :'I1';

\echo ''
\echo '=== (2) EL LADO QUE DEBE PASAR: una caida, sin consumo conocido ==='
INSERT INTO ai_interaction (organization_id, requested_by, purpose, subject_type,
                            provider, model, outcome, latency_ms)
VALUES (:'UNACH', :'IDENT', 'AI-01', 'need',
        'gemini', 'gemini-2.5-flash-lite', 'no_disponible', 20000);
SELECT outcome, total_tokens IS NULL AS consumo_desconocido
  FROM ai_interaction WHERE outcome = 'no_disponible';
\echo '     ^ NULL, no cero: no lo sabemos'

\echo ''
\echo '=== (3) DEBE FALLAR: corregir lo ya registrado ==='
SAVEPOINT s3;
UPDATE ai_interaction SET total_tokens = 1 WHERE id = :'I1';
\echo '     ^ sin permiso de UPDATE: si una llamada salio cara, eso es justo lo'
\echo '       que hay que poder mirar en tres meses'
ROLLBACK TO s3;

\echo ''
\echo '=== (4) DEBE FALLAR: borrarlo ==='
SAVEPOINT s4;
DELETE FROM ai_interaction WHERE id = :'I1';
ROLLBACK TO s4;

\echo ''
\echo '=== (5) DEBE FALLAR: un desenlace inventado ==='
SAVEPOINT s5;
INSERT INTO ai_interaction (organization_id, purpose, subject_type, provider, model, outcome)
VALUES (:'UNACH', 'AI-01', 'need', 'gemini', 'x', 'mas_o_menos');
ROLLBACK TO s5;

\echo ''
\echo '=== (6) DEBE FALLAR: un consumo negativo ==='
SAVEPOINT s6;
INSERT INTO ai_interaction (organization_id, purpose, subject_type, provider, model, outcome,
                            total_tokens)
VALUES (:'UNACH', 'AI-01', 'need', 'gemini', 'x', 'ok', -5);
\echo '     ^ un negativo contamina cualquier suma posterior'
ROLLBACK TO s6;

\echo ''
\echo '=== (7) DEBE FALLAR: una funcion que no esta en el catalogo de ANX-09 ==='
SAVEPOINT s7;
INSERT INTO ai_interaction (organization_id, purpose, subject_type, provider, model, outcome)
VALUES (:'UNACH', 'estructurar_necesidad', 'need', 'gemini', 'x', 'ok');
\echo '     ^ ese literal era lo que se escribia antes de 0024. Ninguna suma por'
\echo '       agente lo podia cruzar con nada, y la tabla no admite UPDATE'
ROLLBACK TO s7;

\echo ''
\echo '=== (8) DEBE FALLAR: un agente que no existe en el catalogo ==='
SAVEPOINT s8;
INSERT INTO ai_interaction (organization_id, purpose, agent_code, subject_type,
                            provider, model, outcome)
VALUES (:'UNACH', 'AI-01', 'AI-99', 'need', 'gemini', 'x', 'ok');
\echo '     ^ clave foranea a ai_agent: el catalogo esta en una tabla, no en una'
\echo '       copia de la lista dentro de otro CHECK'
ROLLBACK TO s8;

\echo ''
\echo '=== (9) DEBE FALLAR: la aplicacion tocando el catalogo de agentes ==='
SAVEPOINT s9;
UPDATE ai_agent SET enabled = false WHERE code = 'AI-01';
\echo '     ^ el kill switch por agente se acciona con una migracion revisada, no'
\echo '       desde la aplicacion: solo tiene SELECT'
ROLLBACK TO s9;

\echo ''
\echo '=== (10) EL LADO QUE DEBE PASAR: la aplicacion LEE el catalogo ==='
SELECT code, enabled, coalesce(provider, '(hereda del entorno)') AS provider
  FROM ai_agent WHERE code = 'AI-01';

\echo ''
\echo '=== (11) La otra organizacion no ve lo que gasto esta ==='
SELECT set_config('vt.organization_id', :'AGRI', true);
SELECT count(*) AS ve_el_gasto_ajeno FROM ai_interaction WHERE id = :'I1';
\echo '     ^ 0: cuanto gasta una institucion en IA es cosa suya'

ROLLBACK;
